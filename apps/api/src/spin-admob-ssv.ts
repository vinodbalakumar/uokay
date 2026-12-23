import { createPublicKey, verify } from "node:crypto";

export const ADMOB_TEST_UNITS = {
  android: "ca-app-pub-3940256099942544/5224354917",
  ios: "ca-app-pub-3940256099942544/1712485313",
} as const;
export type RewardedAdPlatform = keyof typeof ADMOB_TEST_UNITS;
export const AD_VIEW_LIMIT = 10;
export const AD_WINDOW_MS = 24 * 60 * 60 * 1000;
export const AD_ATTEMPT_MS = 15 * 60 * 1000;
const KEYS_URI = "https://www.gstatic.com/admob/reward/verifier-keys.json";
const KEY_CACHE_MS = 60 * 60 * 1000;
const MIN_REFRESH_MS = 60_000;
export const hasQaAdPlayback = () => process.env.NODE_ENV === "development"
  && process.env.SPIN_ADMOB_QA_ENABLED === "true";

export interface AdMobVerifiedReceipt {
  attemptId: string;
  eventId: string;
  adUnit: string;
  rewardedAt: Date;
}

type ParsedQuery = { signed: string; signature: Buffer; keyId: string; receipt: AdMobVerifiedReceipt };
export function parseAdMobCallback(originalUrl: string): ParsedQuery {
  const separator = originalUrl.indexOf("?");
  const query = separator < 0 ? "" : originalUrl.slice(separator + 1);
  if (query.length < 30 || query.length > 4096 || query.includes("#")) throw new Error("Invalid callback");
  // Preserve the original ordered query prefix. Google Tink uses URI.getQuery()
  // (one percent-decoding pass, no plus-to-space conversion). Reject encoded
  // separators to avoid ambiguous parsed fields; never reorder or reserialize.
  const match = /^(.+)&signature=([A-Za-z0-9_-]+(?:%3[Dd]){0,2}|[A-Za-z0-9_-]+={0,2})&key_id=([0-9]{1,20})$/.exec(query);
  if (!match) throw new Error("Invalid callback");
  const [, rawSigned, rawSignature, keyId] = match;
  if (!rawSigned || !rawSignature || !keyId) throw new Error("Invalid callback");
  if (/%(?:26|3d|25|00|0a|0d|23)/i.test(rawSigned)) throw new Error("Invalid callback");
  const signed = decodeURIComponent(rawSigned);
  const params = new URLSearchParams(rawSigned);
  const keys = [...params.keys()];
  const allowed = new Set(["ad_network", "ad_unit", "custom_data", "reward_amount", "reward_item", "timestamp", "transaction_id", "user_id"]);
  if (keys.length !== new Set(keys).size || keys.some(key => !allowed.has(key))) throw new Error("Invalid callback");
  const attemptId = params.get("custom_data") ?? "";
  const eventId = params.get("transaction_id") ?? "";
  const adUnit = params.get("ad_unit") ?? "";
  const timestamp = params.get("timestamp") ?? "";
  const rewardAmount = params.get("reward_amount") ?? "";
  const rewardItem = params.get("reward_item") ?? "";
  if (!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(attemptId)
    || !/^[a-f0-9]{16,128}$/i.test(eventId)
    || !/^(?:ca-app-pub-\d{16}\/)?\d{10}$/.test(adUnit)
    || !/^\d{13}(?:\d{3})?$/.test(timestamp)
    || !/^\d{1,8}$/.test(rewardAmount) || Number(rewardAmount) < 1
    || rewardItem.length < 1 || rewardItem.length > 100
    || !/^\d{1,30}$/.test(params.get("ad_network") ?? "")) throw new Error("Invalid callback");
  // We use the opaque server-generated UUID as custom_data. Never send phone,
  // name, account ID or other profile data to the ad provider.
  const userId = params.get("user_id");
  if (userId && userId !== attemptId) throw new Error("Invalid callback");
  const millis = timestamp.length === 16 ? Math.floor(Number(timestamp) / 1000) : Number(timestamp);
  const signature = Buffer.from(decodeURIComponent(rawSignature), "base64url");
  if (!signature.length || signature.length > 128) throw new Error("Invalid callback");
  return { signed, signature, keyId, receipt: { attemptId, eventId: eventId.toLowerCase(), adUnit, rewardedAt: new Date(millis) } };
}

export function verifyAdMobSignature(parsed: ParsedQuery, pem: string): boolean {
  try {
    const key = createPublicKey(pem);
    return key.asymmetricKeyType === "ec" && key.asymmetricKeyDetails?.namedCurve === "prime256v1"
      && verify("sha256", Buffer.from(parsed.signed, "utf8"), key, parsed.signature);
  } catch { return false; }
}

let cachedKeys: { expiresAt: number; keys: Map<string, string> } | null = null;
let refresh: Promise<void> | null = null;
let lastRefresh = 0;
async function updateKeys(now: number): Promise<void> {
  if (refresh) return refresh;
  if (lastRefresh && now - lastRefresh < MIN_REFRESH_MS) return;
  lastRefresh = now;
  refresh = (async () => {
    const response = await fetch(KEYS_URI, { redirect: "error", signal: AbortSignal.timeout(5000) });
    if (!response.ok) throw new Error("Verifier unavailable");
    const body = await response.text();
    if (body.length > 100_000) throw new Error("Verifier unavailable");
    const payload = JSON.parse(body) as { keys?: Array<{ keyId?: unknown; pem?: unknown }> };
    const keys = new Map<string, string>();
    for (const entry of payload.keys ?? []) {
      const id = String(entry.keyId ?? "");
      if (/^\d{1,20}$/.test(id) && typeof entry.pem === "string" && entry.pem.length < 2000) keys.set(id, entry.pem);
    }
    if (!keys.size) throw new Error("Verifier unavailable");
    cachedKeys = { expiresAt: now + KEY_CACHE_MS, keys };
  })().finally(() => { refresh = null; });
  return refresh;
}

export async function verifyAdMobCallback(originalUrl: string): Promise<AdMobVerifiedReceipt> {
  const parsed = parseAdMobCallback(originalUrl);
  const now = Date.now();
  if (!cachedKeys || cachedKeys.expiresAt <= now || !cachedKeys.keys.has(parsed.keyId)) await updateKeys(now);
  const pem = cachedKeys && cachedKeys.expiresAt > now ? cachedKeys.keys.get(parsed.keyId) : undefined;
  if (!pem || !verifyAdMobSignature(parsed, pem)) throw new Error("Verification failed");
  return parsed.receipt;
}

export function sameAdUnit(expected: string, delivered: string): boolean {
  // Google's callback may use only the numeric ad unit suffix.
  return delivered === expected || delivered === expected.split("/")[1];
}
