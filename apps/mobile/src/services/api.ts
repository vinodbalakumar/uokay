import { parseRadioEditorCapability,radioEditorFailure,type RadioEditorCapability } from "../radio-room-create";
import { DIRECT_AUDIO_WAITING_PROTOCOL } from "@uokay/contracts";
import type {
  ApiError,
  AuthenticatedUserProfile,
  DeviceLocationEstimate,
  AuthSession,
  OtpVerifyResult,
  BlockedAccountView,
  CallHistoryItem,
  CallFeedback,
  CallMediaStatus,
  CallWaitingLease,
  DirectAudioWaitingCapability,
  SubmitCallFeedbackRequest,
  CallSession,
  ChatMessage,
  ConversationSummary,
  CreatorApplicationView,
  CreatorDiscoveryProfile,
  CelebrityPhotoReadiness,
  CreatorLiveStartResult,
  MatrimonyCandidate,
  MatrimonyInterestInbox,
  MatrimonyInterestView,
  MatrimonyProfileView,
  MatrimonyVerificationView,
  CreatorFollowResult,
  StartCreatorLiveRoom,
  CreateConversation,
  CreateFriendRequest,
  CreateLiveRoom,
  FriendRequestView,
  FriendsOverview,
  FollowSummary,
  FollowDirection,
  NotificationView,
  LiveRoomDetail,
  LiveRoomSummary,
  MatchPreferences,
  RandomConnectPricing,
  OtpRequest,
  OtpRequestResult,
  OtpVerification,
  PaginatedResponse,
  ProfileUpdate,
  SaveMatrimonyProfile,
  RoomTriviaGame,
  RoomTriviaHistoryItem,
  RoomMessage,
  RoomSpeakerRequest,
  RoomCategory,
  DemoWalletView,
  SpinStatus,
  QaSpinStatus,
  SpinRewardedAdAttempt,
  SpinClaimHistoryItem,
  RoomGift,
  VirtualGiftCatalogItem,
  SafetyReport,
  SendChatMessage,
  UserProfile,
  UserDataExport,
} from "@uokay/contracts";
import type { CallGiftCatalog, CallGiftReceipt, PendingCallGift } from "../call-gifts";
import { Alert, AppState } from "react-native";
import { API_ROUTES, SPIN_SPONSORED_ROUTE, QA_SPIN_VIDEO_BYTES, QA_SPIN_VIDEO_CONTENT_TYPE, QA_SPIN_VIDEO_SHA256, type QaSpinVideoAttempt, type QaSpinVideoMetadata } from "@uokay/contracts";
import { SESSION_REPLACED_MESSAGE } from "../session-switch-copy";
import Constants from "expo-constants";
import * as SecureStore from "expo-secure-store";
import { clearCallHistoryCache, clearCallHistoryCacheForOtherAccount, readCallHistoryCache, saveCallHistoryCache } from "../call-history-cache";
import { Platform } from "react-native";
import { resolveApiOrigins } from "../api-origin";
import { releaseNotesPath, type ReleaseNote, type ReleaseNotePlatform } from "../release-notes";
import { buildRecommendedPageQuery, buildRecommendedQuery, type RecommendedFilters } from "../discovery-filters";
import { buildRoomFilterQuery } from "../room-filters";
import { buildNearbyDiscoveryPath, type NearbyDiscoveryResponse } from "../nearby-discovery";
import { lockedNearbyCards, NEARBY_PAID_PREVIEW_PATH } from "../nearby-paid-preview";
import { createAccessTokenFamily, createSessionGeneration, createSingleFlight, handleRefreshFailure } from "../session-generation";
import { fetchWithSessionRefresh } from "../session-http";
import { afterSessionSwitchProtocol, SessionSwitchCapabilityUnavailableError, SessionSwitchUnsupportedError, type SessionSwitchCapabilities } from "../session-switch-compat";
import { currentInstallationId } from "../installation-identity-platform";
import { nativePushRegistrationReceipt, type NativePushRegistrationReceipt } from "../incoming-call-push-policy";
import { BACKGROUND_WAITING_LEASE_INTEGRATED, acceptBackgroundWaitingAdmission, type BackgroundWaitingLease } from "../background-waiting-overlay";
import { installationSessionDecision } from "../session-install-binding";
import { fetch as expoFetch } from "expo/fetch";
import { prepareVerifiedPrivateMedia } from "../private-qa-video-download";
import { createPrivateQaVideoFile } from "../private-qa-video-cache";

const configuredApiPort = Number.parseInt(process.env.EXPO_PUBLIC_API_PORT ?? "8080", 10);
const API_ORIGINS = resolveApiOrigins({
  configuredUrl: process.env.EXPO_PUBLIC_API_URL,
  packagerHostUri: Constants.expoConfig?.hostUri,
  development: __DEV__,
  platform: Platform.OS,
  port: configuredApiPort,
});
const ACCESS_TOKEN_KEY = "uokay.access-token";
const REFRESH_TOKEN_KEY = "uokay.refresh-token";
const SESSION_REPLACED_NOTICE_KEY = "uokay.session-replaced-notice";
const SESSION_INSTALLATION_ID_KEY = "uokay.session-installation-id";

let memorySession: AuthSession | null = null;
const sessionGeneration = createSessionGeneration();
const accessTokens = createAccessTokenFamily();
let sessionStorageQueue: Promise<void> = Promise.resolve();
const sessionInvalidationListeners = new Set<() => void>();

function persistSession(session: AuthSession, generation: number) {
  const write = sessionStorageQueue.then(async () => {
    if (!sessionGeneration.isCurrent(generation)) return;
    const installationId = await currentInstallationId();
    await Promise.all([
      SecureStore.setItemAsync(ACCESS_TOKEN_KEY, session.accessToken),
      SecureStore.setItemAsync(REFRESH_TOKEN_KEY, session.refreshToken),
      SecureStore.setItemAsync(SESSION_INSTALLATION_ID_KEY, installationId),
    ]);
  });
  sessionStorageQueue = write.catch(() => undefined);
  return write;
}

function persistSessionReplacedNotice(message: string, generation: number) {
  const write = sessionStorageQueue.then(async () => {
    if (!sessionGeneration.isCurrent(generation)) return;
    await SecureStore.setItemAsync(SESSION_REPLACED_NOTICE_KEY, message);
  });
  sessionStorageQueue = write.catch(() => undefined);
  return write;
}

export function subscribeSessionInvalidated(listener: () => void) {
  sessionInvalidationListeners.add(listener);
  return () => { sessionInvalidationListeners.delete(listener); };
}

function notifySessionInvalidated() {
  for (const listener of sessionInvalidationListeners) listener();
}

const refreshFlight = createSingleFlight<AuthSession | null>();
let presenceRequestQueue: Promise<unknown> = Promise.resolve();

function enqueuePresenceRequest<T>(operation: () => Promise<T>): Promise<T> {
  const next = presenceRequestQueue.then(operation, operation);
  presenceRequestQueue = next.then(() => undefined, () => undefined);
  return next;
}

export class ApiRequestError extends Error {
  readonly statusCode: number;
  readonly code: string;

  constructor(error: ApiError) {
    super(error.message);
    this.name = "ApiRequestError";
    this.statusCode = error.statusCode;
    this.code = error.code;
  }
}

/** Mobile-facing V2 onboarding contracts. These are intentionally local until
 * the shared API contracts package adopts the same catalogue shapes. */
export type OnboardingGender = "MALE" | "FEMALE" | "OTHER";
export type DiscoveryPreference = "MEN" | "WOMEN" | "EVERYONE";
export interface LanguageCatalogueEntry {
  id: string;
  code: string;
  englishName: string;
  nativeName: string;
  regionCode?: string | null;
  textDirection?: "LTR" | "RTL";
  isPopular?: boolean;
  aliases?: string[];
}
export interface InterestCatalogueEntry {
  id: string;
  code: string;
  displayName: string;
  iconKey?: string | null;
  active?: boolean;
}
export interface InterestCatalogueCategory {
  id: string;
  code: string;
  displayName: string;
  interests: InterestCatalogueEntry[];
}
export interface AvatarCatalogueEntry {
  id: string;
  avatarCode: string;
  genderCategory: "MALE" | "FEMALE" | "NEUTRAL";
  assetKey: string;
  displayName: string;
}
export interface OnboardingStatus {
  onboardingCompleted: boolean;
  onboardingStep: number;
}

export const V2_MOBILE_ROUTES = {
  languages: "/api/v1/master-data/languages",
  interests: "/api/v1/master-data/interests",
  onboardingStatus: "/api/v1/onboarding/status",
  onboardingProgress: "/api/v1/onboarding/progress",
  onboardingDateOfBirth: "/api/v1/onboarding/date-of-birth",
  onboardingComplete: "/api/v1/onboarding/complete",
  profile: "/api/v1/profile/me",
  profilePreferences: "/api/v1/profile/me/preferences",
  profileLanguages: "/api/v1/profile/me/languages",
  profileInterests: "/api/v1/profile/me/interests",
} as const;

async function fetchResponse(path: string, init: RequestInit, token?: string, onOrigin?: (origin: string) => void): Promise<Response> {
  if (API_ORIGINS.length === 0) {
    throw new ApiRequestError({
      statusCode: 0,
      code: "API_NOT_CONFIGURED",
      message: "The UOkay API address is not configured for this build.",
    });
  }
  const requestInit: RequestInit = {
    ...init,
    headers: {
      Accept: "application/json",
      ...(init.body ? { "Content-Type": "application/json" } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...init.headers,
    },
  };
  let response: Response | null = null;
  for (const origin of API_ORIGINS) {
    try {
      response = await fetch(`${origin}${path}`, requestInit);
      onOrigin?.(origin);
      break;
    } catch {
      // Try the Android emulator host bridge after the Expo LAN host fails.
    }
  }
  if (!response) {
    throw new ApiRequestError({
      statusCode: 0,
      code: "NETWORK_UNAVAILABLE",
      message: "Can't reach the UOkay API. Check your connection and try again.",
    });
  }
  return response;
}

async function refreshSavedSession(signal?: AbortSignal): Promise<AuthSession | null> {
  return refreshFlight.run(async () => {
    const generation = sessionGeneration.capture();
    const refreshToken = memorySession?.refreshToken ?? await SecureStore.getItemAsync(REFRESH_TOKEN_KEY);
    if (!refreshToken || !sessionGeneration.isCurrent(generation)) return null;
    try {
      const renewed = await request<AuthSession>(API_ROUTES.refresh, {
        method: "POST",
        body: JSON.stringify({ refreshToken }),
        signal,
      });
      if (!sessionGeneration.isCurrent(generation)) return null;
      memorySession = renewed;
      accessTokens.remember(renewed.accessToken);
      await persistSession(renewed, generation);
      return sessionGeneration.isCurrent(generation) ? renewed : null;
    } catch (error) {
      if (error instanceof ApiRequestError) {
        await handleRefreshFailure(sessionGeneration, generation, error, {
          onSessionReplaced: async () => {
            const message = SESSION_REPLACED_MESSAGE;
            if (AppState.currentState === "active") Alert.alert("Signed out", message);
            else await persistSessionReplacedNotice(message, generation);
            notifySessionInvalidated();
          },
          onUnauthorized: async () => {
            await clearSession({ preserveReplacementNotice: error.code === "SESSION_REPLACED" });
            if (error.code !== "SESSION_REPLACED") notifySessionInvalidated();
          },
        });
      }
      return null;
    }
  });
}

async function request<T>(path: string, init: RequestInit = {}, token?: string, onOrigin?: (origin: string) => void): Promise<T> {
  const generation = sessionGeneration.capture();
  const initialToken = accessTokens.latest(token);
  const response = await fetchWithSessionRefresh(
    (requestToken) => fetchResponse(path, init, requestToken, onOrigin),
    initialToken,
    async () => {
      if (!sessionGeneration.isCurrent(generation) || !accessTokens.has(initialToken)) return null;
      // A concurrent request may already have refreshed this token.
      if (memorySession && memorySession.accessToken !== initialToken) return memorySession;
      return refreshSavedSession();
    },
    path !== API_ROUTES.refresh && path !== API_ROUTES.logout,
  );

  const body = response.status === 204 ? undefined : await response.json().catch(() => undefined);
  if (!response.ok) {
    const apiError = (body as { error?: ApiError } | undefined)?.error;
    throw new ApiRequestError(
      apiError ?? {
        statusCode: response.status,
        code: "REQUEST_FAILED",
        message: "That didn't work. Please try again.",
      },
    );
  }
  if (body && typeof body === "object" && "data" in body) return (body as { data: T }).data;
  return body as T;
}

export function fetchReleaseNotes(platform: ReleaseNotePlatform, signal?: AbortSignal): Promise<readonly ReleaseNote[]> {
  return request(releaseNotesPath(platform), { signal });
}

export async function requestOtp(payload: OtpRequest): Promise<OtpRequestResult> {
  return request(API_ROUTES.requestOtp, { method: "POST", body: JSON.stringify(payload) });
}

export async function verifyOtp(payload: OtpVerification): Promise<OtpVerifyResult> {
  let result: OtpVerifyResult;
  try {
    result = await afterSessionSwitchProtocol(
      () => request<SessionSwitchCapabilities>(API_ROUTES.sessionSwitchCapabilities),
      () => request<OtpVerifyResult>(API_ROUTES.verifyOtp, {
        method: "POST",
        headers: { "x-uokay-session-switch": "v1" },
        body: JSON.stringify(payload),
      }),
    );
  } catch (error) {
    const unsupported = error instanceof SessionSwitchUnsupportedError;
    if (!unsupported && !(error instanceof SessionSwitchCapabilityUnavailableError)) throw error;
    throw new ApiRequestError({
      statusCode: unsupported ? 426 : 503,
      code: unsupported ? "SESSION_SWITCH_UPDATE_REQUIRED" : "NETWORK_UNAVAILABLE",
      message: error instanceof Error ? error.message : "Could not verify safe sign-in. Check your connection and try again.",
    });
  }
  const generation = sessionGeneration.capture();
  if (!sessionGeneration.isCurrent(generation)) throw new ApiRequestError({ statusCode: 401, code: "SESSION_ENDED", message: "Please sign in again." });
  if ("switchRequired" in result) return result;
  accessTokens.clear();
  accessTokens.remember(result.accessToken);
  memorySession = result;
  await persistSession(result, generation);
  return result;
}

export async function confirmSessionSwitch(confirmationToken: string): Promise<AuthSession> {
  const generation = sessionGeneration.capture();
  const session = await request<AuthSession>(API_ROUTES.confirmSessionSwitch, {
    method: "POST",
    body: JSON.stringify({ confirmationToken }),
  });
  if (!sessionGeneration.isCurrent(generation)) throw new ApiRequestError({ statusCode: 401, code: "SESSION_ENDED", message: "Please sign in again." });
  await clearCallHistoryCacheForOtherAccount(session.user.id);
  accessTokens.clear();
  accessTokens.remember(session.accessToken);
  memorySession = session;
  await persistSession(session, generation);
  return session;
}

export async function consumeSessionReplacedNotice(): Promise<string | null> {
  const notice = await SecureStore.getItemAsync(SESSION_REPLACED_NOTICE_KEY);
  if (notice) await SecureStore.deleteItemAsync(SESSION_REPLACED_NOTICE_KEY);
  return notice;
}

export async function restoreSession(signal?: AbortSignal): Promise<AuthSession | null> {
  if (memorySession) return memorySession;
  const generation = sessionGeneration.capture();
  const installationId = await currentInstallationId();
  const storedInstallationId = await SecureStore.getItemAsync(SESSION_INSTALLATION_ID_KEY);
  const installationDecision = installationSessionDecision(storedInstallationId, installationId);
  if (installationDecision === "clear") {
    await clearSession();
    return null;
  }
  const [accessToken, refreshToken] = await Promise.all([
    SecureStore.getItemAsync(ACCESS_TOKEN_KEY),
    SecureStore.getItemAsync(REFRESH_TOKEN_KEY),
  ]);
  if (!accessToken || !refreshToken || !sessionGeneration.isCurrent(generation)) return null;
  accessTokens.remember(accessToken);
  if (installationDecision === "bind-current-install") await SecureStore.setItemAsync(SESSION_INSTALLATION_ID_KEY, installationId);

  try {
    const user = await request<AuthenticatedUserProfile>(API_ROUTES.me, { signal }, accessToken);
    if (!sessionGeneration.isCurrent(generation)) return null;
    const refreshedByRequest = memorySession as AuthSession | null;
    if (refreshedByRequest) {
      refreshedByRequest.user = user;
      return refreshedByRequest;
    }
    memorySession = { accessToken, refreshToken, expiresIn: 0, user };
    return memorySession;
  } catch (error) {
    if (!(error instanceof ApiRequestError) || error.statusCode !== 401) return null;
  }

  // Keep saved credentials when the API is unreachable; only a rejected
  // refresh token should end the user's local sign-in session.
  return refreshSavedSession(signal);
}

export async function revalidateSession(): Promise<void> {
  if (!memorySession) return;
  await request(API_ROUTES.me, {}, memorySession.accessToken);
}

export async function clearSession({ preserveReplacementNotice = false }: { preserveReplacementNotice?: boolean } = {}) {
  sessionGeneration.end();
  refreshFlight.clear();
  const current = memorySession;
  memorySession = null;
  accessTokens.clear();
  if (current) {
    await request<{ revoked: boolean }>(API_ROUTES.logout, {
      method: "POST",
      body: JSON.stringify({ refreshToken: current.refreshToken }),
    }, current.accessToken).catch(() => undefined);
  }
  const removal = sessionStorageQueue.then(() => Promise.all([
    SecureStore.deleteItemAsync(ACCESS_TOKEN_KEY),
    SecureStore.deleteItemAsync(REFRESH_TOKEN_KEY),
    SecureStore.deleteItemAsync(SESSION_INSTALLATION_ID_KEY),
    ...(preserveReplacementNotice ? [] : [SecureStore.deleteItemAsync(SESSION_REPLACED_NOTICE_KEY)]),
    clearCallHistoryCache(),
  ])).then(() => undefined);
  sessionStorageQueue = removal.catch(() => undefined);
  await removal;
}

function accessToken(session: AuthSession | null) {
  if (!session) throw new ApiRequestError({ statusCode: 401, code: "UNAUTHENTICATED", message: "Please sign in again." });
  return accessTokens.latest(session.accessToken) ?? session.accessToken;
}

export function updateProfile(session: AuthSession, payload: ProfileUpdate) {
  return request<AuthenticatedUserProfile>(API_ROUTES.me, { method: "PATCH", body: JSON.stringify(payload) }, accessToken(session));
}

export function refreshProfileLocation(session: AuthSession): Promise<AuthenticatedUserProfile> {
  return request(API_ROUTES.profileLocationRefresh, { method: "POST" }, accessToken(session));
}

export function saveDeviceLocation(session: AuthSession, estimate: DeviceLocationEstimate): Promise<AuthenticatedUserProfile> {
  // The request contains only approximate place labels and the ISO country code.
  return request(API_ROUTES.profileLocationDetected, { method: "POST", body: JSON.stringify(estimate) }, accessToken(session));
}

export function getMatrimonyProfile(session: AuthSession) {
  return request<MatrimonyProfileView | null>(API_ROUTES.matrimonyProfile, {}, accessToken(session));
}

export function saveMatrimonyProfile(session: AuthSession, payload: SaveMatrimonyProfile) {
  return request<MatrimonyProfileView>(API_ROUTES.matrimonyProfile, { method: "PUT", body: JSON.stringify(payload) }, accessToken(session));
}

export function getMatrimonyVerificationStatus(session: AuthSession) {
  return request<MatrimonyVerificationView | null>(API_ROUTES.matrimonyVerification, {}, accessToken(session));
}

export function requestMatrimonyReview(session: AuthSession) {
  return request<MatrimonyVerificationView>(API_ROUTES.matrimonyVerification, { method: "POST" }, accessToken(session));
}

export function getMatrimonyCandidates(session: AuthSession) {
  return request<MatrimonyCandidate[]>(API_ROUTES.matrimonyDiscover, {}, accessToken(session));
}

export function getMatrimonyInterests(session: AuthSession) {
  return request<MatrimonyInterestInbox>(API_ROUTES.matrimonyInterests, {}, accessToken(session));
}

export function getMatrimonyShortlist(session: AuthSession) {
  return request<MatrimonyCandidate[]>(API_ROUTES.matrimonyShortlist, {}, accessToken(session));
}

export function setMatrimonyShortlist(session: AuthSession, userId: string, saved: boolean) {
  return request<{ saved: boolean }>(API_ROUTES.matrimonyShortlistMember(userId), { method: saved ? "POST" : "PUT" }, accessToken(session));
}

export function sendMatrimonyInterest(session: AuthSession, receiverId: string, message?: string) {
  return request<MatrimonyInterestView>(API_ROUTES.matrimonyInterests, { method: "POST", body: JSON.stringify({ receiverId, message }) }, accessToken(session));
}

export function respondMatrimonyInterest(session: AuthSession, id: string, status: "ACCEPTED" | "DECLINED") {
  return request<MatrimonyInterestView>(API_ROUTES.matrimonyInterestRespond(id), { method: "POST", body: JSON.stringify({ status }) }, accessToken(session));
}

export function getOnboardingStatus(session: AuthSession) {
  return request<OnboardingStatus>(V2_MOBILE_ROUTES.onboardingStatus, {}, accessToken(session));
}

export function saveOnboardingProgress(session: AuthSession, step: number) {
  return request<OnboardingStatus>(V2_MOBILE_ROUTES.onboardingProgress, { method: "PUT", body: JSON.stringify({ step }) }, accessToken(session));
}

export function saveOnboardingDateOfBirth(session: AuthSession, dateOfBirth: string) {
  return request<{ saved: true }>(V2_MOBILE_ROUTES.onboardingDateOfBirth, { method: "PUT", body: JSON.stringify({ dateOfBirth }) }, accessToken(session));
}

export function completeOnboarding(session: AuthSession) {
  return request<OnboardingStatus>(V2_MOBILE_ROUTES.onboardingComplete, { method: "POST", body: JSON.stringify({}) }, accessToken(session));
}

export function getLanguageCatalogue(session: AuthSession) {
  return request<LanguageCatalogueEntry[]>(V2_MOBILE_ROUTES.languages, {}, accessToken(session));
}

export function getInterestCatalogue(session: AuthSession) {
  return request<InterestCatalogueCategory[]>(V2_MOBILE_ROUTES.interests, {}, accessToken(session));
}

export function getAvatarCatalogue(session: AuthSession) {
  return request<AvatarCatalogueEntry[]>("/api/v1/master-data/avatars", {}, accessToken(session));
}

export function updateV2Profile(session: AuthSession, payload: Record<string, unknown>) {
  return request<AuthenticatedUserProfile>(V2_MOBILE_ROUTES.profile, { method: "PATCH", body: JSON.stringify(payload) }, accessToken(session));
}

export function getV2Profile(session: AuthSession) {
  return request<AuthenticatedUserProfile>(V2_MOBILE_ROUTES.profile, {}, accessToken(session));
}

export function updateV2Preferences(session: AuthSession, payload: {
  gender?: OnboardingGender;
  discoveryPreference?: DiscoveryPreference | null;
  audioCallsEnabled?: boolean;
  videoCallsEnabled?: boolean;
}) {
  return request<AuthenticatedUserProfile>(V2_MOBILE_ROUTES.profilePreferences, { method: "PATCH", body: JSON.stringify(payload) }, accessToken(session));
}

export function updateV2Languages(session: AuthSession, languageIds: string[]) {
  return request<AuthenticatedUserProfile>(V2_MOBILE_ROUTES.profileLanguages, { method: "PUT", body: JSON.stringify({ ids: languageIds }) }, accessToken(session));
}

export function updateV2Interests(session: AuthSession, interestIds: string[]) {
  return request<AuthenticatedUserProfile>(V2_MOBILE_ROUTES.profileInterests, { method: "PUT", body: JSON.stringify({ ids: interestIds }) }, accessToken(session));
}

export function exportMyData(session: AuthSession) {
  return request<UserDataExport>(API_ROUTES.meExport, {}, accessToken(session));
}

export function deleteMyAccount(session: AuthSession) {
  return request<{ deleted: true }>(API_ROUTES.meAccount, { method: "DELETE" }, accessToken(session));
}

export function getCreatorApplication(session: AuthSession) {
  return request<CreatorApplicationView | null>(API_ROUTES.creatorApplication, {}, accessToken(session));
}

export function submitCreatorApplication(session: AuthSession, payload: { displayName: string; introduction: string } & import("@uokay/contracts").CreatorHostPlan) {
  return request<CreatorApplicationView>(API_ROUTES.creatorApplication, { method: "POST", body: JSON.stringify(payload) }, accessToken(session));
}

export function withdrawCreatorApplication(session: AuthSession) {
  return request<CreatorApplicationView>(API_ROUTES.creatorApplication, { method: "DELETE" }, accessToken(session));
}

export function getCreatorPhotoReadiness(session:AuthSession,creatorId:string){
  return request<CelebrityPhotoReadiness>(API_ROUTES.creatorPhotoReadiness(creatorId),{headers:{"Cache-Control":"no-store"}},accessToken(session));
}

export function getCreatorDiscovery(session: AuthSession, limit = 20, signal?: AbortSignal) {
  const query = `?limit=${encodeURIComponent(Math.max(1, Math.min(25, Math.floor(limit))))}`;
  return request<CreatorDiscoveryProfile[]>(`${API_ROUTES.creatorDiscovery}${query}`, signal ? {signal} : {}, accessToken(session));
}

export function startCreatorLive(session: AuthSession, payload: StartCreatorLiveRoom) {
  return request<CreatorLiveStartResult>(API_ROUTES.creatorLiveStart, { method: "POST", body: JSON.stringify(payload) }, accessToken(session));
}

export function followCreator(session: AuthSession, creatorId: string) {
  return request<CreatorFollowResult>(API_ROUTES.creatorFollow(creatorId), { method: "POST" }, accessToken(session));
}

export function unfollowCreator(session: AuthSession, creatorId: string) {
  return request<CreatorFollowResult>(API_ROUTES.creatorFollow(creatorId), { method: "DELETE" }, accessToken(session));
}

export function getRecommended(session: AuthSession, filters: RecommendedFilters = {}, limit = 25, offset = 0) {
  return request<UserProfile[]>(`${API_ROUTES.discovery}${buildRecommendedPageQuery(filters, limit, offset)}`, {}, accessToken(session));
}

export function getNearbyDiscovery(session: AuthSession, filters: RecommendedFilters = {}, limit = 25, offset = 0) {
  return request<NearbyDiscoveryResponse>(buildNearbyDiscoveryPath(filters, limit, offset), {}, accessToken(session));
}

export async function getNearbyPaidPreview(session:AuthSession, signal?:AbortSignal) {
  return lockedNearbyCards(await request<unknown>(NEARBY_PAID_PREVIEW_PATH,{signal,headers:{"Cache-Control":"no-store"}},accessToken(session)));
}

export function getOfflineRecommended(session: AuthSession, filters: RecommendedFilters = {}, limit = 25, offset = 0) {
  const filtersQuery = buildRecommendedQuery(filters);
  const separator = filtersQuery ? "&" : "?";
  return request<UserProfile[]>(`${API_ROUTES.discovery}${filtersQuery}${separator}availability=offline&limit=${Math.min(25, Math.max(1, Math.floor(limit)))}&offset=${Math.min(475, Math.max(0, Math.floor(offset)))}`, {}, accessToken(session));
}

export function getSpinStatus(session: AuthSession) {
  return request<SpinStatus>(API_ROUTES.spin, { headers: { "Cache-Control": "no-cache, no-store", Pragma: "no-cache" } }, accessToken(session));
}

export function claimSpinReward(session: AuthSession, idempotencyKey: string) {
  return request<SpinStatus>(API_ROUTES.spinClaim, {
    method: "POST",
    headers: { "Cache-Control": "no-cache, no-store", Pragma: "no-cache" },
    body: JSON.stringify(idempotencyKey.startsWith("spin-ad-") ? { idempotencyKey, source: "REWARDED_AD" } : { idempotencyKey }),
  }, accessToken(session));
}

function qaOwnerToken(session: AuthSession, generation = sessionGeneration.capture()) {
  if (!sessionGeneration.isCurrent(generation) || memorySession?.user.id !== session.user.id)
    throw new ApiRequestError({ statusCode: 401, code: "UNAUTHENTICATED", message: "Please sign in again." });
  return memorySession.accessToken;
}
export function getQaSpinSponsoredBanners(session: AuthSession) {
  return request<unknown>(SPIN_SPONSORED_ROUTE, { headers: { "Cache-Control": "no-cache, no-store", Pragma: "no-cache" } }, accessToken(session));
}

export function getQaSpinStatus(session: AuthSession) {
  return request<QaSpinStatus>(API_ROUTES.spinQa, { headers: { "Cache-Control": "no-store" } }, qaOwnerToken(session));
}
function approvedQaVideoMetadata(metadata: QaSpinVideoMetadata | null | undefined): QaSpinVideoMetadata {
  if (metadata?.sha256 !== QA_SPIN_VIDEO_SHA256 || metadata.bytes !== QA_SPIN_VIDEO_BYTES || metadata.contentType !== QA_SPIN_VIDEO_CONTENT_TYPE) {
    throw new ApiRequestError({ statusCode: 502, code: "QA_VIDEO_MISMATCH", message: "The private video did not match the approved file." });
  }
  return metadata;
}

/** Read-only preflight: no playback grant, view receipt, or reward is created. */
export async function checkQaSpinVideoAvailability(session: AuthSession): Promise<void> {
  const generation = sessionGeneration.capture();
  let origin: string | undefined;
  const metadata = await request<QaSpinVideoMetadata>(API_ROUTES.spinQaVideoMetadata, { headers: { "Cache-Control": "no-store" } }, qaOwnerToken(session, generation), selected => { origin = selected; });
  qaOwnerToken(session, generation);
  approvedQaVideoMetadata(metadata);
  if (Platform.OS === "ios" && !origin?.startsWith("https://")) throw new ApiRequestError({ statusCode: 0, code: "QA_VIDEO_SECURE_ORIGIN_REQUIRED", message: "Private video requires a secure connection." });
}

export type QaSpinVideoSource = { uri: string; headers: Record<string, string> };
export type QaSpinVideoPlayback = { source: QaSpinVideoSource; release: () => void };

export async function getQaSpinVideoSource(session: AuthSession, attemptId: string, signal?: AbortSignal): Promise<QaSpinVideoPlayback> {
  const generation = sessionGeneration.capture();
  const currentToken = () => {
    if (signal?.aborted) throw new ApiRequestError({ statusCode: 0, code: "QA_VIDEO_CANCELLED", message: "Video download was cancelled." });
    return qaOwnerToken(session, generation);
  };
  const refreshOwner = async () => {
    currentToken();
    // Refresh uses its existing single-flight implementation. Do not abort a
    // shared session refresh merely because this private download was closed.
    const renewed = await refreshSavedSession();
    currentToken();
    return renewed?.user.id === session.user.id ? renewed : null;
  };
  let origin: string | undefined;
  const metaResponse = await fetchWithSessionRefresh(
    requestToken => { currentToken(); return fetchResponse(API_ROUTES.spinQaVideoMetadata, { headers: { "Cache-Control": "no-store" }, signal }, requestToken, selected => { origin = selected; }); },
    currentToken(), refreshOwner,
  );
  currentToken();
  if (!metaResponse.ok) throw new ApiRequestError({ statusCode: metaResponse.status, code: "QA_VIDEO_UNAVAILABLE", message: "The private video is unavailable. Try again." });
  const payload = await metaResponse.json().catch(() => null) as { data?: QaSpinVideoMetadata } | null;
  const metadata = approvedQaVideoMetadata(payload?.data);
  if (!origin) throw new ApiRequestError({ statusCode: 0, code: "API_NOT_CONFIGURED", message: "The UOkay API address is not configured for this build." });
  const attemptQuery = `?attemptId=${encodeURIComponent(attemptId)}`;
  if (Platform.OS !== "ios") {
    // Preserve the existing Android range player; use the current same-account
    // bearer AFTER metadata refresh, never the stale token captured at entry.
    return { source: {
      uri: `${origin}${API_ROUTES.spinQaVideo}${attemptQuery}`,
      headers: { Authorization: `Bearer ${currentToken()}`, "If-Range": `"${metadata.sha256}"` },
    }, release: () => undefined };
  }

  // AVPlayer cannot perform the app's refresh-aware bearer exchange. Download
  // the one approved file using authenticated HTTPS, no redirects, and the
  // exact server-issued attempt. The player receives only a local sandbox URI.
  if (!origin.startsWith("https://")) throw new ApiRequestError({ statusCode: 0, code: "QA_VIDEO_SECURE_ORIGIN_REQUIRED", message: "Private video requires a secure connection." });
  const url = `${origin}${API_ROUTES.spinQaVideoDownload}${attemptQuery}`;
  try {
    const response = await fetchWithSessionRefresh(
      async requestToken => {
        currentToken();
        const result = await expoFetch(url, {
          method: "GET", redirect: "error", credentials: "omit", signal,
          headers: { Authorization: `Bearer ${requestToken}`, Accept: QA_SPIN_VIDEO_CONTENT_TYPE, "Cache-Control": "no-store", Pragma: "no-cache" },
        });
        if (result.status === 401) await result.body?.cancel().catch(() => undefined);
        return result;
      },
      currentToken(), refreshOwner,
    );
    currentToken();
    const prepared = await prepareVerifiedPrivateMedia(response, metadata, createPrivateQaVideoFile, signal);
    try { currentToken(); }
    catch (error) { prepared.release(); throw error; }
    return { source: { uri: prepared.uri, headers: {} }, release: prepared.release };
  } catch {
    throw new ApiRequestError({ statusCode: 0, code: "QA_VIDEO_DOWNLOAD_FAILED", message: "Could not safely download the private video. Tap Watch Video to retry." });
  }
}
export function completeQaSpinAd(session: AuthSession, attemptId: string) {
  return request<QaSpinStatus>(API_ROUTES.spinQaAd, {method:"POST",body:JSON.stringify({attemptId})},accessToken(session));
}
export function startQaSpinVideo(session: AuthSession, idempotencyKey: string) {
  return request<QaSpinVideoAttempt>(API_ROUTES.spinQaVideoStart, { method: "POST", body: JSON.stringify({ idempotencyKey }) }, qaOwnerToken(session));
}
export function completeQaSpinVideo(session: AuthSession, attemptId: string) {
  return request<QaSpinStatus>(API_ROUTES.spinQaVideoComplete, { method: "POST", body: JSON.stringify({ attemptId }) }, qaOwnerToken(session));
}
export function cancelQaSpinVideo(session: AuthSession, attemptId: string) {
  return request<{ cancelled: boolean }>(API_ROUTES.spinQaVideoCancel, { method: "POST", body: JSON.stringify({ attemptId }) }, qaOwnerToken(session));
}
export function claimQaTestSpin(session: AuthSession, idempotencyKey: string) {
  return request<QaSpinStatus>(API_ROUTES.spinQaClaim, {method:"POST",body:JSON.stringify({idempotencyKey})},accessToken(session));
}

export function startSpinRewardedAd(session: AuthSession, platform: "android" | "ios", idempotencyKey: string) {
  return request<SpinRewardedAdAttempt>(API_ROUTES.spinAdStart, {
    method: "POST", headers: { "Cache-Control": "no-cache, no-store", Pragma: "no-cache" },
    body: JSON.stringify({ platform, idempotencyKey }),
  }, accessToken(session));
}
export function cancelSpinRewardedAd(session: AuthSession, attemptId: string) {
  return request<{ cancelled: boolean }>(API_ROUTES.spinAdCancel, {
    method: "POST", headers: { "Cache-Control": "no-cache, no-store", Pragma: "no-cache" },
    body: JSON.stringify({ attemptId }),
  }, accessToken(session));
}

export function getSpinHistory(session: AuthSession, page = 1, limit = 20) {
  return request<PaginatedResponse<SpinClaimHistoryItem>>(
    `${API_ROUTES.spinHistory}?page=${encodeURIComponent(page)}&limit=${encodeURIComponent(limit)}`,
    { headers: { "Cache-Control": "no-cache, no-store", Pragma: "no-cache" } },
    accessToken(session),
  );
}

export function startMatch(session: AuthSession, preferences: MatchPreferences, directAudioWaitingJoin = false) {
  return request<CallSession>(API_ROUTES.matches, { method: "POST", body: JSON.stringify({
    ...preferences,
    ...(directAudioWaitingJoin ? { directAudioWaitingProtocol: DIRECT_AUDIO_WAITING_PROTOCOL } : {}),
  }) }, accessToken(session));
}

export function getRandomConnectPricing(session: AuthSession) {
  return request<RandomConnectPricing>(API_ROUTES.matchesPricing, {}, accessToken(session));
}

export function startDirectCall(session: AuthSession, participantId: string, mode: "AUDIO" | "VIDEO", signal?: AbortSignal) {
  return request<CallSession>(API_ROUTES.matches, { method: "POST", body: JSON.stringify({ participantId, mode }), signal }, accessToken(session));
}

export function startMatrimonyIntroductionCall(session: AuthSession, interestId: string, mode: "AUDIO" | "VIDEO") {
  return request<CallSession>(API_ROUTES.matrimonyIntroductionCall(interestId), { method: "POST", body: JSON.stringify({ mode }) }, accessToken(session));
}

export function getCall(session: AuthSession, id: string) {
  return request<CallSession>(API_ROUTES.call(id), {}, accessToken(session));
}

export function getCallMediaStatus(session: AuthSession, id: string) {
  return request<CallMediaStatus>(API_ROUTES.callMediaStatus(id), {}, accessToken(session));
}

export interface CallRecordingConsentStatus {
  enabled: boolean;
  currentVersion: string;
  purpose: string;
  changedAt: string | null;
}

export interface CallRecordingReadiness {
  eligible: boolean;
  reason: "CALL_NOT_ACTIVE" | "PARTICIPANTS_NOT_CONFIRMED" | "CONSENT_REQUIRED" | "INFRASTRUCTURE_NOT_READY" | "READY";
  mediaScope: "AUDIO_ONLY";
  qaRecording?: { ready: boolean; canOffer: boolean; state: "OFF" | "AWAITING_CONSENT" | "STARTING" | "RECORDING" | "STOPPING"; canWithdraw: boolean; consentVersion?: string; purpose?: string };
}

export function getCallRecordingConsent(session: AuthSession) {
  return request<CallRecordingConsentStatus>(`${API_ROUTES.me}/call-recording-consent`, {}, accessToken(session));
}

export function grantCallRecordingConsent(session: AuthSession, consent: Pick<CallRecordingConsentStatus, "currentVersion" | "purpose">) {
  return request<CallRecordingConsentStatus>(`${API_ROUTES.me}/call-recording-consent`, {
    method: "PUT",
    body: JSON.stringify({ accepted: true, version: consent.currentVersion, purpose: consent.purpose }),
  }, accessToken(session));
}

export function revokeCallRecordingConsent(session: AuthSession) {
  return request<CallRecordingConsentStatus>(`${API_ROUTES.me}/call-recording-consent`, { method: "DELETE" }, accessToken(session));
}

export function getCallRecordingReadiness(session: AuthSession, callId: string) {
  return request<CallRecordingReadiness>(`${API_ROUTES.call(callId)}/recording-readiness`, {}, accessToken(session));
}

export function affirmQaCallRecording(session: AuthSession, callId: string, consentVersion: string, purpose: string) {
  return request<{ affirmationStored: boolean }>(`${API_ROUTES.call(callId)}/recording-affirmation`, {
    method: "PUT", body: JSON.stringify({ accepted: true, indicatorAcknowledged: true, version: consentVersion, purpose }),
  }, accessToken(session));
}

export function withdrawQaCallRecording(session: AuthSession, callId: string) {
  return request<{ withdrawalStored: boolean; stopConfirmed: boolean }>(`${API_ROUTES.call(callId)}/recording-affirmation`, { method: "DELETE" }, accessToken(session));
}

export function getCurrentCall(session: AuthSession, signal?: AbortSignal) {
  return request<CallSession | null>(API_ROUTES.currentCall, { signal }, accessToken(session));
}

export function refreshPresence(session: AuthSession) {
  return enqueuePresenceRequest(() => request<AuthenticatedUserProfile>(API_ROUTES.me, {}, accessToken(session)));
}

export function disconnectPresence(session: AuthSession) {
  return enqueuePresenceRequest(() => request<{ disconnected: true }>(`${API_ROUTES.me}/presence/disconnect`, { method: "POST" }, accessToken(session)));
}

export function joinCallWaitingRoom(session: AuthSession, mode: "AUDIO" | "VIDEO", directAudioJoin = false) {
  return request<CallWaitingLease>(API_ROUTES.waitingCall, { method: "POST", body: JSON.stringify({ mode, directAudioJoin }) }, accessToken(session));
}

export function getDirectAudioWaitingCapability(session: AuthSession) {
  return request<DirectAudioWaitingCapability>(API_ROUTES.directAudioWaitingCapability, {}, accessToken(session));
}

export function renewCallWaitingRoom(session: AuthSession, id: string) {
  return request<CallWaitingLease>(API_ROUTES.waitingCallLease(id), { method: "PATCH" }, accessToken(session));
}

/** A real install-bound background admission may be obtained only after explicit
 * opt-in and verified push registration. Older registration servers do not
 * return a row ID; do not invent one. Disabled until delivery proof. */
export async function admitBackgroundWaitingOverlay(session: AuthSession, lease: CallWaitingLease,
  registration: {installationId: string; registrationId: string}, optedIn: boolean): Promise<BackgroundWaitingLease | null> {
  if (!BACKGROUND_WAITING_LEASE_INTEGRATED || !optedIn || !registration.registrationId || !lease.id ||
      (lease.mode !== "AUDIO" && lease.mode !== "VIDEO") || !Number.isFinite(Date.parse(lease.expiresAt)) ||
      Date.parse(lease.expiresAt) <= Date.now()) return null;
  const installationId = await currentInstallationId();
  if (installationId !== registration.installationId) return null;
  const response = await request<unknown>(API_ROUTES.waitingCallLease(lease.id)+"/background", {
    method: "POST", body: JSON.stringify({ installationId, registrationId: registration.registrationId }),
  }, accessToken(session));
  return acceptBackgroundWaitingAdmission(response, {accountId:session.user.id,id:lease.id,mode:lease.mode,
    installationId,registrationId:registration.registrationId}, Date.now());
}
export function leaveCallWaitingRoom(session: AuthSession, id: string) {
  return request<{ left: true }>(API_ROUTES.waitingCallLease(id), { method: "DELETE" }, accessToken(session));
}

export function getCallGiftCatalog(session: AuthSession, callId: string) {
  return request<CallGiftCatalog>(API_ROUTES.call(callId) + "/gifts/catalog", {}, accessToken(session));
}

export function getCallGifts(session: AuthSession, callId: string) {
  return request<CallGiftReceipt[]>(API_ROUTES.call(callId) + "/gifts", {}, accessToken(session));
}

export function sendCallGift(session: AuthSession, callId: string, payload: PendingCallGift) {
  return request<CallGiftReceipt>(API_ROUTES.call(callId) + "/gifts", { method: "POST", body: JSON.stringify(payload) }, accessToken(session));
}

export function getP2pMediaConfig(session: AuthSession, id: string) {
  return request<{ role: "OFFERER" | "ANSWERER"; relayOnly: true; iceServers: { urls: string; username: string; credential: string }[] }>(`${API_ROUTES.call(id)}/p2p/config`, {}, accessToken(session));
}
export function sendP2pSignal(session: AuthSession, id: string, signal: import("../p2p-peer-engine").P2pSignal) {
  return request<{ sequence: number }>(`${API_ROUTES.call(id)}/p2p/signals`, { method: "POST", body: JSON.stringify(signal) }, accessToken(session));
}
export function readP2pSignals(session: AuthSession, id: string, after: number) {
  return request<{ cursor: number; signals: import("../p2p-peer-engine").P2pReceived[] }>(`${API_ROUTES.call(id)}/p2p/signals?after=${after}`, {}, accessToken(session));
}

export function getCallMediaToken(session: AuthSession, id: string) {
  return request<{ serverUrl: string; participantToken: string }>(`${API_ROUTES.call(id)}/media-token`, {}, accessToken(session));
}

export function getLiveRoomMediaToken(session: AuthSession, id: string) {
  return request<{ serverUrl: string; participantToken: string; canPublishAudio: boolean; canPublishVideo: boolean; isCreatorHost: boolean }>(`${API_ROUTES.room(id)}/media-token`, {}, accessToken(session));
}

export interface CallHistoryPageResponse extends PaginatedResponse<CallHistoryItem> {
  offline?: boolean;
  cachedAt?: string;
}

export async function getCallHistoryPage(session: AuthSession, page = 1, limit = 30): Promise<CallHistoryPageResponse> {
  const query = `?page=${encodeURIComponent(page)}&limit=${encodeURIComponent(limit)}`;
  try {
    const response = await request<PaginatedResponse<CallHistoryItem>>(`${API_ROUTES.calls}${query}`, {}, accessToken(session));
    if (page === 1) await saveCallHistoryCache(session.user.id, response.items);
    return response;
  } catch (error) {
    if (page !== 1) throw error;
    const cached = await readCallHistoryCache(session.user.id);
    if (!cached) throw error;
    return { items: cached.items, page: 1, pageSize: cached.items.length, total: cached.items.length, offline: true, cachedAt: cached.cachedAt };
  }
}

export function getCallHistory(session: AuthSession) {
  return getCallHistoryPage(session).then((page) => page.items);
}

export interface FavouriteUsersResponse {
  items: UserProfile[];
  notifyWhenOnline: boolean;
}

export function getFavourites(session: AuthSession) {
  return request<FavouriteUsersResponse>("/api/v1/favourites", {}, accessToken(session));
}

export function addFavourite(session: AuthSession, userId: string) {
  return request<{ userId: string; createdAt: string }>(`/api/v1/favourites/${encodeURIComponent(userId)}`, { method: "PUT" }, accessToken(session))
    .then(() => ({ added: true, alreadyAdded: false }))
    .catch((error: unknown) => {
      if (error instanceof ApiRequestError && error.code === "ALREADY_FAVOURITE") return { added: false, alreadyAdded: true };
      throw error;
    });
}

export function removeFavourite(session: AuthSession, userId: string) {
  return request<{ removed: true }>(`/api/v1/favourites/${encodeURIComponent(userId)}`, { method: "DELETE" }, accessToken(session))
    .then(() => ({ removed: true, alreadyRemoved: false }))
    .catch((error: unknown) => {
      if (error instanceof ApiRequestError && error.code === "FAVOURITE_NOT_FOUND") return { removed: false, alreadyRemoved: true };
      throw error;
    });
}

export function updateFavouriteOnlinePreference(session: AuthSession, enabled: boolean) {
  return request<{ enabled: boolean }>("/api/v1/favourites/notification-preference", { method: "PUT", body: JSON.stringify({ enabled }) }, accessToken(session));
}

export type NativePushEvent = "FAVOURITE_AVAILABLE" | "INCOMING_CALL" | "SESSION_REPLACED";
export type NativePushDeviceProvider = "FCM" | "APNS";
export type NativePushDeviceEnvironment = "DEVELOPMENT" | "PRODUCTION";

/** Register an OS-issued token against this authenticated account and current install. */
export async function registerNativePushDevice(
  session: AuthSession,
  input: { provider: NativePushDeviceProvider; environment: NativePushDeviceEnvironment; token: string; authorizedEvents: NativePushEvent[] },
): Promise<NativePushRegistrationReceipt> {
  const installationId = await currentInstallationId();
  const result=await request<unknown>(`/api/v1/notifications/devices/${encodeURIComponent(installationId)}`, {
    method: "PUT",
    body: JSON.stringify(input),
  }, accessToken(session));
  const receipt=nativePushRegistrationReceipt(result,installationId);
  if(!receipt)throw new Error("Device registration could not be verified.");
  return receipt;
}

/** Explicitly revoke this account's token on the current install. Sign-out also revokes it server-side. */
export async function unregisterNativePushDevice(session: AuthSession): Promise<{ removed: number }> {
  const installationId = await currentInstallationId();
  return request(`/api/v1/notifications/devices/${encodeURIComponent(installationId)}`, { method: "DELETE" }, accessToken(session));
}

export function acceptCall(session: AuthSession, id: string) {
  return request<CallSession>(API_ROUTES.acceptCall(id), { method: "POST" }, accessToken(session));
}

export function cancelCall(session: AuthSession, id: string) {
  return request<CallSession>(API_ROUTES.cancelCall(id), { method: "POST" }, accessToken(session));
}

export function endCall(session: AuthSession, id: string) {
  return request<CallSession>(API_ROUTES.endCall(id), { method: "POST" }, accessToken(session));
}

export function getCallFeedback(session: AuthSession, id: string) {
  return request<CallFeedback | null>(`${API_ROUTES.call(id)}/feedback`, {}, accessToken(session));
}

export function submitCallFeedback(session: AuthSession, id: string, payload: SubmitCallFeedbackRequest) {
  return request<CallFeedback>(`${API_ROUTES.call(id)}/feedback`, { method: "POST", body: JSON.stringify(payload) }, accessToken(session));
}

export function submitReport(session: AuthSession, payload: SafetyReport) {
  return request<{ id: string }>(API_ROUTES.reports, { method: "POST", body: JSON.stringify(payload) }, accessToken(session));
}

export function blockUser(session: AuthSession, userId: string) {
  return request<{ blocked: true }>(API_ROUTES.block(userId), { method: "POST", body: JSON.stringify({}) }, accessToken(session));
}

export function getBlockedAccounts(session: AuthSession) {
  return request<BlockedAccountView[]>(API_ROUTES.blocks, {}, accessToken(session));
}

export function unblockUser(session: AuthSession, userId: string) {
  return request<{ unblocked: true }>(API_ROUTES.block(userId), { method: "DELETE" }, accessToken(session));
}

export function getFollowSummary(session:AuthSession){
  return request<FollowSummary>(`${API_ROUTES.friends}/follow-summary`,{},accessToken(session));
}

export function getFollowList(session:AuthSession,direction:FollowDirection,page=1,limit=25){
 return request<PaginatedResponse<UserProfile>>(`${API_ROUTES.friends}/follow-list?direction=${encodeURIComponent(direction)}&page=${page}&limit=${limit}`,{},accessToken(session));
}
export function getFriends(session: AuthSession) {
  return request<FriendsOverview>(API_ROUTES.friends, {}, accessToken(session));
}

export function createFriendRequest(session: AuthSession, payload: CreateFriendRequest) {
  return request<FriendRequestView>(API_ROUTES.friendRequests, { method: "POST", body: JSON.stringify(payload) }, accessToken(session));
}

export function acceptFriendRequest(session: AuthSession, requestId: string) {
  return request<FriendRequestView>(API_ROUTES.acceptFriendRequest(requestId), { method: "POST" }, accessToken(session));
}

export function removeFriendRequest(session: AuthSession, requestId: string) {
  return request<{ removed: true }>(API_ROUTES.removeFriendRequest(requestId), { method: "DELETE" }, accessToken(session));
}

export function getNotifications(session: AuthSession) {
  return request<NotificationView[]>(API_ROUTES.notifications, {}, accessToken(session));
}

export function markNotificationRead(session: AuthSession, notificationId: string) {
  return request<NotificationView>(API_ROUTES.notificationRead(notificationId), { method: "POST" }, accessToken(session));
}

export function markAllNotificationsRead(session: AuthSession) {
  return request<{ updated: number }>(API_ROUTES.notificationsReadAll, { method: "POST" }, accessToken(session));
}

export function getConversations(session: AuthSession) {
  return request<ConversationSummary[]>(API_ROUTES.conversations, {}, accessToken(session));
}

export function createConversation(session: AuthSession, payload: CreateConversation) {
  return request<ConversationSummary>(API_ROUTES.conversations, { method: "POST", body: JSON.stringify(payload) }, accessToken(session));
}

export function getConversationMessages(session: AuthSession, conversationId: string, page = 1, limit = 30) {
  const query = new URLSearchParams({ page: String(page), limit: String(limit) });
  return request<PaginatedResponse<ChatMessage>>(`${API_ROUTES.conversationMessages(conversationId)}?${query.toString()}`, {}, accessToken(session));
}

export function sendConversationMessage(session: AuthSession, conversationId: string, payload: SendChatMessage) {
  return request<ChatMessage>(API_ROUTES.conversationMessages(conversationId), { method: "POST", body: JSON.stringify(payload) }, accessToken(session));
}

export function getLiveRooms(session: AuthSession, language?: string, category?: RoomCategory, signal?: AbortSignal) {
  return request<LiveRoomSummary[]>(`${API_ROUTES.rooms}${buildRoomFilterQuery(language, category)}`, signal ? {signal} : {}, accessToken(session));
}

export type CurrentHostedRoom = Pick<LiveRoomSummary,"id"|"title"|"language"|"category"|"status"|"interestIds">;
export async function getRadioRoomEditorCapability(session:AuthSession):Promise<RadioEditorCapability>{
  try{return parseRadioEditorCapability(await request<unknown>(`${API_ROUTES.rooms}/current-hosted`,{},accessToken(session)));}
  catch(cause){return radioEditorFailure(cause instanceof ApiRequestError?cause.statusCode:undefined);}
}
export async function getCurrentHostedRoom(session: AuthSession) {
  const capability=await getRadioRoomEditorCapability(session);
  if(capability.state!=="ready"&&!capability.owned)throw new ApiRequestError({statusCode:503,code:"ROOM_EDITOR_UNAVAILABLE",message:"Room editor requires the updated server."});
  return capability.owned;
}

export function updateHostedRoom(session:AuthSession,id:string,payload:{title:string;language:string;interestIds:string[]}) {
  return request<CurrentHostedRoom>(API_ROUTES.room(id),{method:"PATCH",body:JSON.stringify(payload)},accessToken(session));
}

export function getLiveRoom(session: AuthSession, roomId: string) {
  return request<LiveRoomDetail>(API_ROUTES.room(roomId), {}, accessToken(session));
}

export function createLiveRoom(session: AuthSession, payload: CreateLiveRoom) {
  return request<LiveRoomDetail>(API_ROUTES.rooms, { method: "POST", body: JSON.stringify(payload) }, accessToken(session));
}

export function joinLiveRoom(session: AuthSession, roomId: string) {
  return request<LiveRoomDetail>(API_ROUTES.joinRoom(roomId), { method: "POST", body: JSON.stringify({}) }, accessToken(session));
}

export function joinLiveRoomWithConsent(session: AuthSession, roomId: string, adultFlirtConsent: boolean) {
  return request<LiveRoomDetail>(API_ROUTES.joinRoom(roomId), { method: "POST", body: JSON.stringify({ adultFlirtConsent }) }, accessToken(session));
}

export function leaveLiveRoom(session: AuthSession, roomId: string) {
  return request<LiveRoomDetail>(API_ROUTES.leaveRoom(roomId), { method: "POST" }, accessToken(session));
}

export function promoteLiveRoomSpeaker(session: AuthSession, roomId: string, userId: string) {
  return request<LiveRoomDetail>(API_ROUTES.promoteRoomSpeaker(roomId, userId), { method: "POST" }, accessToken(session));
}

export function revokeLiveRoomSpeaker(session: AuthSession, roomId: string, userId: string) {
  return request<LiveRoomDetail>(API_ROUTES.promoteRoomSpeaker(roomId, userId), { method: "DELETE" }, accessToken(session));
}

export function endLiveRoom(session: AuthSession, roomId: string) {
  return request<LiveRoomDetail>(API_ROUTES.endRoom(roomId), { method: "POST" }, accessToken(session));
}

export function getRoomMessages(session: AuthSession, roomId: string) {
  return request<RoomMessage[]>(API_ROUTES.roomMessages(roomId), {}, accessToken(session));
}

export function sendRoomMessage(session: AuthSession, roomId: string, body: string) {
  return request<RoomMessage>(API_ROUTES.roomMessages(roomId), { method: "POST", body: JSON.stringify({ body }) }, accessToken(session));
}

export function getMyRoomSpeakerRequest(session: AuthSession, roomId: string) {
  return request<RoomSpeakerRequest | null>(API_ROUTES.myRoomSpeakerRequest(roomId), {}, accessToken(session));
}

export function getRoomSpeakerRequests(session: AuthSession, roomId: string) {
  return request<RoomSpeakerRequest[]>(API_ROUTES.roomSpeakerRequests(roomId), {}, accessToken(session));
}

export function requestRoomSpeaker(session: AuthSession, roomId: string) {
  return request<RoomSpeakerRequest>(API_ROUTES.roomSpeakerRequests(roomId), { method: "POST" }, accessToken(session));
}

export function cancelRoomSpeakerRequest(session: AuthSession, roomId: string) {
  return request<RoomSpeakerRequest>(API_ROUTES.myRoomSpeakerRequest(roomId), { method: "DELETE" }, accessToken(session));
}

export function acceptRoomSpeakerRequest(session: AuthSession, roomId: string, requestId: string) {
  return request<RoomSpeakerRequest>(API_ROUTES.acceptRoomSpeakerRequest(roomId, requestId), { method: "POST" }, accessToken(session));
}

export function declineRoomSpeakerRequest(session: AuthSession, roomId: string, requestId: string) {
  return request<RoomSpeakerRequest>(API_ROUTES.declineRoomSpeakerRequest(roomId, requestId), { method: "POST" }, accessToken(session));
}

export function getDemoWallet(session: AuthSession) {
  return request<DemoWalletView>(API_ROUTES.wallet, {}, accessToken(session));
}

export function simulateQaCoinPurchase(session: AuthSession, packageId: string, idempotencyKey: string) {
  return request<DemoWalletView>(API_ROUTES.walletQaPurchase, { method: "POST", body: JSON.stringify({ packageId, idempotencyKey }) }, accessToken(session));
}

export function grantDemoWalletCredits(session: AuthSession) {
  return request<DemoWalletView>(API_ROUTES.walletDemoGrant, { method: "POST" }, accessToken(session));
}

export function getRoomGiftCatalog(session: AuthSession, roomId: string) {
  return request<VirtualGiftCatalogItem[]>(API_ROUTES.roomGiftCatalog(roomId), {}, accessToken(session));
}

export function getRoomGifts(session: AuthSession, roomId: string) {
  return request<RoomGift[]>(API_ROUTES.roomGifts(roomId), {}, accessToken(session));
}

export function sendVirtualRoomGift(session: AuthSession, roomId: string, payload: { recipientId: string; giftCode: string; idempotencyKey: string }) {
  return request<RoomGift>(API_ROUTES.roomGifts(roomId), { method: "POST", body: JSON.stringify(payload) }, accessToken(session));
}

export function getRoomTriviaGame(session: AuthSession, roomId: string) {
  return request<RoomTriviaGame | null>(API_ROUTES.roomGame(roomId), {}, accessToken(session));
}

export function getRoomTriviaHistory(session: AuthSession, roomId: string) {
  return request<RoomTriviaHistoryItem[]>(API_ROUTES.roomGameHistory(roomId), {}, accessToken(session));
}

export function startRoomTriviaGame(session: AuthSession, roomId: string) {
  return request<RoomTriviaGame>(API_ROUTES.startRoomGame(roomId), { method: "POST" }, accessToken(session));
}

export function submitRoomTriviaAnswer(session: AuthSession, roomId: string, optionIndex: number) {
  return request<RoomTriviaGame>(API_ROUTES.answerRoomGame(roomId), { method: "POST", body: JSON.stringify({ optionIndex }) }, accessToken(session));
}

export function advanceRoomTriviaGame(session: AuthSession, roomId: string) {
  return request<RoomTriviaGame>(API_ROUTES.nextRoomGameRound(roomId), { method: "POST" }, accessToken(session));
}

export function getMemberFollow(session:AuthSession,id:string) {return request<CreatorFollowResult>(`/api/v1/friends/following/${encodeURIComponent(id)}`,{},accessToken(session));}
export function setMemberFollow(session:AuthSession,id:string,follow:boolean) {return request<CreatorFollowResult>(`/api/v1/friends/following/${encodeURIComponent(id)}`,{method:follow?"POST":"DELETE"},accessToken(session));}

// Real community feed uses the same authenticated, refresh-aware request pipeline.
// No fallback to the synthetic /feed QA fixtures.
export function getCommunityFeed(session: AuthSession, cursor?: string, signal?: AbortSignal) {
  return request<import("@uokay/contracts").CommunityFeedPage>(`/api/v1/community-feed${cursor ? "?cursor="+encodeURIComponent(cursor) : ""}`, { signal }, accessToken(session));
}
export function submitCommunityMoment(session: AuthSession, payload: import("@uokay/contracts").CommunityMomentSubmission, signal?: AbortSignal) {
  return request<import("@uokay/contracts").CommunityOwnMoment>("/api/v1/community-feed", { method:"POST", body:JSON.stringify(payload), signal }, accessToken(session));
}
export function setCommunityMomentLike(session: AuthSession, id: string, liked:boolean, signal?: AbortSignal) {
  return request<import("@uokay/contracts").CommunityMomentLike>(`/api/v1/community-feed/${encodeURIComponent(id)}/like`, { method:"POST", body:JSON.stringify({liked}), signal }, accessToken(session));
}
export function reportCommunityMoment(session: AuthSession, id:string, signal?: AbortSignal) {
  return request<{received:true}>(`/api/v1/community-feed/${encodeURIComponent(id)}/report`, {method:"POST",body:"{}",signal}, accessToken(session));
}
export function removeCommunityMoment(session: AuthSession, id:string, signal?: AbortSignal) {
  return request<{removed:true}>(`/api/v1/community-feed/${encodeURIComponent(id)}`, {method:"DELETE",signal}, accessToken(session));
}
