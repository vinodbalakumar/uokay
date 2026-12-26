import type { AdminUserAccessStatus } from "@uokay/contracts";

const API_BASE = (import.meta.env.VITE_API_BASE_URL ?? (import.meta.env.DEV ? "http://localhost:8080/api/v1" : "/api/v1")).replace(/\/$/, "");

export type AdminSession = {
  accessToken: string;
  expiresIn?: number;
  admin?: { id?: string; email?: string; displayName?: string; role?: string; canIssueQaOtpCodes?: boolean };
};
export type AdminCallRoutingStatus = {
  selectedRoute: "LIVEKIT" | "P2P";
  defaultProvider: "LOCAL_SIMULATION" | "LIVEKIT_LOCAL" | "P2P" | "P2P_UNAVAILABLE";
  liveKitScope: "QA_PAIR_ONLY" | "CONFIGURED" | "UNAVAILABLE";
  p2pReady: boolean;
  canChangeRoute: boolean;
  p2pUnavailableReason: string;
  groupRoute: "LIVEKIT";
  appliesTo: "NEW_ONE_TO_ONE_CALLS";
};
export async function getAdminCallRouting(token: string): Promise<AdminCallRoutingStatus> {
  const result = unwrapData(await request<unknown>("/admin/call-routing", token));
  if (!result || typeof result !== "object" || !("selectedRoute" in result) || !("liveKitScope" in result) || !("p2pReady" in result) || !("canChangeRoute" in result)) throw new AdminApiError("Invalid call routing status.", 502);
  return result as AdminCallRoutingStatus;
}

export async function setAdminCallRouting(token: string, route: "LIVEKIT" | "P2P"): Promise<AdminCallRoutingStatus> {
  const result = unwrapData(await request<unknown>("/admin/call-routing", token, { method: "POST", body: JSON.stringify({ route }) }));
  if (!result || typeof result !== "object" || !("selectedRoute" in result) || result.selectedRoute !== route || !("p2pReady" in result)) throw new AdminApiError("Routing update was not confirmed.", 502);
  return result as AdminCallRoutingStatus;
}

export type AdminLiveListeningReadiness = {
  available:false; canOffer:false; canListen:false; listening:false; recording:false;
  scope:"ACTIVE_ONE_TO_ONE_SAFETY_CASE"; mediaScope:"AUDIO_ONLY";
  canPublishAudio:false; canPublishVideo:false; canPublishData:false; canSubscribeVideo:false;
  requiresBothConsents:true; requiresVisibleIndicator:true; requiresImmediateRevocation:true;
  noticeVersion:string; purpose:string; consentWindowSeconds:number;
};

export async function getAdminLiveListeningReadiness(token:string):Promise<AdminLiveListeningReadiness> {
  const result=unwrapData(await request<unknown>("/admin/calls/listen-audit/readiness",token));
  if (!result || typeof result!=="object") throw new AdminApiError("Invalid live audio audit readiness.",502);
  const row=result as Record<string,unknown>;
  const disabled=["available","canOffer","canListen","listening","recording","canPublishAudio","canPublishVideo","canPublishData","canSubscribeVideo"];
  const required=["requiresBothConsents","requiresVisibleIndicator","requiresImmediateRevocation"];
  if (disabled.some(key=>row[key]!==false)||required.some(key=>row[key]!==true)
      || row.scope!=="ACTIVE_ONE_TO_ONE_SAFETY_CASE"||row.mediaScope!=="AUDIO_ONLY"
      || typeof row.noticeVersion!=="string"||!row.noticeVersion||typeof row.purpose!=="string"||!row.purpose
      || typeof row.consentWindowSeconds!=="number"||!Number.isFinite(row.consentWindowSeconds)||row.consentWindowSeconds<=0) {
    throw new AdminApiError("Live audio audit is unavailable in this console.",502);
  }
  // This console is read-only. Reject even a future ON response until actual
  // consent, provider-enforced restrictions and immediate revocation are implemented.
  return row as AdminLiveListeningReadiness;
}

export type AdminCallRecordingStatus = {
  enabled: boolean;
  ready: boolean;
  mediaScope: "AUDIO_ONLY";
  scope: "EXPLICIT_QA_PAIR_ONLY";
  canEnable: boolean;
  playbackAvailable: boolean;
  reason: string;
};
export async function getAdminCallRecording(token: string): Promise<AdminCallRecordingStatus> {
  const result = unwrapData(await request<unknown>("/admin/call-recording", token));
  if (!result || typeof result !== "object" || !("enabled" in result) || typeof result.enabled !== "boolean"
    || !("canEnable" in result) || typeof result.canEnable !== "boolean"
    || !("playbackAvailable" in result) || typeof result.playbackAvailable !== "boolean"
    || !("reason" in result) || typeof result.reason !== "string") throw new AdminApiError("Invalid recording status.", 502);
  return result as AdminCallRecordingStatus;
}

export async function turnOffAdminCallRecording(token: string): Promise<{enabled:false; stopPending:number; stopConfirmed:boolean}> {
  const result = unwrapData(await request<unknown>("/admin/call-recording", token, { method:"POST", body:JSON.stringify({enabled:false}) }));
  if (!result || typeof result !== "object" || !("enabled" in result) || result.enabled !== false
    || !("stopPending" in result) || typeof result.stopPending !== "number" || !("stopConfirmed" in result) || typeof result.stopConfirmed !== "boolean") {
    throw new AdminApiError("Recording disable was not confirmed.", 502);
  }
  return result as {enabled:false; stopPending:number; stopConfirmed:boolean};
}

export type AdminPasswordChangeInput = { currentPassword: string; newPassword: string; confirmPassword: string };

export type ApiPayload = Record<string, unknown> | unknown[];
export type AdminSafetyReportStatus = "REVIEWING" | "RESOLVED" | "DISMISSED";
export type PublicSupportStatus = "OPEN" | "IN_PROGRESS" | "RESOLVED" | "SPAM";
export type AdminMemberFilters = { q?: string; status?: string; developmentSeed?: string };
export type SpinRewardOption = { id: string; displayName: string; color: string; sortOrder: number; credits: number; weightBasisPoints: number };
export type SpinRewardConfig = {
  id: string;
  enabled: boolean;
  cooldownHours: number;
  rewards: SpinRewardOption[];
  updatedAt: string;
  unit: "DEMO_UCOINS";
  isSimulation: true;
  hasCashValue: false;
};
export type SpinClaim = { id: string; user: { id: string; nickname: string; isDevelopmentSeed: boolean }; credits: number; claimedAt: string };
export type SpinClaimsPage = { items: SpinClaim[]; page: number; pageSize: number; total: number; unit: "DEMO_UCOINS"; isSimulation: true; hasCashValue: false };
export type AdminHealth = { status: "ok"; dependencies?: { postgres?: "ok" | "unavailable" }; mode?: string };
export type AdminReleaseNote = {
  id: string;
  platform: "IOS" | "ANDROID";
  appVersion: string;
  buildId: string;
  channel: "PUBLIC" | "PRIVATE_QA";
  releasedAt: string;
  publishedAt: string | null;
  createdAt: string;
  fixes: string[];
  improvements: string[];
};
export type AdminReleaseNoteInput = Omit<AdminReleaseNote, "id" | "publishedAt" | "createdAt">;

export class AdminApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "AdminApiError";
  }
}

async function request<T>(path: string, token?: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      ...init,
      cache: init?.cache ?? "no-store",
      headers: {
        Accept: "application/json",
        ...(init?.body ? { "Content-Type": "application/json" } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...init?.headers,
      },
    });
  } catch {
    throw new AdminApiError("The UOkay API could not be reached. Check that the local API is running.", 0);
  }

  const payload = await response.json().catch(() => null) as unknown;
  if (!response.ok) {
    const body = payload && typeof payload === "object" ? payload as Record<string, unknown> : {};
    const message = typeof body.message === "string" ? body.message : `Request failed (${response.status})`;
    throw new AdminApiError(message, response.status);
  }
  return payload as T;
}

export async function signIn(email: string, password: string): Promise<AdminSession> {
  const payload = await request<unknown>("/admin/auth/login", undefined, {
    method: "POST",
    body: JSON.stringify({ email, password }),
  });

  const body = payload && typeof payload === "object" && "data" in payload
    ? (payload as { data: unknown }).data
    : payload;
  if (!body || typeof body !== "object" || !("accessToken" in body) || typeof (body as { accessToken?: unknown }).accessToken !== "string") {
    throw new AdminApiError("The API returned an invalid admin session.", 502);
  }
  return body as AdminSession;
}

export async function getAdminHealth(): Promise<AdminHealth> {
  const result = unwrapData(await request<unknown>("/health"));
  if (!result || typeof result !== "object" || !("status" in result) || result.status !== "ok") {
    throw new AdminApiError("The health endpoint returned an invalid response.", 502);
  }
  return result as AdminHealth;
}

function isAdminReleaseNote(value: unknown): value is AdminReleaseNote {
  return Boolean(value && typeof value === "object" && "id" in value && typeof value.id === "string" &&
    "platform" in value && (value.platform === "IOS" || value.platform === "ANDROID") &&
    "appVersion" in value && typeof value.appVersion === "string" &&
    "buildId" in value && typeof value.buildId === "string" &&
    "channel" in value && (value.channel === "PUBLIC" || value.channel === "PRIVATE_QA") &&
    "releasedAt" in value && typeof value.releasedAt === "string" &&
    "publishedAt" in value && (value.publishedAt === null || typeof value.publishedAt === "string") &&
    "createdAt" in value && typeof value.createdAt === "string" &&
    "fixes" in value && Array.isArray(value.fixes) && value.fixes.every((item) => typeof item === "string") &&
    "improvements" in value && Array.isArray(value.improvements) && value.improvements.every((item) => typeof item === "string"));
}

export async function getAdminReleaseNotes(token: string): Promise<AdminReleaseNote[]> {
  const result = unwrapData(await request<unknown>("/admin/release-notes?limit=50", token));
  const items = Array.isArray(result) ? result : result && typeof result === "object" && "items" in result && Array.isArray(result.items) ? result.items : null;
  if (!items || !items.every(isAdminReleaseNote)) throw new AdminApiError("The API returned invalid release notes.", 502);
  return items;
}

export async function createAdminReleaseNote(token: string, note: AdminReleaseNoteInput): Promise<void> {
  await request("/admin/release-notes", token, { method: "POST", body: JSON.stringify(note) });
}

export async function setAdminReleaseNotePublished(token: string, id: string, published: boolean): Promise<void> {
  await request(`/admin/release-notes/${encodeURIComponent(id)}/publication`, token, {
    method: "PATCH", body: JSON.stringify({ published }),
  });
}

export async function changeAdminPassword(input: AdminPasswordChangeInput, token: string): Promise<void> {
  const result = unwrapData(await request<unknown>("/admin/auth/change-password", token, {
    method: "POST",
    body: JSON.stringify(input),
  }));
  if (!result || typeof result !== "object" || !("changed" in result) || result.changed !== true || !("reauthenticate" in result) || result.reauthenticate !== true) {
    throw new AdminApiError("The API returned an invalid password-change result.", 502);
  }
}

export async function getAdminResource(path: string, token: string, page?: number, filters?: AdminMemberFilters): Promise<ApiPayload> {
  const query = new URLSearchParams();
  if (page !== undefined) { query.set("page", String(page)); query.set("limit", "20"); }
  for (const [key, value] of Object.entries(filters ?? {})) if (value) query.set(key, value);
  const route = query.size ? `${path}?${query.toString()}` : path;
  const payload = await request<unknown>(route, token);
  const body = payload && typeof payload === "object" && "data" in payload
    ? (payload as { data: unknown }).data
    : payload;
  if (Array.isArray(body)) return body;
  if (body && typeof body === "object") return body as ApiPayload;
  return {};
}

export type QaOtpTarget = {
  suffix: "1680" | "1681" | "1682" | "1683" | "1684" | "1685" | "1686" | "1687" | "1688" | "1689";
  available: boolean;
  challengeStatus: "NONE" | "ACTIVE" | "UNAVAILABLE" | "EXPIRED" | "USED" | "LOCKED";
  expiresAt: string | null;
};
export type QaOtpChallenge = { suffix: QaOtpTarget["suffix"]; code: string; expiresAt: string };

function isQaOtpTarget(value: unknown): value is QaOtpTarget {
  if (!value || typeof value !== "object" || !("suffix" in value) || !("available" in value) || !("challengeStatus" in value) || !("expiresAt" in value)) return false;
  const item = value as Record<string, unknown>;
  return ["1680", "1681", "1682", "1683", "1684", "1685", "1686", "1687", "1688", "1689"].includes(String(item.suffix)) &&
    typeof item.available === "boolean" && ["NONE", "ACTIVE", "UNAVAILABLE", "EXPIRED", "USED", "LOCKED"].includes(String(item.challengeStatus)) &&
    (item.expiresAt === null || (typeof item.expiresAt === "string" && Number.isFinite(Date.parse(item.expiresAt))));
}

export async function getQaOtpTargets(token: string): Promise<QaOtpTarget[]> {
  const result = unwrapData(await request<unknown>("/admin/qa-otp/targets", token));
  if (!result || typeof result !== "object" || !("items" in result) || !Array.isArray(result.items)) {
    throw new AdminApiError("The API returned invalid QA account availability.", 502);
  }
  const items: unknown[] = result.items;
  if (items.length !== 10 || !items.every(isQaOtpTarget) || new Set(items.map((item) => item.suffix)).size !== 10) {
    throw new AdminApiError("The API returned invalid QA account availability.", 502);
  }
  return items;
}

export async function readQaOtpCode(suffix: QaOtpTarget["suffix"], token: string): Promise<QaOtpChallenge> {
  const result = unwrapData(await request<unknown>(`/admin/qa-otp/${suffix}/read`, token, { method: "POST" }));
  const valid = Boolean(result && typeof result === "object" && "suffix" in result && result.suffix === suffix &&
    "code" in result && typeof result.code === "string" && /^\d{6}$/.test(result.code) &&
    "expiresAt" in result && typeof result.expiresAt === "string" && Number.isFinite(Date.parse(result.expiresAt)));
  if (!valid) throw new AdminApiError("The API returned an invalid temporary QA code.", 502);
  return result as QaOtpChallenge;
}

function unwrapData(payload: unknown): unknown {
  return payload && typeof payload === "object" && "data" in payload ? (payload as { data: unknown }).data : payload;
}

function isSpinRewardConfig(value: unknown): value is SpinRewardConfig {
  if (!value || typeof value !== "object" || !("id" in value) || typeof value.id !== "string" || !("enabled" in value) || typeof value.enabled !== "boolean" || !("cooldownHours" in value) || !Number.isInteger(value.cooldownHours) || Number(value.cooldownHours) < 1 || Number(value.cooldownHours) > 8760 || !("rewards" in value) || !Array.isArray(value.rewards) || value.rewards.length < 1 || value.rewards.length > 20 || !value.rewards.every((reward) => Boolean(reward && typeof reward === "object" && "id" in reward && typeof reward.id === "string" && reward.id.length > 0 && "displayName" in reward && typeof reward.displayName === "string" && reward.displayName.trim().length > 0 && reward.displayName.length <= 80 && "color" in reward && typeof reward.color === "string" && /^#[\da-f]{6}$/i.test(reward.color) && "sortOrder" in reward && Number.isInteger(reward.sortOrder) && Number(reward.sortOrder) >= 0 && "credits" in reward && Number.isInteger(reward.credits) && Number(reward.credits) >= 0 && Number(reward.credits) <= 2_000_000_000 && "weightBasisPoints" in reward && Number.isInteger(reward.weightBasisPoints) && Number(reward.weightBasisPoints) >= 1 && Number(reward.weightBasisPoints) <= 10_000)) || !("updatedAt" in value) || typeof value.updatedAt !== "string" || !("unit" in value) || value.unit !== "DEMO_UCOINS" || !("isSimulation" in value) || value.isSimulation !== true || !("hasCashValue" in value) || value.hasCashValue !== false) return false;
  const rewards = value.rewards as SpinRewardOption[];
  return new Set(rewards.map((reward) => reward.id)).size === rewards.length && new Set(rewards.map((reward) => reward.credits)).size === rewards.length && new Set(rewards.map((reward) => reward.sortOrder)).size === rewards.length && rewards.reduce((total, reward) => total + reward.weightBasisPoints, 0) === 10_000;
}

export async function getSpinRewardConfig(token: string): Promise<SpinRewardConfig> {
  const result = unwrapData(await request<unknown>("/admin/spin/config", token));
  if (!isSpinRewardConfig(result)) throw new AdminApiError("The API returned an invalid Spin & Win configuration.", 502);
  return result;
}

export type SpinRewardUpdateOption = Omit<SpinRewardOption, "id"> & { id?: string };

export async function updateSpinRewardConfig(token: string, value: { enabled: boolean; cooldownHours: number; rewards: SpinRewardUpdateOption[] }): Promise<SpinRewardConfig> {
  const result = unwrapData(await request<unknown>("/admin/spin/config", token, { method: "PATCH", body: JSON.stringify(value) }));
  if (!isSpinRewardConfig(result)) throw new AdminApiError("The API returned an invalid Spin & Win configuration.", 502);
  return result;
}

export async function getSpinClaims(token: string, page: number, userId?: string): Promise<SpinClaimsPage> {
  const query = new URLSearchParams({ page: String(page), limit: "20" });
  if (userId) query.set("userId", userId);
  const result = unwrapData(await request<unknown>(`/admin/spin/claims?${query.toString()}`, token));
  const valid = Boolean(result && typeof result === "object" && "items" in result && Array.isArray(result.items) && "page" in result && Number.isInteger(result.page) && "pageSize" in result && Number.isInteger(result.pageSize) && "total" in result && Number.isInteger(result.total) && "unit" in result && result.unit === "DEMO_UCOINS" && "isSimulation" in result && result.isSimulation === true && "hasCashValue" in result && result.hasCashValue === false && result.items.every((claim) => Boolean(claim && typeof claim === "object" && "id" in claim && typeof claim.id === "string" && "user" in claim && claim.user && typeof claim.user === "object" && "id" in claim.user && typeof claim.user.id === "string" && "nickname" in claim.user && typeof claim.user.nickname === "string" && "isDevelopmentSeed" in claim.user && typeof claim.user.isDevelopmentSeed === "boolean" && "credits" in claim && Number.isInteger(claim.credits) && "claimedAt" in claim && typeof claim.claimedAt === "string")));
  if (!valid) throw new AdminApiError("The API returned invalid Spin & Win claim activity.", 502);
  return result as SpinClaimsPage;
}

export async function getAdminUserDetails(id: string, token: string): Promise<Record<string, unknown>> {
  const payload = await request<unknown>(`/admin/users/${encodeURIComponent(id)}`, token);
  const body = payload && typeof payload === "object" && "data" in payload ? (payload as { data: unknown }).data : payload;
  if (!body || typeof body !== "object" || !("id" in body) || (body as { id?: unknown }).id !== id || !("activity" in body) || !("accessHistory" in body)) {
    throw new AdminApiError("The API returned invalid member details.", 502);
  }
  return body as Record<string, unknown>;
}

export async function reviewCreatorApplication(id: string, status: "APPROVED" | "REJECTED", token: string): Promise<void> {
  await request(`/admin/creators/${encodeURIComponent(id)}/review`, token, { method: "POST", body: JSON.stringify({ status }) });
}

export async function reviewSafetyReport(id: string, status: AdminSafetyReportStatus, token: string): Promise<{ id: string; status: AdminSafetyReportStatus; updatedAt: string }> {
  const payload = await request<unknown>(`/admin/reports/${encodeURIComponent(id)}/review`, token, { method: "POST", body: JSON.stringify({ status }) });
  const body = payload && typeof payload === "object" && "data" in payload ? (payload as { data: unknown }).data : payload;
  if (!body || typeof body !== "object" || !("id" in body) || typeof (body as { id?: unknown }).id !== "string" || !("updatedAt" in body) || typeof (body as { updatedAt?: unknown }).updatedAt !== "string") {
    throw new AdminApiError("The API returned an invalid report review result.", 502);
  }
  const result = body as { id: string; status?: unknown; updatedAt: string };
  if (result.id !== id || result.status !== status) throw new AdminApiError("The API returned an unexpected report review status.", 502);
  return { id: result.id, status, updatedAt: result.updatedAt };
}

export async function updatePublicRequestStatus(kind: "contact-inquiries" | "account-deletion-requests", id: string, status: PublicSupportStatus, token: string): Promise<void> {
  await request(`/admin/${kind}/${encodeURIComponent(id)}/status`, token, { method: "PATCH", body: JSON.stringify({ status }) });
}

export async function updateAdminUserAccess(id: string, status: AdminUserAccessStatus, token: string, expectedStatus?: AdminUserAccessStatus): Promise<{ id: string; status: AdminUserAccessStatus; updatedAt: string; revokedSessions: number }> {
  const payload = await request<unknown>(`/admin/users/${encodeURIComponent(id)}/access`, token, { method: "POST", body: JSON.stringify({ status, ...(expectedStatus === undefined ? {} : { expectedStatus }) }) });
  const body = payload && typeof payload === "object" && "data" in payload ? (payload as { data: unknown }).data : payload;
  if (!body || typeof body !== "object" || !("id" in body) || typeof (body as { id?: unknown }).id !== "string" || !("updatedAt" in body) || typeof (body as { updatedAt?: unknown }).updatedAt !== "string" || !("revokedSessions" in body) || typeof (body as { revokedSessions?: unknown }).revokedSessions !== "number") {
    throw new AdminApiError("The API returned an invalid member access result.", 502);
  }
  const result = body as { id: string; status?: unknown; updatedAt: string; revokedSessions: number };
  if (result.id !== id || result.status !== status || result.revokedSessions < 0 || !Number.isInteger(result.revokedSessions)) throw new AdminApiError("The API returned an unexpected member access result.", 502);
  return { id: result.id, status, updatedAt: result.updatedAt, revokedSessions: result.revokedSessions };
}


export async function registerInternalQaAdFixture(token: string): Promise<void> {
  await request("/admin/advertiser-analytics/register-internal-qa", token, { method: "POST", body: "{}" });
}

export type CreateAdminAccountInput = {email:string; displayName:string; role:"ADMIN"|"MODERATOR"|"SUPPORT"; currentPassword:string; newPassword:string; confirmPassword:string};
export async function canCreateAdminAccounts(token:string):Promise<boolean> {
  const result=unwrapData(await request<unknown>("/admin/accounts/capability",token));
  return !!result && typeof result==="object" && "canCreate" in result && result.canCreate===true;
}
export async function createAdminAccount(token:string,body:CreateAdminAccountInput):Promise<void> {
  await request("/admin/accounts",token,{method:"POST",body:JSON.stringify(body)});
}
