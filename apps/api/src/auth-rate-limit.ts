export type OtpRateLimitScope = "phone" | "network" | null;

const WINDOW_MS = 15 * 60 * 1000;
const PHONE_REQUEST_LIMIT = 4;
const NETWORK_REQUEST_LIMIT = 20;
const PHONE_COOLDOWN_MS = 30 * 1000;

/** Process-local throttling for the explicitly local-only OTP adapter. */
export class LocalOtpRateLimiter {
  private readonly phoneRequests = new Map<string, number[]>();
  private readonly networkRequests = new Map<string, number[]>();

  consume(phoneE164: string, networkKey: string, now = Date.now()): OtpRateLimitScope {
    const recentPhoneRequests = this.withinWindow(this.phoneRequests.get(phoneE164) ?? [], now);
    const recentNetworkRequests = this.withinWindow(this.networkRequests.get(networkKey) ?? [], now);

    if (recentPhoneRequests.length >= PHONE_REQUEST_LIMIT || (recentPhoneRequests.length > 0 && now - recentPhoneRequests.at(-1)! < PHONE_COOLDOWN_MS)) {
      this.phoneRequests.set(phoneE164, recentPhoneRequests);
      return "phone";
    }
    if (recentNetworkRequests.length >= NETWORK_REQUEST_LIMIT) {
      this.networkRequests.set(networkKey, recentNetworkRequests);
      return "network";
    }

    recentPhoneRequests.push(now);
    recentNetworkRequests.push(now);
    this.phoneRequests.set(phoneE164, recentPhoneRequests);
    this.networkRequests.set(networkKey, recentNetworkRequests);
    return null;
  }

  private withinWindow(requests: number[], now: number) {
    return requests.filter((at) => now - at < WINDOW_MS);
  }
}
