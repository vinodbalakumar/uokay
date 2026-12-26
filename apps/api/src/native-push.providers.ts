import { createHash, createPrivateKey, createSign, sign as cryptoSign } from "node:crypto";
import { connect } from "node:http2";
import type { NativePushEnvironment, NativePushEvent, NativePushProvider as ProviderName } from "@prisma/client";
import { InvalidNativePushTokenError, type NativePushProvider } from "./native-push.service.js";

export type NativePushAdapterConfig = {
  fcm?: { projectId: string; clientEmail: string; privateKey: string };
  apns?: { teamId: string; keyId: string; topic: string; privateKey: string };
  request?: typeof fetch;
  requestApns?: (input: { environment: NativePushEnvironment; token: string; authorization: string; topic: string; expiration: number; collapseId: string; payload: string }) => Promise<ProviderResponse>;
  sleep?: (milliseconds: number) => Promise<void>;
  now?: () => number;
  maxAttempts?: number;
};

/** QA_TEST is deliberately transport-only and is never persisted as a user event. */
export type NativePushSendEvent = NativePushEvent | "QA_TEST";

type ProviderResponse = { status: number; body: string; retryAfter?: string | null };

/** Direct FCM HTTP v1 and APNs adapter. It has no credential defaults and never logs tokens or payloads. */
export class DirectNativePushProvider implements NativePushProvider {
  private readonly request: typeof fetch;
  private readonly sleep: (milliseconds: number) => Promise<void>;
  private readonly now: () => number;
  private readonly maxAttempts: number;
  private cachedFcmAccessToken: { value: string; expiresAt: number } | null = null;

  constructor(private readonly config: NativePushAdapterConfig) {
    this.request = config.request ?? fetch;
    this.sleep = config.sleep ?? ((milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds)));
    this.now = config.now ?? Date.now;
    this.maxAttempts = Math.max(1, Math.min(config.maxAttempts ?? 3, 4));
  }

  supports(provider: ProviderName, _environment: NativePushEnvironment): boolean {
    return provider === "FCM" ? isFcmConfigured(this.config.fcm) : isApnsConfigured(this.config.apns);
  }

  async send(input: { provider: ProviderName; environment: NativePushEnvironment; token: string; event: NativePushSendEvent; payload: Readonly<Record<string, string>>; idempotencyKey: string; expiresAt?: Date }): Promise<void> {
    if (!this.supports(input.provider, input.environment)) throw new Error("Push provider is not configured.");
    const content = eventContent(input.event);
    const data = { event: input.event, ...input.payload };
    const ttl = () => {
      const cap = eventTtlSeconds(input.event);
      if (!input.expiresAt) return cap;
      const remaining = Math.floor((input.expiresAt.getTime() - this.now()) / 1000);
      if (!Number.isFinite(remaining) || remaining <= 0) throw new Error("Push delivery expired.");
      return Math.min(cap, remaining);
    };
    const collapseId = createHash("sha256").update(input.idempotencyKey).digest("hex").slice(0, 32);
    if (input.provider === "FCM") {
      const config = this.config.fcm!;
      const accessToken = await this.getFcmAccessToken(config);
      const result = await this.retry(async () => {
        const response = await this.request(`https://fcm.googleapis.com/v1/projects/${encodeURIComponent(config.projectId)}/messages:send`, {
          method: "POST",
          headers: { authorization: `Bearer ${accessToken}`, "content-type": "application/json" },
          signal: AbortSignal.timeout(10_000),
          body: JSON.stringify({ message: { token: input.token, notification: content, data, android: { priority: input.event === "INCOMING_CALL" ? "high" : "normal", ttl: `${ttl()}s`, collapse_key: collapseId, ...(input.event === "INCOMING_CALL" ? { notification: { channel_id: "uokay-incoming-calls" } } : {}) }, apns: { headers: { "apns-expiration": String(Math.floor(this.now() / 1000) + ttl()), "apns-collapse-id": collapseId } } } }),
        });
        return { status: response.status, body: await response.text(), retryAfter: response.headers.get("retry-after") };
      });
      classifyResponse(result, "FCM");
      return;
    }

    const config = this.config.apns!;
    const authorization = makeApnsAuthorization(config, Math.floor(this.now() / 1000));
    const result = await this.retry(() => (this.config.requestApns ?? requestApns)({
      environment: input.environment,
      token: input.token,
      authorization,
      topic: config.topic,
      expiration: Math.floor(this.now() / 1000) + ttl(),
      collapseId,
      payload: JSON.stringify({ aps: { alert: content, sound: "default" }, ...data }),
    }));
    classifyResponse(result, "APNS");
  }

  private async getFcmAccessToken(config: NonNullable<NativePushAdapterConfig["fcm"]>): Promise<string> {
    if (this.cachedFcmAccessToken && this.cachedFcmAccessToken.expiresAt > this.now() + 60_000) return this.cachedFcmAccessToken.value;
    const issuedAt = Math.floor(this.now() / 1000);
    const assertion = makeServiceAccountAssertion(config, issuedAt);
    const response = await this.retry(async () => {
      const body = new URLSearchParams({
        grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
        assertion,
      });
      const result = await this.request("https://oauth2.googleapis.com/token", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, signal: AbortSignal.timeout(10_000), body });
      return { status: result.status, body: await result.text(), retryAfter: result.headers.get("retry-after") };
    });
    if (response.status < 200 || response.status >= 300) throw new Error("FCM authentication failed.");
    const parsed = safeJson(response.body) as { access_token?: unknown; expires_in?: unknown };
    if (typeof parsed?.access_token !== "string" || parsed.access_token.length < 20 || typeof parsed.expires_in !== "number") throw new Error("FCM authentication response was invalid.");
    this.cachedFcmAccessToken = { value: parsed.access_token, expiresAt: this.now() + parsed.expires_in * 1000 };
    return parsed.access_token;
  }

  private async retry(operation: () => Promise<ProviderResponse>): Promise<ProviderResponse> {
    for (let attempt = 1; attempt <= this.maxAttempts; attempt++) {
      const response = await operation();
      if (!isRetryableStatus(response.status) || attempt === this.maxAttempts) return response;
      await this.sleep(retryDelay(response.retryAfter, attempt));
    }
    throw new Error("Push request failed.");
  }
}

function isFcmConfigured(config?: NativePushAdapterConfig["fcm"]): boolean {
  return Boolean(config?.projectId?.trim() && config.clientEmail?.trim() && hasPrivateKey(config.privateKey, "rsa"));
}

function isApnsConfigured(config?: NativePushAdapterConfig["apns"]): boolean {
  return Boolean(config?.teamId?.trim() && config.keyId?.trim() && config.topic?.trim() && hasPrivateKey(config.privateKey, "ec"));
}

function hasPrivateKey(encoded: string | undefined, expected: "rsa" | "ec"): boolean {
  if (!encoded?.includes("PRIVATE KEY")) return false;
  try { return createPrivateKey(encoded.replace(/\\n/g, "\n")).asymmetricKeyType === expected; }
  catch { return false; }
}

function makeServiceAccountAssertion(config: NonNullable<NativePushAdapterConfig["fcm"]>, issuedAt: number): string {
  const header = base64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claims = base64url(JSON.stringify({ iss: config.clientEmail, scope: "https://www.googleapis.com/auth/firebase.messaging", aud: "https://oauth2.googleapis.com/token", iat: issuedAt, exp: issuedAt + 3600 }));
  const unsigned = `${header}.${claims}`;
  const key = config.privateKey.replace(/\\n/g, "\n");
  const signer = createSign("RSA-SHA256");
  signer.update(unsigned);
  signer.end();
  const signature = signer.sign(key).toString("base64url");
  return `${unsigned}.${signature}`;
}

function makeApnsAuthorization(config: NonNullable<NativePushAdapterConfig["apns"]>, issuedAt: number): string {
  const header = base64url(JSON.stringify({ alg: "ES256", kid: config.keyId }));
  const claims = base64url(JSON.stringify({ iss: config.teamId, iat: issuedAt }));
  const unsigned = `${header}.${claims}`;
  const key = config.privateKey.replace(/\\n/g, "\n");
  const signature = cryptoSign("sha256", Buffer.from(unsigned), { key, dsaEncoding: "ieee-p1363" }).toString("base64url");
  return `bearer ${unsigned}.${signature}`;
}

function base64url(value: string): string { return Buffer.from(value).toString("base64url"); }

function eventContent(event: NativePushSendEvent): { title: string; body: string } {
  if (event === "FAVOURITE_AVAILABLE") return { title: "A favourite is available", body: "Someone you favourited is back online." };
  if (event === "INCOMING_CALL") return { title: "Incoming UOkay call", body: "Open UOkay to answer." };
  if (event === "QA_TEST") return { title: "UOkay QA notification test", body: "Notifications are working on this test device." };
  return { title: "UOkay security update", body: "Your account sign-in changed." };
}

function eventTtlSeconds(event: NativePushSendEvent): number {
  if (event === "QA_TEST") return 60;
  if (event === "INCOMING_CALL") return 30;
  if (event === "SESSION_REPLACED") return 15 * 60;
  return 60 * 60;
}

function safeJson(value: string): Record<string, unknown> | null {
  try { const parsed: unknown = JSON.parse(value); return typeof parsed === "object" && parsed !== null ? parsed as Record<string, unknown> : null; }
  catch { return null; }
}

function classifyResponse(response: ProviderResponse, provider: "FCM" | "APNS"): void {
  if (response.status >= 200 && response.status < 300) return;
  const body = safeJson(response.body);
  const reason = typeof body?.error === "object" && body.error !== null && "status" in body.error ? (body.error as { status?: unknown }).status : body?.reason;
  const details = typeof body?.error === "object" && body.error !== null && "details" in body.error && Array.isArray((body.error as { details?: unknown }).details)
    ? (body.error as { details: Array<Record<string, unknown>> }).details
    : [];
  const fcmUnregistered = provider === "FCM" && (reason === "UNREGISTERED" || details.some((detail) => detail.errorCode === "UNREGISTERED"));
  if (fcmUnregistered || (provider === "APNS" && (response.status === 410 || reason === "BadDeviceToken" || reason === "Unregistered"))) throw new InvalidNativePushTokenError();
  throw new Error("Push provider request failed.");
}

function isRetryableStatus(status: number): boolean { return status === 429 || status === 500 || status === 502 || status === 503 || status === 504; }

function retryDelay(value: string | null | undefined, attempt: number): number {
  const parsedSeconds = value?.trim() ? Number(value) : NaN;
  const parsedDate = value?.trim() && Number.isNaN(parsedSeconds) ? Date.parse(value) : NaN;
  const fromHeader = Number.isFinite(parsedSeconds) ? parsedSeconds * 1000 : Number.isFinite(parsedDate) ? parsedDate - Date.now() : NaN;
  const delay = Number.isFinite(fromHeader) && fromHeader > 0 ? fromHeader : 250 * (2 ** (attempt - 1));
  return Math.max(100, Math.min(delay, 5_000));
}

async function requestApns(input: { environment: NativePushEnvironment; token: string; authorization: string; topic: string; expiration: number; collapseId: string; payload: string }): Promise<ProviderResponse> {
  const host = input.environment === "DEVELOPMENT" ? "https://api.sandbox.push.apple.com" : "https://api.push.apple.com";
  const client = connect(host);
  const result = await new Promise<ProviderResponse>((resolve, reject) => {
    const request = client.request({
      ":method": "POST",
      ":path": `/3/device/${encodeURIComponent(input.token)}`,
      authorization: input.authorization,
      "apns-topic": input.topic,
      "apns-priority": "10",
      "apns-push-type": "alert",
      "apns-expiration": String(input.expiration),
      "apns-collapse-id": input.collapseId,
      "content-type": "application/json",
    });
    const chunks: Buffer[] = [];
    request.setTimeout(10_000, () => request.destroy(new Error("APNs request timed out.")));
    request.on("response", (headers) => {
      request.on("data", (chunk: Buffer) => chunks.push(Buffer.from(chunk)));
      request.on("end", () => resolve({ status: Number(headers[":status"] ?? 0), body: Buffer.concat(chunks).toString("utf8"), retryAfter: typeof headers["retry-after"] === "string" ? headers["retry-after"] : null }));
    });
    request.on("error", reject);
    request.end(input.payload);
  }).finally(() => client.close());
  return result;
}
