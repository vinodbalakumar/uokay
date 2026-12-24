import type { Prisma } from "@prisma/client";
import { configuration } from "./config.js";
import { eligibleQaDemoAccount } from "./qa-demo-eligibility.js";
import { readQaOtpCredentials } from "./qa-otp-credentials.js";
import { readQaRtcOwnerBindings } from "./qa-rtc-owner-bindings.js";
import { calculateAge } from "./users.js";

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function configuredQaRtcPair(): readonly string[] | null {
  if (!configuration.livekitQaPairEnabled || configuration.nodeEnv !== "development" ||
      configuration.rtcProvider !== "local" || configuration.livekitPublicMediaReady ||
      !configuration.livekitCallRoomsExplicitOnly || (!configuration.qaOtpCredentialsFile && !configuration.livekitQaPairOwnerBindingsFile) ||
      !configuration.livekitApiKey || !configuration.livekitApiSecret || !configuration.livekitUrl) return null;
  const ids = configuration.livekitQaPairUserIds;
  if (ids.length !== 2 || ids[0] === ids[1] || !ids.every(id => uuid.test(id))) return null;
  try {
    const url = new URL(configuration.livekitUrl);
    if (url.protocol !== "wss:" || url.username || url.password || url.search || url.hash || url.pathname !== "/") return null;
  } catch { return null; }
  return ids;
}

export async function qaRtcPairAllowed(
  db: Pick<Prisma.TransactionClient, "user">,
  initiatorId: string,
  receiverId: string | null,
  now = new Date(),
): Promise<boolean> {
  const pair = configuredQaRtcPair();
  if (!receiverId || initiatorId === receiverId || !pair || !pair.includes(initiatorId) || !pair.includes(receiverId)) return false;
  try {
    // A configured RTC-only binding file is authoritative; invalid/missing never falls back to OTP.
    const credentials = configuration.livekitQaPairOwnerBindingsFile
      ? await readQaRtcOwnerBindings(configuration.livekitQaPairOwnerBindingsFile, pair)
      : (await readQaOtpCredentials(configuration.qaOtpCredentialsFile)).filter(credential => credential.enrollment !== true);
    const accounts = await db.user.findMany({
      where: { id: { in: [initiatorId, receiverId] } },
      select: { id: true, phoneE164: true, status: true, dateOfBirth: true, qaTestAccount: true,
        acceptedTermsAt: true, acceptedPrivacyAt: true, isDevelopmentSeed: true },
    });
    const ids = new Set(accounts.map(account => account.id));
    return accounts.length === 2 && ids.size === 2 && ids.has(initiatorId) && ids.has(receiverId)
      && accounts.every(account => eligibleQaDemoAccount(account)
        && !account.isDevelopmentSeed && account.dateOfBirth !== null && calculateAge(account.dateOfBirth, now) >= 18
        && credentials.some(credential => credential.userId === account.id && credential.phoneE164 === account.phoneE164));
  } catch {
    // Missing, invalid, or unavailable protected identity data must never grant RTC access.
    return false;
  }
}
