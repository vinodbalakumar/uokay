import { randomBytes } from "node:crypto";
import dotenv from "dotenv";
import { resolve } from "node:path";

// Load workspace-local configuration before this module snapshots process.env.
dotenv.config({ path: resolve(process.cwd(), "../../.env") });

const DEVELOPMENT_PLACEHOLDER = "replace-with-a-local-random-secret";
const configuredSecret = process.env.JWT_ACCESS_SECRET?.trim();

export const configuration = {
  nodeEnv: process.env.NODE_ENV ?? "development",
  port: Number.parseInt(process.env.API_PORT ?? "8080", 10),
  accessTokenTtlSeconds: 15 * 60,
  ipGeolocationEnabled: process.env.IP_GEOLOCATION_ENABLED?.trim().toLowerCase() === "true",
  ipGeolocationProvider: process.env.IP_GEOLOCATION_PROVIDER?.trim().toLowerCase() === "dbip" && process.env.NODE_ENV?.trim().toLowerCase() !== "production" ? "dbip" : "maxmind",
  geoLite2CityDbPath: (process.env.IP_GEOLOCATION_PROVIDER?.trim().toLowerCase() === "dbip" && process.env.NODE_ENV?.trim().toLowerCase() !== "production"
    ? process.env.IP_GEOLOCATION_DB_PATH?.trim() || "data/dbip-city-lite-2026-12.mmdb"
    : process.env.GEOLITE2_CITY_DB_PATH?.trim()) || null,
  trustedProxyCidrs: (process.env.GEOIP_TRUSTED_PROXY_CIDRS ?? "").split(",").map((value) => value.trim()).filter(Boolean),
  geoipSingleTrustedProxy: process.env.GEOIP_INGRESS_MODE?.trim() === "single-trusted-proxy",
  geoipProxyToken: process.env.GEOIP_PROXY_TOKEN?.trim() || null,
  accessSecret:
    configuredSecret && configuredSecret !== DEVELOPMENT_PLACEHOLDER
      ? configuredSecret
      : randomBytes(48).toString("base64url"),
  durableDirectIncomingCallPushEnabled: process.env.DURABLE_DIRECT_INCOMING_CALL_PUSH_ENABLED?.trim().toLowerCase() === "true",
  backgroundWaitingRoomEnabled: process.env.BACKGROUND_WAITING_ROOM_ENABLED?.trim().toLowerCase() === "true",
  backgroundIncomingCallLeaseEnabled: process.env.BACKGROUND_INCOMING_CALL_LEASE_ENABLED?.trim().toLowerCase() === "true",
  nativeIncomingCallPushEnabled: process.env.NATIVE_INCOMING_CALL_PUSH_ENABLED?.trim().toLowerCase() === "true",
  nativePushTokenEncryptionKey: process.env.NATIVE_PUSH_TOKEN_ENCRYPTION_KEY?.trim() || null,
  // General user delivery stays inert until an operator explicitly enables it.
  nativePushDeliveryEnabled: process.env.NATIVE_PUSH_DELIVERY_ENABLED?.trim().toLowerCase() === "true",
  nativePushFcmProjectId: process.env.NATIVE_PUSH_FCM_PROJECT_ID?.trim() || null,
  nativePushFcmClientEmail: process.env.NATIVE_PUSH_FCM_CLIENT_EMAIL?.trim() || null,
  nativePushFcmPrivateKey: process.env.NATIVE_PUSH_FCM_PRIVATE_KEY?.trim() || null,
  // A single-installation QA push is opt-in only. The endpoint remains inert
  // unless all three exact bindings are supplied by protected dev config.
  qaNativePushEnabled: process.env.QA_NATIVE_PUSH_ENABLED?.trim().toLowerCase() === "true",
  qaNativePushOwnerAdminId: process.env.QA_NATIVE_PUSH_OWNER_ADMIN_ID?.trim() || null,
  qaNativePushTargetUserId: process.env.QA_NATIVE_PUSH_TARGET_USER_ID?.trim() || null,
  qaNativePushTargetInstallationId: process.env.QA_NATIVE_PUSH_TARGET_INSTALLATION_ID?.trim() || null,
  nativePushApnsTeamId: process.env.NATIVE_PUSH_APNS_TEAM_ID?.trim() || null,
  nativePushApnsKeyId: process.env.NATIVE_PUSH_APNS_KEY_ID?.trim() || null,
  nativePushApnsTopic: process.env.NATIVE_PUSH_APNS_TOPIC?.trim() || null,
  nativePushApnsPrivateKey: process.env.NATIVE_PUSH_APNS_PRIVATE_KEY?.trim() || null,
  qaOtpCredentialsFile: process.env.QA_OTP_CREDENTIALS_FILE?.trim() || null,
  qaOtpOwnerAdminId: process.env.QA_OTP_OWNER_ADMIN_ID?.trim() || null,
  qaOtpReadbackKey: process.env.QA_OTP_READBACK_KEY?.trim() || null,
  qaTemporaryCreatorUserId: process.env.QA_TEMP_CREATOR_USER_ID?.trim() || null,
  qaTemporaryCreatorStartsAt: process.env.QA_TEMP_CREATOR_STARTS_AT?.trim() || null,
  qaTemporaryCreatorExpiresAt: process.env.QA_TEMP_CREATOR_EXPIRES_AT?.trim() || null,
  termsVersion: process.env.TERMS_VERSION?.trim() || "local-draft",
  privacyVersion: process.env.PRIVACY_VERSION?.trim() || "local-draft",
  adminEmail: process.env.ADMIN_EMAIL?.trim().toLowerCase(),
  adminPassword: process.env.ADMIN_PASSWORD,
  adminDisplayName: process.env.ADMIN_DISPLAY_NAME?.trim() || "UOkay Development Admin",
  rtcProvider: process.env.RTC_PROVIDER?.trim() || "local",
  matrimonyEnabled: process.env.MATRIMONY_ENABLED?.trim().toLowerCase() === "true",
  // Operator opt-in after proving server room.auto_create=false and explicit room provisioning.
  livekitCallRoomsExplicitOnly: process.env.LIVEKIT_CALL_ROOMS_EXPLICIT_ONLY?.trim().toLowerCase() === "true",
  livekitQaPairEnabled: process.env.LIVEKIT_QA_PAIR_ENABLED?.trim().toLowerCase() === "true",
  livekitQaPairOwnerBindingsFile: process.env.LIVEKIT_QA_PAIR_OWNER_BINDINGS_FILE?.trim() || null,
  livekitQaPairUserIds: (process.env.LIVEKIT_QA_PAIR_USER_IDS ?? "").split(",").map(value => value.trim()).filter(Boolean),
  livekitUrl: process.env.LIVEKIT_URL?.trim(),
  livekitControlUrl: process.env.LIVEKIT_CONTROL_URL?.trim(),
  livekitApiKey: process.env.LIVEKIT_API_KEY?.trim(),
  livekitApiSecret: process.env.LIVEKIT_API_SECRET,
  // Reward issuance is closed unless an operator supplies an explicit daily
  // non-cash UCoin budget. Zero is intentionally the safe default.
  spinDailyRewardBudgetCredits: process.env.SPIN_DAILY_REWARD_BUDGET_UCOINS === undefined
    ? 0
    : Number(process.env.SPIN_DAILY_REWARD_BUDGET_UCOINS),
  livekitPublicMediaReady: process.env.LIVEKIT_PUBLIC_MEDIA_READY?.trim().toLowerCase() === "true",
};

export function assertDevelopmentOnlyConfiguration(): void {
  if (configuration.nodeEnv === "production") {
    throw new Error(
      "This UOkay API is a local development build. Production mode is disabled until real identity, RTC, payment, privacy, and operations integrations are implemented and approved.",
    );
  }

  if (!Number.isInteger(configuration.port) || configuration.port < 1 || configuration.port > 65535) {
    throw new Error("API_PORT must be a valid TCP port.");
  }

  if (!Number.isSafeInteger(configuration.spinDailyRewardBudgetCredits)
    || configuration.spinDailyRewardBudgetCredits < 0
    || configuration.spinDailyRewardBudgetCredits > 2_000_000_000) {
    throw new Error("SPIN_DAILY_REWARD_BUDGET_UCOINS must be an integer from 0 through 2000000000.");
  }

  if (configuredSecret && configuredSecret !== DEVELOPMENT_PLACEHOLDER && configuredSecret.length < 32) {
    throw new Error("JWT_ACCESS_SECRET must contain at least 32 characters when configured.");
  }

  if (configuration.adminPassword && configuration.adminPassword.length < 16) {
    throw new Error("ADMIN_PASSWORD must contain at least 16 characters when configured.");
  }

  if (configuration.rtcProvider === "livekit-local" && (!configuration.livekitUrl || !configuration.livekitApiKey || !configuration.livekitApiSecret)) {
    throw new Error("LiveKit local mode requires LIVEKIT_URL, LIVEKIT_API_KEY, and LIVEKIT_API_SECRET.");
  }
  if (configuration.livekitQaPairEnabled && (configuration.nodeEnv !== "development" || configuration.rtcProvider !== "local" || configuration.livekitPublicMediaReady)) {
    throw new Error("QA pair RTC requires development, RTC_PROVIDER=local, and public media disabled.");
  }
  if (configuration.livekitControlUrl) {
    let control: URL;
    try { control = new URL(configuration.livekitControlUrl); }
    catch { throw new Error("LIVEKIT_CONTROL_URL must be an internal HTTP(S) origin."); }
    if (!configuration.livekitQaPairEnabled || !["http:", "https:"].includes(control.protocol) ||
        control.username || control.password || control.search || control.hash || control.pathname !== "/" ||
        control.hostname !== "uokay-rtc-pair") {
      throw new Error("LIVEKIT_CONTROL_URL is restricted to the isolated QA-only RTC service.");
    }
  }

  if (configuration.rtcProvider !== "local" && configuration.rtcProvider !== "livekit-local") {
    throw new Error("RTC_PROVIDER must be local or livekit-local in this development build.");
  }
}
