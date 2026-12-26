export type ApiError = {
  statusCode: number;
  code: string;
  message: string;
};

export type ApiResult<T> = { data: T } | { error: ApiError };

export interface PaginatedResponse<T> {
  items: T[];
  page: number;
  pageSize: number;
  total: number;
}

export type CallMode = "AUDIO" | "VIDEO";
export type CallAvailability = CallMode | null;
export type CallStatus = "QUEUED" | "RINGING" | "ACTIVE" | "ENDED" | "CANCELLED" | "DECLINED" | "MISSED" | "FAILED";
export type UserGender = "MALE" | "FEMALE" | "OTHER";
export type DiscoveryPreference = "WOMEN" | "MEN" | "EVERYONE";
export type AvatarGenderCategory = "MALE" | "FEMALE" | "NEUTRAL";
export type PresencePreference = "ONLINE" | "OFFLINE" | "DO_NOT_DISTURB" | "AWAY";
export type UserPresence = "AVAILABLE" | "BUSY" | "DO_NOT_DISTURB" | "AWAY" | "OFFLINE" | "UNKNOWN";

export interface DefaultAvatarSummary {
  id: string;
  avatarCode: string;
  genderCategory: AvatarGenderCategory;
  assetKey: string;
  displayName: string;
}

export interface UserProfile {
  id: string;
  nickname: string;
  /** Explicit administrator-approved celebrity classification only; not identity verification. */
  celebrityApproved?: boolean;
  /** Private owner-authorized featured QA classification; never returned to public viewers. */
  featuredCelebrity?: true;
  /** Public integer age only; date of birth is never included in discovery. */
  age: number | null;
  /** Presence state from the API; UNKNOWN must not be rendered as online. */
  presence: UserPresence;
  /** When this profile became offline; null when the transition time is unknown. */
  offlineSinceAt: string | null;
  avatarUrl: string | null;
  bio: string | null;
  languages: string[];
  /** Optional user-approved city/region label. Raw coordinates are never stored. */
  locationName: string | null;
  showLocation: boolean;
  interests: string[];
  online: boolean;
  callAvailability: CallAvailability;
  /** Coarse duration only when verified billable media and balance data exist; null means unknown. */
  busyCallEstimate?: BusyCallDurationEstimate | null;
  gender: UserGender | null;
  audioCallsEnabled: boolean;
  videoCallsEnabled: boolean;
  defaultAvatarId: string | null;
  defaultAvatar: DefaultAvatarSummary | null;
}

export type NearbyMatchScope = "CITY" | "STATE";
export type NearbyDiscoveryStatus = "READY" | "LOCATION_SHARING_DISABLED" | "GPS_LOCATION_UNAVAILABLE" | "NO_MATCHES";

/**
 * Approximate same-city/state discovery. This deliberately carries no
 * coordinates, distances, or private location provenance.
 */
export interface NearbyDiscoveryResponse {
  status: NearbyDiscoveryStatus;
  matches: Array<{ profile: UserProfile; matchScope: NearbyMatchScope }>;
  /** Language-compatible discovery is kept separate from locality matches. */
  languageFallback: UserProfile[];
}

export interface BusyCallDurationEstimate {
  lowerMinutes: 0 | 5 | 10 | 15 | 30 | 60;
  upperMinutes: 5 | 10 | 15 | 30 | 60 | 120;
  approximate: true;
  variable: true;
}

export interface RandomConnectPricing {
  scope: "RANDOM_CONNECT";
  unit: "DEMO_UCOINS_PER_MINUTE";
  ratesPerMinute: { AUDIO: number; VIDEO: number };
  payer: "INITIATOR";
  /** False until provider-connected billing is implemented and verified. */
  billingEnabled: boolean;
  chargeCondition: "VERIFIED_MEDIA_CONNECTED";
  /** Explains why rates are informational instead of an active charge. */
  disabledReason: "MEDIA_CONNECTED_LIFECYCLE_UNVERIFIED" | null;
}

export interface CallMediaStatus {
  signalingActive: boolean;
  providerParticipants: "UNAVAILABLE" | "UNKNOWN" | "NONE" | "PARTIAL" | "BOTH";
  /** LiveKit webhook track publication does not prove delivered media. */
  mediaDelivery: "UNVERIFIED";
  billingEnabled: false;
}

export interface BlockedAccountView {
  id: string;
  nickname: string;
  avatarUrl: string | null;
  bio: string | null;
  languages: string[];
  interests: string[];
  blockedAt: string;
}

export interface AuthSession {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
  user: AuthenticatedUserProfile;
}

export interface SessionSwitchRequired {
  switchRequired: true;
  confirmationToken: string;
  deviceLabel: "another device";
  expiresIn: number;
}

export type OtpVerifyResult = AuthSession | SessionSwitchRequired;

export type LocationSource = "MANUAL" | "IP_GEOLOCATION" | "DEVICE_GPS" | "DEVICE_REGION";
/** Approximate device assertion only: no coordinates, raw address, IP, timezone, or locale. */
export interface DeviceLocationEstimate {
  source: "DEVICE_GPS" | "DEVICE_REGION";
  city?: string | null;
  state?: string | null;
  countryCode: string;
}

/** Private fields returned only to the signed-in account, never to discovery. */
export interface AuthenticatedUserProfile extends UserProfile {
  presencePreference: PresencePreference;
  presencePreferenceStartsAt: string | null;
  presencePreferenceExpiresAt: string | null;
  fullName: string | null;
  /** Private date-only value, returned only to the authenticated account owner. */
  dateOfBirth: string | null;
  discoveryPreference: DiscoveryPreference | null;
  onboardingStep: number;
  onboardingCompleted: boolean;
  manualLocationName: string | null;
  autoLocationEnabled: boolean;
  locationCity: string | null;
  locationState: string | null;
  locationCountry: string | null;
  locationCountryCode: string | null;
  locationSource: LocationSource | null;
  locationIsApproximate: boolean | null;
  locationDetectedAt: string | null;
  locationUpdatedAt: string | null;
}

export interface OtpRequest {
  phoneNumber: string;
  countryCode: string;
}

export interface OtpVerification extends OtpRequest {
  code: string;
  ageConfirmed: true;
  termsAccepted: true;
  privacyAccepted: true;
}

export interface OtpRequestResult {
  delivery: "QA_SIMULATION";
  expiresIn: number;
}

export interface ProfileUpdate {
  fullName?: string;
  nickname?: string;
  avatarUrl?: string | null;
  bio?: string | null;
  languages?: string[];
  locationName?: string | null;
  manualLocationName?: string | null;
  autoLocationEnabled?: boolean;
  showLocation?: boolean;
  interests?: string[];
  callAvailability?: CallAvailability;
  defaultAvatarId?: string | null;
  presencePreference?: PresencePreference;
  presencePreferenceStartsAt?: string | null;
  presencePreferenceExpiresAt?: string | null;
}

export interface UserDataExport {
  exportedAt: string;
  account: {
    id: string;
    phoneE164: string;
    countryCode: string;
    dateOfBirth: string | null;
    fullName: string | null;
    nickname: string;
    locationName: string | null;
    autoLocationEnabled: boolean;
    showLocation: boolean;
    manualLocationName: string | null;
    locationCity: string | null;
    locationState: string | null;
    locationCountry: string | null;
    locationCountryCode: string | null;
    locationSource: LocationSource | null;
    locationIsApproximate: boolean | null;
    locationDetectedAt: string | null;
    locationUpdatedAt: string | null;
    avatarUrl: string | null;
    bio: string | null;
    languages: string[];
    interests: string[];
    status: "ACTIVE" | "SUSPENDED" | "DELETION_PENDING";
    lastSeenAt: string | null;
    offlineSinceAt: string | null;
    acceptedTermsAt: string;
    acceptedTermsVersion: string;
    acceptedPrivacyAt: string | null;
    acceptedPrivacyVersion: string | null;
    ageSelfConfirmedAt: string | null;
    createdAt: string;
    updatedAt: string;
  };
  data: Record<string, unknown>;
}

export type CreatorApplicationStatus = "PENDING" | "APPROVED" | "REJECTED" | "WITHDRAWN";

export interface CreatorHostPlan {
  plannedRoomTitle?: string;
  plannedRoomLanguage?: string;
  plannedRoomPurpose?: string;
  plannedRoomInterestIds?: string[];
}
export interface CreatorApplicationView extends CreatorHostPlan {
  id: string;
  displayName: string;
  introduction: string;
  status: CreatorApplicationStatus;
  createdAt: string;
  updatedAt: string;
  /** Present only for a time-bounded development QA assignment; no persisted approval is implied. */
  qaTemporary?: true;
  qaAccessExpiresAt?: string;
}

export interface CreatorFollowResult {
  creatorId: string;
  isFollowing: boolean;
}

/** Public profile for an admin-approved creator application. No verification or schedule is implied. */
export interface CreatorDiscoveryProfile extends UserProfile {
  /** A featured-only preview has no approved creator or active temporary host to follow. */
  followUnavailable?: true;
  /** Optional ISO-3166 approximate country, only when the creator has enabled public location sharing. */
  publicCountryCode?: string | null;
  displayName: string;
  isFollowing: boolean;
  /** The creator's actual, open Celebrity Connect room, if one exists. */
  liveRoom: CreatorLiveRoom | null;
  /** True only while the API's exact-account QA assignment is active. */
  qaTemporary?: true;
}

export interface CreatorLiveRoom {
  id: string;
  title: string;
  language: string;
  createdAt: string;
  /** Connected LiveKit participants excluding the creator. */
  viewerCount: number;
  mediaMode: CallMode;
}

export interface CreatorLiveStartResult {
  room: LiveRoomDetail;
  mediaMode: CallMode;
}

export interface MatchPreferences {
  mode: CallMode;
  languages: string[];
  interests: string[];
}

export interface CallWaitingLease {
  id: string;
  mode: CallMode;
  expiresAt: string;
  /** The waiting owner explicitly consented to direct audio joins for this lease. */
  directAudioJoin?: boolean;
}

export interface DirectAudioWaitingCapability {
  protocol: typeof DIRECT_AUDIO_WAITING_PROTOCOL;
  available: boolean;
}

export interface CallSession {
  id: string;
  mode: CallMode;
  status: CallStatus;
  /** Present when a match response may already be an incoming request. */
  direction?: "INCOMING" | "OUTGOING";
  /** True only for the authenticated receiver of a Waiting Room invitation. */
  waitingRoomOrigin?: boolean;
  participant: UserProfile | null;
  startedAt: string | null;
  endedAt: string | null;
  provider: "LOCAL_SIMULATION" | "LIVEKIT_LOCAL" | "AGORA" | "P2P";
}

export const DIRECT_AUDIO_WAITING_PROTOCOL = "UOKAY_DIRECT_AUDIO_WAITING_V1" as const;

export interface StartCallRequest extends MatchPreferences {
  /** Present only after the user explicitly chooses Join Audio Waiting Room. */
  directAudioWaitingProtocol?: typeof DIRECT_AUDIO_WAITING_PROTOCOL;
}

export interface CallHistoryItem extends CallSession {
  createdAt: string;
  direction: "INCOMING" | "OUTGOING";
  /** Actual connected time rounded down from connected/start and end timestamps. Null for calls that never connected. */
  connectedDurationSeconds: number | null;
  /** False when either participant has blocked the other; controls must be disabled. */
  interactionAllowed?: boolean;
}

export interface FavouriteUser extends UserProfile {}

export interface FavouritesResponse {
  items: FavouriteUser[];
  notifyWhenOnline: boolean;
}

export const CALL_FEEDBACK_TAGS = [
  "FRIENDLY",
  "FUN",
  "POLITE",
  "GOOD_TALK",
  "WOULD_CALL_AGAIN",
  "GREAT_CONVERSATION",
  "AUDIO_ISSUES",
  "VIDEO_ISSUES",
  "CALL_DROPPED",
  "UNEXPECTED_BEHAVIOR",
  "SAFETY_CONCERN",
] as const;

export type CallFeedbackTag = (typeof CALL_FEEDBACK_TAGS)[number];

export interface SubmitCallFeedbackRequest {
  rating: number;
  tags?: CallFeedbackTag[];
  privateComment?: string;
}

export interface CallFeedback {
  id: string;
  callId: string;
  rating: number;
  tags: CallFeedbackTag[];
  privateComment: string | null;
  createdAt: string;
}

export interface RefreshSession {
  refreshToken: string;
}

export interface BlockRequest {
  reason?: string;
}

export interface SafetyReport {
  subjectUserId: string;
  category: "HARASSMENT" | "INAPPROPRIATE_CONTENT" | "UNDERAGE" | "SPAM" | "OTHER";
  details?: string;
}

export type AdminSafetyReportStatus = "REVIEWING" | "RESOLVED" | "DISMISSED";
export type AdminUserAccessStatus = "ACTIVE" | "SUSPENDED";

export interface FriendRequestView {
  id: string;
  user: UserProfile;
  createdAt: string;
}

export type NotificationKind = "FRIEND_REQUEST" | "FRIEND_ACCEPTED" | "DIRECT_MESSAGE" | "FAVOURITE_AVAILABLE";

export interface NotificationView {
  id: string;
  kind: NotificationKind;
  title: string;
  body: string;
  createdAt: string;
  readAt: string | null;
}

export type FollowDirection = "following" | "followers";
export interface FollowSummary { following:number; followers:number }

export interface FriendsOverview {
  friends: UserProfile[];
  incoming: FriendRequestView[];
  outgoing: FriendRequestView[];
}

export interface ConversationSummary {
  id: string;
  participant: UserProfile;
  lastMessage: ChatMessage | null;
  unreadCount: number;
  updatedAt: string;
}

export interface ChatMessage {
  id: string;
  conversationId: string;
  senderId: string;
  body: string;
  createdAt: string;
}

export interface CreateFriendRequest {
  userId: string;
}

export interface CreateConversation {
  participantId: string;
}

export interface SendChatMessage {
  body: string;
}

export type RoomRole = "HOST" | "SPEAKER" | "LISTENER";
export const ROOM_CATEGORIES = [
  "CONNECT_ROOMS",
  "MAKING_FRIENDS",
  "CELEBRITY_LIVE",
  "RADIO",
  "WATCH_TOGETHER",
  "BUSINESS_TALK",
  "FLIRT_LOUNGE_18_PLUS",
] as const;
export type RoomCategory = typeof ROOM_CATEGORIES[number];

export interface RoomParticipant {
  user: UserProfile;
  role: RoomRole;
  joinedAt: string;
}

export interface LiveRoomSummary {
  id: string;
  interestIds?: string[];
  title: string;
  language: string;
  category: RoomCategory;
  status: "LIVE" | "ENDED";
  provider: "LOCAL_SIMULATION" | "LIVEKIT_LOCAL";
  host: UserProfile;
  speakers: RoomParticipant[];
  listenerCount: number;
  /** Present for a creator broadcast and counted from connected LiveKit participants. */
  viewerCount?: number;
  /** Present for a live creator broadcast and determined from the host's published tracks. */
  mediaMode?: CallMode;
  createdAt: string;
}

export interface LiveRoomDetail extends LiveRoomSummary {
  /** Total stage capacity including the host; absent on older servers. */
  speakerCapacity?: number;
  participants: RoomParticipant[];
}

export interface RoomMessage {
  id: string;
  roomId: string;
  sender: UserProfile;
  body: string;
  createdAt: string;
}

export interface RoomSpeakerRequest {
  id: string;
  roomId: string;
  requester: UserProfile;
  status: "PENDING" | "ACCEPTED" | "DECLINED" | "CANCELLED";
  createdAt: string;
  updatedAt: string;
}

export interface WalletLedgerItem {
  id: string;
  direction: "CREDIT" | "DEBIT";
  credits: number;
  reason: string;
  createdAt: string;
}

export interface QaCoinPackage {
  id: string;
  credits: number;
  currency: "USD";
  simulatedPriceCents: number;
}
export interface DemoWalletView {
  balance: number;
  unit: "DEMO_UCOINS";
  isSimulation: true;
  hasCashValue: false;
  purchasable: false;
  redeemable: false;
  grantAvailable: boolean;
  qaCoinPackages?: QaCoinPackage[];
  entries: WalletLedgerItem[];
}

export interface SpinRewardOption {
  id: string;
  credits: number;
  /** Exact integer probability in basis points; all enabled rewards total 10,000. */
  weightBasisPoints: number;
  displayName: string;
  color: string;
  sortOrder: number;
}

export type SpinClaimSource = "DAILY_FREE" | "REWARDED_AD";

export interface SpinClaimReceipt {
  id: string;
  credits: number;
  rewardId: string | null;
  configurationVersion: number;
  source: SpinClaimSource;
  status: "COMPLETED";
  claimedAt: string;
  replayed: boolean;
}

export interface SpinClaimHistoryItem {
  id: string;
  credits: number;
  rewardId: string | null;
  configurationVersion: number;
  source: SpinClaimSource;
  status: "COMPLETED";
  claimedAt: string;
}

export interface SpinRewardedAdStatus {
  available: boolean;
  dailyLimit: number;
  viewsRemaining: number;
  spinsAvailable: number;
  nextViewAt: string | null;
}
export interface SpinRewardedAdAttempt {
  id: string;
  customData: string;
  adUnit: string;
  expiresAt: string;
}
/** Spin balance is local, non-purchasable demo UCoins with no cash value. */
export interface QaSpinStatus {
  testOnly: true;
  availableTestSpins: number;
  sampleViewsRemaining: number;
  result?: { id: string; rewardId: string; credits: number; configurationVersion: number; awardIssued: false }
    | { id: string; segment: "A" | "B" | "C" | "D" };
}
export interface SpinStatus {
  eligible: boolean;
  unavailableReason?: "CONFIGURATION_UNAVAILABLE" | "BUDGET_NOT_CONFIGURED" | "DAILY_BUDGET_REACHED" | "COOLDOWN" | null;
  rewardedAd?: SpinRewardedAdStatus;
  nextSpinAt: string | null;
  /** Current free-spin cooldown configured by the active campaign, or null when unavailable. */
  cooldownHours: number | null;
  configurationVersion: number;
  rewards: SpinRewardOption[];
  claim: SpinClaimReceipt | null;
  balance: number;
  unit: "DEMO_UCOINS";
  isSimulation: true;
}

export interface AdminSpinRewardConfig {
  id: string;
  enabled: boolean;
  cooldownHours: number;
  configurationVersion: number;
  /** Integer basis points; all enabled rewards sum to 10,000 (100%). */
  rewards: SpinRewardOption[];
  updatedAt: string;
  unit: "DEMO_UCOINS";
  isSimulation: true;
  hasCashValue: false;
}

export interface AdminSpinClaimItem {
  id: string;
  user: { id: string; nickname: string; isDevelopmentSeed: boolean };
  credits: number;
  rewardId: string | null;
  configurationVersion: number;
  source: SpinClaimSource;
  status: "COMPLETED";
  claimedAt: string;
}

export interface VirtualGiftCatalogItem {
  code: string;
  label: string;
  emoji: string;
  credits: number;
}

export interface RoomGift {
  id: string;
  roomId: string;
  senderId: string;
  senderNickname: string;
  recipientId: string;
  recipientNickname: string;
  giftCode: string;
  giftLabel: string;
  credits: number;
  createdAt: string;
}

export interface CreateLiveRoom {
  title: string;
  interestIds?: string[];
  language: string;
  category?: RoomCategory;
  /** Explicit age-gate acknowledgement for FLIRT_LOUNGE_18_PLUS room creation. */
  adultFlirtConsent?: boolean;
}

export interface JoinLiveRoomRequest {
  /** Explicit age-gate acknowledgement for joining FLIRT_LOUNGE_18_PLUS. */
  adultFlirtConsent?: boolean;
}

export interface StartCreatorLiveRoom {
  title: string;
  language: string;
  mediaMode: CallMode;
}

export type RoomGameStatus = "IN_PROGRESS" | "COMPLETED" | "CANCELLED";

export interface RoomTriviaPlayer {
  userId: string;
  nickname: string;
  teamNumber: 1 | 2;
  score: number;
  answeredCurrentRound: boolean;
}

export interface RoomTriviaTeam {
  teamNumber: 1 | 2;
  score: number;
  winner: boolean;
}

export interface RoomTriviaGame {
  id: string;
  roomId: string;
  kind: "TRIVIA";
  status: RoomGameStatus;
  roundNumber: number;
  totalRounds: number;
  roundEndsAt: string;
  myAnswer: number | null;
  reveal: boolean;
  correctOptionIndex: number | null;
  question: { id: string; prompt: string; options: string[] } | null;
  players: RoomTriviaPlayer[];
  teams: RoomTriviaTeam[];
  createdAt: string;
  completedAt: string | null;
}

export interface RoomTriviaHistoryItem {
  id: string;
  status: RoomGameStatus;
  roundNumber: number;
  totalRounds: number;
  playerCount: number;
  teams: RoomTriviaTeam[];
  createdAt: string;
  completedAt: string | null;
}

export type MatrimonyIntent = "MARRIAGE" | "SERIOUS_RELATIONSHIP";
export type MatrimonyInterestStatus = "PENDING" | "ACCEPTED" | "DECLINED" | "WITHDRAWN";

export interface MatrimonyProfileView {
  id: string;
  userId: string;
  enabled: boolean;
  consentAt: string | null;
  introduction: string;
  intent: MatrimonyIntent;
  city: string | null;
  education: string | null;
  profession: string | null;
  preferredCities: string[];
  preferredLanguages: string[];
  preferredGenders: UserGender[];
  minAge: number;
  maxAge: number;
  createdAt: string;
  updatedAt: string;
}

export interface SaveMatrimonyProfile {
  enabled: boolean;
  consentToMatrimony: boolean;
  introduction: string;
  intent: MatrimonyIntent;
  city?: string | null;
  education?: string | null;
  profession?: string | null;
  preferredCities: string[];
  preferredLanguages: string[];
  preferredGenders: UserGender[];
  minAge: number;
  maxAge: number;
}

export interface MatrimonyCandidate {
  id: string;
  nickname: string;
  age: number;
  avatarUrl: string | null;
  defaultAvatar: DefaultAvatarSummary | null;
  gender: UserGender | null;
  languages: string[];
  city: string | null;
  countryCode: string;
  presence: UserPresence;
  audioCallsEnabled: boolean;
  videoCallsEnabled: boolean;
  intent: MatrimonyIntent;
  introduction: string;
  education: string | null;
  profession: string | null;
  sharedLanguages: string[];
  sharedCityPreference: boolean;
  isShortlisted: boolean;
}

export interface MatrimonyInterestView {
  id: string;
  status: MatrimonyInterestStatus;
  message: string | null;
  createdAt: string;
  matched: boolean;
  user: Pick<MatrimonyCandidate, "id" | "nickname" | "age" | "avatarUrl" | "defaultAvatar" | "gender" | "languages" | "city" | "countryCode" | "presence" | "audioCallsEnabled" | "videoCallsEnabled">;
}

export interface MatrimonyInterestInbox {
  received: MatrimonyInterestView[];
  sent: MatrimonyInterestView[];
}

/** Local administrative review tracking; REVIEWED never means identity verified. */
export type MatrimonyVerificationReviewStatus = "PENDING" | "REVIEWED" | "DECLINED";
export interface MatrimonyVerificationView {
  status: MatrimonyVerificationReviewStatus;
  requestedAt: string;
  reviewedAt: string | null;
  reviewerNote: string | null;
}
export interface MatrimonyVerificationReviewItem extends MatrimonyVerificationView {
  id: string;
  userId: string;
  nickname: string;
  city: string | null;
  countryCode: string;
}

export const API_BASE_PATH = "/api/v1" as const;

/** Phase-one availability only. No public asset identity, price, or URL is exposed. */
export interface CelebrityPhotoReadiness {status:"UNAVAILABLE";freeSlots:2;photos:[];canUnlock:false;}
export interface CelebrityPhotoConsentReadiness {available:false;noticeVersion:string;purpose:string;}

export const API_ROUTES = {
  requestOtp: `${API_BASE_PATH}/auth/otp/request`,
  sessionSwitchCapabilities: `${API_BASE_PATH}/auth/session/switch/capabilities`,
  verifyOtp: `${API_BASE_PATH}/auth/otp/verify`,
  confirmSessionSwitch: `${API_BASE_PATH}/auth/session/switch`,
  refresh: `${API_BASE_PATH}/auth/refresh`,
  logout: `${API_BASE_PATH}/auth/logout`,
  me: `${API_BASE_PATH}/me`,
  profileLocationRefresh: `${API_BASE_PATH}/profile/me/location/refresh`,
  profileLocationDetected: `${API_BASE_PATH}/profile/me/location/detected`,
  meExport: `${API_BASE_PATH}/me/export`,
  meAccount: `${API_BASE_PATH}/me/account`,
  creatorApplication: `${API_BASE_PATH}/creators/application`,
  creatorDiscovery: `${API_BASE_PATH}/creators/discover`,
  creatorPhotoReadiness: (id:string)=>`${API_BASE_PATH}/creators/${encodeURIComponent(id)}/photos`,
  creatorPhotoConsentReadiness: `${API_BASE_PATH}/me/creator-photos`,
  creatorLiveStart: `${API_BASE_PATH}/creators/live`,
  creatorLiveEnd: (id: string) => `${API_BASE_PATH}/creators/live/${encodeURIComponent(id)}/end`,
  creatorFollow: (id: string) => `${API_BASE_PATH}/creators/${encodeURIComponent(id)}/follow`,
  matrimonyProfile: `${API_BASE_PATH}/matrimony/profile`,
  matrimonyVerification: `${API_BASE_PATH}/matrimony/verification`,
  matrimonyDiscover: `${API_BASE_PATH}/matrimony/discover`,
  matrimonyInterests: `${API_BASE_PATH}/matrimony/interests`,
  matrimonyInterestRespond: (id: string) => `${API_BASE_PATH}/matrimony/interests/${encodeURIComponent(id)}/respond`,
  matrimonyIntroductionCall: (id: string) => `${API_BASE_PATH}/matrimony/interests/${encodeURIComponent(id)}/introduction-call`,
  matrimonyShortlist: `${API_BASE_PATH}/matrimony/shortlist`,
  matrimonyShortlistMember: (id: string) => `${API_BASE_PATH}/matrimony/shortlist/${encodeURIComponent(id)}`,
  discovery: `${API_BASE_PATH}/discovery/recommended`,
  matches: `${API_BASE_PATH}/matches`,
  matchesPricing: `${API_BASE_PATH}/matches/pricing`,
  match: (id: string) => `${API_BASE_PATH}/matches/${encodeURIComponent(id)}`,
  calls: `${API_BASE_PATH}/calls`,
  currentCall: `${API_BASE_PATH}/calls/current`,
  waitingCall: `${API_BASE_PATH}/calls/waiting-room`,
  directAudioWaitingCapability: `${API_BASE_PATH}/calls/waiting-room/direct-audio-capability`,
  waitingCallLease: (id: string) => `${API_BASE_PATH}/calls/waiting-room/${encodeURIComponent(id)}`,
  callMediaStatus: (id: string) => `${API_BASE_PATH}/calls/${encodeURIComponent(id)}/media-status`,
  call: (id: string) => `${API_BASE_PATH}/calls/${encodeURIComponent(id)}`,
  acceptCall: (id: string) => `${API_BASE_PATH}/calls/${encodeURIComponent(id)}/accept`,
  endCall: (id: string) => `${API_BASE_PATH}/calls/${encodeURIComponent(id)}/end`,
  cancelCall: (id: string) => `${API_BASE_PATH}/calls/${encodeURIComponent(id)}/cancel`,
  reports: `${API_BASE_PATH}/safety/reports`,
  blocks: `${API_BASE_PATH}/safety/blocks`,
  block: (userId: string) => `${API_BASE_PATH}/safety/blocks/${encodeURIComponent(userId)}`,
  friends: `${API_BASE_PATH}/friends`,
  friendRequests: `${API_BASE_PATH}/friends/requests`,
  notifications: `${API_BASE_PATH}/notifications`,
  notificationRead: (id: string) => `${API_BASE_PATH}/notifications/${encodeURIComponent(id)}/read`,
  notificationsReadAll: `${API_BASE_PATH}/notifications/read-all`,
  acceptFriendRequest: (id: string) => `${API_BASE_PATH}/friends/requests/${encodeURIComponent(id)}/accept`,
  removeFriendRequest: (id: string) => `${API_BASE_PATH}/friends/requests/${encodeURIComponent(id)}`,
  conversations: `${API_BASE_PATH}/conversations`,
  conversation: (id: string) => `${API_BASE_PATH}/conversations/${encodeURIComponent(id)}`,
  conversationMessages: (id: string) => `${API_BASE_PATH}/conversations/${encodeURIComponent(id)}/messages`,
  rooms: `${API_BASE_PATH}/rooms`,
  room: (id: string) => `${API_BASE_PATH}/rooms/${encodeURIComponent(id)}`,
  roomMessages: (id: string) => `${API_BASE_PATH}/rooms/${encodeURIComponent(id)}/messages`,
  roomGiftCatalog: (id: string) => `${API_BASE_PATH}/rooms/${encodeURIComponent(id)}/gifts/catalog`,
  roomGifts: (id: string) => `${API_BASE_PATH}/rooms/${encodeURIComponent(id)}/gifts`,
  roomSpeakerRequests: (id: string) => `${API_BASE_PATH}/rooms/${encodeURIComponent(id)}/speaker-requests`,
  myRoomSpeakerRequest: (id: string) => `${API_BASE_PATH}/rooms/${encodeURIComponent(id)}/speaker-requests/mine`,
  roomSpeakerRequest: (id: string, requestId: string) => `${API_BASE_PATH}/rooms/${encodeURIComponent(id)}/speaker-requests/${encodeURIComponent(requestId)}`,
  acceptRoomSpeakerRequest: (id: string, requestId: string) => `${API_BASE_PATH}/rooms/${encodeURIComponent(id)}/speaker-requests/${encodeURIComponent(requestId)}/accept`,
  declineRoomSpeakerRequest: (id: string, requestId: string) => `${API_BASE_PATH}/rooms/${encodeURIComponent(id)}/speaker-requests/${encodeURIComponent(requestId)}/decline`,
  joinRoom: (id: string) => `${API_BASE_PATH}/rooms/${encodeURIComponent(id)}/join`,
  leaveRoom: (id: string) => `${API_BASE_PATH}/rooms/${encodeURIComponent(id)}/leave`,
  promoteRoomSpeaker: (id: string, userId: string) => `${API_BASE_PATH}/rooms/${encodeURIComponent(id)}/speakers/${encodeURIComponent(userId)}`,
  endRoom: (id: string) => `${API_BASE_PATH}/rooms/${encodeURIComponent(id)}/end`,
  roomGame: (id: string) => `${API_BASE_PATH}/rooms/${encodeURIComponent(id)}/games/current`,
  roomGameHistory: (id: string) => `${API_BASE_PATH}/rooms/${encodeURIComponent(id)}/games`,
  startRoomGame: (id: string) => `${API_BASE_PATH}/rooms/${encodeURIComponent(id)}/games/trivia/start`,
  answerRoomGame: (id: string) => `${API_BASE_PATH}/rooms/${encodeURIComponent(id)}/games/trivia/answer`,
  nextRoomGameRound: (id: string) => `${API_BASE_PATH}/rooms/${encodeURIComponent(id)}/games/trivia/next`,
  adminLogin: `${API_BASE_PATH}/admin/auth/login`,
  adminOverview: `${API_BASE_PATH}/admin/overview`,
  adminUsers: `${API_BASE_PATH}/admin/users`,
  adminUserAccess: (id: string) => `${API_BASE_PATH}/admin/users/${encodeURIComponent(id)}/access`,
  adminCreators: `${API_BASE_PATH}/admin/creators`,
  adminCreatorReview: (id: string) => `${API_BASE_PATH}/admin/creators/${encodeURIComponent(id)}/review`,
  adminAuditLogs: `${API_BASE_PATH}/admin/audit-logs`,
  adminReports: `${API_BASE_PATH}/admin/reports`,
  adminReportReview: (id: string) => `${API_BASE_PATH}/admin/reports/${encodeURIComponent(id)}/review`,
  adminCalls: `${API_BASE_PATH}/admin/calls`,
  adminRooms: `${API_BASE_PATH}/admin/rooms`,
  adminFinance: `${API_BASE_PATH}/admin/finance`,
  adminSpinConfig: `${API_BASE_PATH}/admin/spin/config`,
  adminSpinClaims: `${API_BASE_PATH}/admin/spin/claims`,
  wallet: `${API_BASE_PATH}/wallet`,
  walletQaPurchase: `${API_BASE_PATH}/wallet/qa-purchase`,
  walletDemoGrant: `${API_BASE_PATH}/wallet/demo-grant`,
  spin: `${API_BASE_PATH}/spin`,
  spinClaim: `${API_BASE_PATH}/spin/claim`,
  spinQa: `${API_BASE_PATH}/spin/qa`,
  spinQaAd: `${API_BASE_PATH}/spin/qa/ad-complete`,
  spinQaClaim: `${API_BASE_PATH}/spin/qa/claim`,
  spinQaVideo: `${API_BASE_PATH}/spin/qa/video`,
  spinQaVideoDownload: `${API_BASE_PATH}/spin/qa/video/download`,
  spinQaVideoMetadata: `${API_BASE_PATH}/spin/qa/video/metadata`,
  spinQaVideoStart: `${API_BASE_PATH}/spin/qa/video/start`,
  spinQaVideoComplete: `${API_BASE_PATH}/spin/qa/video/complete`,
  spinQaVideoCancel: `${API_BASE_PATH}/spin/qa/video/cancel`,
  spinAdStart: `${API_BASE_PATH}/spin/ad/start`,
  spinAdCancel: `${API_BASE_PATH}/spin/ad/cancel`,
  spinHistory: `${API_BASE_PATH}/spin/history`,
} as const;

export const QA_SPIN_VIDEO_SHA256 = "1C2E317DCC7C6D4E54495377A8724773DBD74081A4E64DCCCF5DF4A8CD621323";
export const QA_SPIN_VIDEO_BYTES = 10_824_888;
export const QA_SPIN_VIDEO_CONTENT_TYPE = "video/mp4";

export type QaSpinVideoMetadata = {
  sha256: typeof QA_SPIN_VIDEO_SHA256;
  bytes: typeof QA_SPIN_VIDEO_BYTES;
  contentType: typeof QA_SPIN_VIDEO_CONTENT_TYPE;
};
export type QaSpinVideoAttempt = { id: string; expiresAt: string };
export type { FeedCard, FeedPage, FeedQaSubmission } from "./feed.js";

export type SpinSponsoredPlacement = "ABOVE_VIDEO" | "BELOW_VIDEO";
export type SpinSponsoredBanner = {
  placement: SpinSponsoredPlacement;
  campaignId: string;
  advertiser: string;
  headline: string;
  description: string;
  expiresAt: string;
};
export const SPIN_SPONSORED_ROUTE = "/api/v1/spin/qa/sponsored-banners";

const cleanText = (value: unknown, max: number) => typeof value === "string" && value.trim() === value && value.length > 0 && value.length <= max && !/[\u0000-\u001f\u007f]/.test(value);
export function parseSpinSponsoredBanner(value: unknown, now: number): SpinSponsoredBanner | null {
  if (!value || typeof value !== "object") return null;
  const x = value as Record<string, unknown>;
  if ((x.placement !== "ABOVE_VIDEO" && x.placement !== "BELOW_VIDEO") ||
      typeof x.campaignId !== "string" || !/^[a-zA-Z0-9_-]{1,64}$/.test(x.campaignId) ||
      !cleanText(x.advertiser, 64) || !cleanText(x.headline, 90) || !cleanText(x.description, 160) ||
      typeof x.expiresAt !== "string" || !Number.isFinite(Date.parse(x.expiresAt)) || Date.parse(x.expiresAt) <= now) return null;
  return { placement: x.placement, campaignId: x.campaignId, advertiser: x.advertiser as string, headline: x.headline as string, description: x.description as string, expiresAt: x.expiresAt };
}
export function uniqueSpinSponsoredBanners(value: unknown, now: number): SpinSponsoredBanner[] {
  if (!Array.isArray(value) || value.length > 2) return [];
  const rows = value.map(x => parseSpinSponsoredBanner(x, now));
  if (rows.some(x => !x)) return [];
  const banners = rows as SpinSponsoredBanner[];
  return new Set(banners.map(x => x.placement)).size === banners.length ? banners : [];
}

/** Server-owned in-call gift availability. Receipt unit is explicitly noncash until policy approval. */
export interface CallGiftAvailability {
  available:boolean;
  items:VirtualGiftCatalogItem[];
  senderUnit:"DEMO_UCOINS";
  receiptUnit:"DEMO_UCOINS";
  redeemable:false;
  payoutAvailable:false;
}
export interface CallGiftReceipt {
  id:string; callId:string; senderId:string; recipientId:string; giftCode:string;
  senderPoints:number; recipientPoints:number; unit:"DEMO_UCOINS"; redeemable:false; createdAt:string;
}

export type { CommunityMoment, CommunityMomentKind, CommunityMomentStatus, CommunityOwnMoment, CommunityFeedPage, CommunityMomentSubmission, CommunityMomentLike } from "./community-feed.js";

/** Separate opt-in private reveal, never an existing public profile. */
export interface NearbyPaidPreviewCard {
  cardId: string;
  matchScope: "CITY" | "STATE";
  imageState: "LOCKED_PLACEHOLDER";
  canUnlock: false;
}
export interface NearbyPaidPreviewResponse {
  status: "UNAVAILABLE" | "LOCATION_REQUIRED" | "NO_MATCHES" | "READY";
  cards: NearbyPaidPreviewCard[];
  canUnlock: false;
}
