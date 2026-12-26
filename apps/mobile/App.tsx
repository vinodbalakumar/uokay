import { refreshLocalInstallation } from "./src/installation-identity-platform";
import { getRandomCallModeChoices } from "./src/random-call-modes";
import { readDirectAudioWaitingReadiness } from "./src/direct-audio-waiting-protocol";
import { callerAllowsCallMode, callerCallModeDisabledHint } from "./src/caller-call-mode";
import { RandomCallTypeSheet } from "./src/RandomCallTypeSheet";
import { UCoinHeaderBadge, UCoinIcon } from "./src/UCoinHeaderBadge";
import { getHomeCoinHeaderLayout, getUCoinHeaderMetrics } from "./src/ucoin-header-layout";
import { HomeSpinBanner } from "./src/HomeSpinBanner";
import { HomeFavouritesRail } from "./src/HomeFavouritesRail";
import { GroupLiveRoom } from "./src/GroupLiveRoom";
import { RadioRoomDetail } from "./src/RadioRoomDetail";
import { Ionicons } from "@expo/vector-icons";
import { type AuthSession, type AuthenticatedUserProfile, type BlockedAccountView, type CallHistoryItem, type CallMode, type CallSession, type ChatMessage, type ConversationSummary, type CreatorApplicationView, type CreatorDiscoveryProfile, type CreatorLiveStartResult, type FriendsOverview, type LiveRoomDetail, type LiveRoomSummary, type NotificationView, type ProfileUpdate, type RandomConnectPricing, type RoomCategory, type SafetyReport, type SpinClaimHistoryItem, type SpinClaimReceipt, type SpinClaimSource, type SpinStatus, type UserProfile } from "@uokay/contracts";
import { StatusBar } from "expo-status-bar";
import * as SplashScreen from "expo-splash-screen";
import * as SecureStore from "expo-secure-store";
import * as ImagePicker from "expo-image-picker";
import * as Notifications from "expo-notifications";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AccessibilityInfo, ActivityIndicator, Alert, Animated, AppState, BackHandler, FlatList, Image, KeyboardAvoidingView, Linking, Modal, Platform, ScrollView, StyleSheet, ToastAndroid, Vibration, View, useWindowDimensions } from "react-native";
import { getRecordingPermissionsAsync, requestRecordingPermissionsAsync, setAudioModeAsync, useAudioPlayer } from "expo-audio";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { getDeviceRegionCode } from "./src/CountryCodePicker";
import { LegalDocumentSheet, type LegalDocument } from "./src/LegalDocumentSheet";
import { clearPendingSpinClaim, executeRecoverableSpinClaim, readPendingSpinClaimKey, SpinClaimRejectedError, SpinClaimStorageError } from "./src/spin-claim-recovery";
import { spinErrorMessage } from "./src/spin-error";
import { LanguageProvider, LocalizedPressable as Pressable, LocalizedText as Text, LocalizedTextInput as TextInput } from "./src/localization";
import { translateMessage } from "./src/localization-catalog";
import { createDiscoveryRequestGate, discoveryFilterKey, validDiscoverySelection, type RecommendedFilters } from "./src/discovery-filters";
import { asOfflineProfiles } from "./src/discovery-fallback";
import { ConversationGames } from "./src/ConversationGames";
import { RoomTriviaGame } from "./src/RoomTriviaGame";
import { RoomChat } from "./src/RoomChat";
import { RoomSpeakerRequests } from "./src/RoomSpeakerRequests";
import { RoomGifts, WalletPanel } from "./src/WalletAndGifts";
import { FollowListScreen } from "./src/FollowListScreen";
import { CreatorApplicationPanel } from "./src/CreatorApplication";
import { AccountPrivacy } from "./src/AccountPrivacy";
import { NotificationsInbox } from "./src/NotificationsInbox";
import { BlockedAccounts } from "./src/BlockedAccounts";
import { AboutUOkay } from "./src/AboutUOkay";
import { SplashScreenView } from "./src/SplashScreenView";
import { WelcomeScreen } from "./src/WelcomeScreen";
import { LoginScreen } from "./src/LoginScreen";
import { OnboardingFlow } from "./src/OnboardingFlow";
import { ProfileAvatar } from "./src/ProfileAvatar";
import { ConnectRoomDetail } from "./src/ConnectRoomDetail";
import { ConnectRoomDirectory } from "./src/ConnectRoomDirectory";
import { PresenceSettingsSheet } from "./src/PresenceSettingsSheet";
import { formatPresenceSchedule, presenceColor, presenceLabel } from "./src/presence";
import { CelebrityConnectScreen } from "./src/CelebrityConnectScreen";
import { CreatorSpotlightScreen } from "./src/CreatorSpotlightScreen";
import { FlirtRoomsScreen } from "./src/FlirtRoomsScreen";
import { RoomFeatureArtwork } from "./src/RoomFeatureArtwork";
import { ConnectScreen } from "./src/ConnectScreen";
import { waitingCallOrigin, type ConfirmedWaiting } from "./src/waiting-call-defaults";
import { ConnectCallPreferencesSheet } from "./src/ConnectCallPreferencesSheet";
import { NearbyFriendsScreen } from "./src/NearbyFriendsScreen";
import type { NearbyDiscoveryResponse } from "./src/nearby-discovery";
import { getNearbyDiscovery } from "./src/services/api";
import { MomentsScreen, canShowMoments, momentsQaEnabled } from "./src/MomentsScreen";
import { CommunityFeedScreen, canShowCommunityFeed } from "./src/CommunityFeedScreen";
import { favouritesStore, useFavouritesStore } from "./src/favourites-store";
import { withCanonicalPeerPresence, peerPresenceAt, PEER_PRESENCE_MAX_AGE_MS } from "./src/favourites-store-core";
import { formatCallDuration } from "./src/call-feedback";
import { ActiveCallBubble } from "./src/ActiveCallBubble";
import { RadioRoomCreateForm } from "./src/RadioRoomCreateForm";
import { validRadioRoomTitle } from "./src/radio-room-create";
import { CallGiftTray } from "./src/CallGiftTray";
import { CallFeedbackScreen } from "./src/CallFeedbackScreen";
import { canApplyCallRecovery } from "./src/call-recovery-guard";
import { LiveMediaRoom } from "./src/LiveMediaRoom.native";
import { uconnectCardPresenceCopy } from "./src/uconnect-card-presence";
import { SpinHistoryScreen } from "./src/SpinHistoryScreen";
import { SpinRulesScreen } from "./src/SpinRulesScreen";
import { SpinWinScreen, type SpinStage } from "./src/SpinWinScreen";
import { SessionsScreen } from "./src/SessionsScreen";
import { IncomingCallPushControl, NativePushRegistration } from "./src/NativePushRegistration";
import { canOpenIncomingCall } from "./src/incoming-call-push-policy";
import { ProfilePhotoManager } from "./src/ProfilePhotoManager";
import { AvatarSelectionScreen } from "./src/AvatarSelectionScreen";
import { ReleaseNotesScreen } from "./src/ReleaseNotesScreen";
import { ProfileSettingsScreens, type ProfileSettingsView } from "./src/ProfileSettingsScreens";
import { PROFILE_CHILD_ROUTES, routeForProfileAction, accountChildBack, SUPPORT_PORTAL_URLS, type ProfileAction } from "./src/profile-navigation";
import { androidBackAction, confirmRootBack, type RootBackArm } from "./src/android-back-navigation";
import { PublicPersonProfile } from "./src/PublicPersonProfile";
import { HOME_FAVOURITES_MAX_AGE_MS } from "./src/home-favourites-model";
import { profileMetadataLineCount, profileMetadataSlotHeight, cardLocationPresentation } from "./src/connect-profile-state";
import { CardPresenceLabel } from "./src/CardPresenceLabel";
import { UOkayLogo } from "./src/UOkayLogo";
import { P2pMediaCall } from "./src/P2pMediaCall";
import { LiveMediaCall, type CallFooterMediaControls } from "./src/LiveMediaCall";
import { BACKGROUND_ACTIVE_CALL_CONTROLLER_INTEGRATED, confirmedActiveOverlaySnapshot } from "./src/background-waiting-overlay";
import { prepareActiveCallOverlay, stopWaitingOverlay } from "./src/waiting-overlay-bridge.native";
import { callHangupAction, stopMediaBeforeCallSignal, withCallSignalDeadline } from "./src/call-hangup";
import { DEFAULT_LANGUAGE_PREFERENCES, UI_LANGUAGE_OPTIONS, CONVERSATION_LANGUAGE_OPTIONS, getSettingsCopy, mergeConversationLanguage, type LanguagePreferences, type UiLanguage } from "./src/language-preferences";
import { loadLanguagePreferences, saveLanguagePreferences } from "./src/language-preference-storage";
import { acceptCall, ApiRequestError, blockUser, cancelCall, claimSpinReward, clearSession, confirmSessionSwitch, consumeSessionReplacedNotice, createConversation, createLiveRoom, disconnectPresence, endCall, endLiveRoom, getBlockedAccounts, getCall, getCurrentCall, getConversationMessages, getConversations, getCreatorApplication, getCreatorDiscovery, getDemoWallet, getDirectAudioWaitingCapability, getFollowSummary, getFriends, getCurrentHostedRoom, getLiveRoom, getLiveRooms, getNotifications, getOnboardingStatus, getRandomConnectPricing, getRecommended, getSpinHistory, getSpinStatus, joinLiveRoom, joinLiveRoomWithConsent, leaveLiveRoom, markAllNotificationsRead as markAllNotificationsReadApi, markNotificationRead, promoteLiveRoomSpeaker, revokeLiveRoomSpeaker, refreshPresence, revalidateSession, requestOtp, restoreSession, sendConversationMessage, startDirectCall, startMatch, submitReport, subscribeSessionInvalidated, unblockUser, updateProfile, verifyOtp } from "./src/services/api";
import { colors, radius, roomCategorySurfaces, sizes } from "./src/theme";
import { needsProfileOnboarding } from "./src/onboarding";
import { scheduleSplashCompletion } from "./src/splash-layout";
import { isSupportedPhoneVerificationRegion, parseMobileNumber } from "./src/phone-input";
import { sessionSwitchPrompt } from "./src/session-switch-copy";
import { shouldRequestContextualPermission } from "./src/contextual-permission";
import { refreshForegroundApproximateLocation } from "./src/device-location";

void SplashScreen.preventAutoHideAsync().catch(() => undefined);

type Screen = "welcome" | "about" | "auth" | "verify" | "onboarding" | "home" | "discover" | "creator-connect" | "spotlight" | "friends" | "rooms" | "flirt-rooms" | "room-category" | "room" | "games" | "history" | "spin" | "spin-history" | "spin-rules" | "profile" | "edit-profile" | "photo" | "gender-settings" | "discovery-settings" | "language-settings" | "location-settings" | "interest-settings" | "call-settings" | "avatar-selection" | "wallet" | "host" | "privacy" | "person" | "call" | "chat" | "report" | "settings" | "notifications" | "blocked" | "release-notes" | "help" | "following" | "followers";
type Tab = Extract<Screen, "home" | "discover" | "friends" | "rooms" | "history">;
type PendingAuth = { countryCode: string; phoneNumber: string };
const API_BOOTSTRAP_TIMEOUT_MS = 3_500;
const ONBOARDING_STATUS_TIMEOUT_MS = 1_200;
const CONNECT_PAGE_SIZE = 25;
const CONNECT_MAX_RESULTS = 500;
const tabs: { key: Tab; label: string; icon: keyof typeof Ionicons.glyphMap }[] = [
  { key: "home", label: "Home", icon: "home-outline" },
  { key: "discover", label: "Connect", icon: "compass-outline" },
  { key: "friends", label: "UOkay", icon: "heart-outline" },
  { key: "rooms", label: "Live", icon: "radio-outline" },
  { key: "history", label: "Recents", icon: "time-outline" },
];
const presencePriority: Record<UserProfile["presence"], number> = { AVAILABLE: 0, BUSY: 1, DO_NOT_DISTURB: 2, AWAY: 3, OFFLINE: 4, UNKNOWN: 5 };

function errorText(error: unknown) {
  return error instanceof ApiRequestError ? error.message : "Something went wrong. Please try again.";
}

function authRequestErrorText(error: unknown) {
  if (error instanceof ApiRequestError) {
    if (error.code === "OTP_RATE_LIMITED") return "Please wait a little before requesting another code.";
    if (error.code === "OTP_DELIVERY_UNAVAILABLE") return "Sign-in codes are unavailable right now. Please try again later.";
    if (error.code === "SESSION_SWITCH_UPDATE_REQUIRED") return error.message;
    if (error.code === "PHONE_INVALID") return "Enter a valid mobile number for the selected country.";
    if (error.code === "NETWORK_UNAVAILABLE" || error.code === "API_NOT_CONFIGURED") return "We couldn’t connect. Check your connection and try again.";
    if (error.statusCode >= 500) return "We couldn’t send a code just now. Please try again.";
  }
  return "We couldn’t send a code. Check your details and try again.";
}

async function readOnboardingStatus(session: AuthSession) {
  let timeout: ReturnType<typeof setTimeout> | undefined;
  const timedOut = new Promise<null>((resolve) => { timeout = setTimeout(() => resolve(null), ONBOARDING_STATUS_TIMEOUT_MS); });
  try { return await Promise.race([getOnboardingStatus(session).catch(() => null), timedOut]); }
  finally { if (timeout) clearTimeout(timeout); }
}

function mergeMessages(existing: ChatMessage[], incoming: ChatMessage[]) {
  const unique = new Map<string, ChatMessage>();
  for (const message of [...existing, ...incoming]) unique.set(message.id, message);
  return [...unique.values()].sort((left, right) => left.createdAt.localeCompare(right.createdAt));
}

function Brand() {
  return <View style={s.brand}><UOkayLogo width={62} height={44} /></View>;
}

function Button({ label, onPress, variant = "primary", icon, loading, disabled }: { label: string; onPress: () => void; variant?: "primary" | "dark" | "outline" | "danger"; icon?: keyof typeof Ionicons.glyphMap; loading?: boolean; disabled?: boolean }) {
  return <Pressable accessibilityRole="button" accessibilityState={{ disabled: Boolean(disabled || loading), busy: Boolean(loading) }} disabled={disabled || loading} onPress={onPress} style={({ pressed }) => [s.button, s[`button_${variant}`], pressed && variant === "primary" && !disabled && !loading && s.buttonPrimaryPressed, pressed && !disabled && !loading && s.pressed, disabled && !loading && variant === "primary" && s.buttonPrimaryDisabled, (disabled || loading) && variant !== "primary" && s.disabled]}>
    {loading ? <ActivityIndicator color={variant === "primary" ? colors.white : colors.primaryButton} /> : icon ? <Ionicons name={icon} size={18} color={variant === "primary" ? colors.white : variant === "dark" ? colors.white : variant === "danger" ? colors.error : colors.primaryButton} /> : null}
    <Text style={[s.buttonText, s[`buttonText_${variant}`]]}>{label}</Text>
  </Pressable>;
}

function Field({ label, value, onChangeText, placeholder, keyboardType, multiline, autoCapitalize = "none" }: { label: string; value: string; onChangeText: (value: string) => void; placeholder: string; keyboardType?: "default" | "phone-pad" | "numeric"; multiline?: boolean; autoCapitalize?: "none" | "sentences" | "words" }) {
  return <View style={s.field}><Text style={s.fieldLabel}>{label}</Text><TextInput accessibilityLabel={label} autoCapitalize={autoCapitalize} autoCorrect={false} keyboardType={keyboardType} multiline={multiline} onChangeText={onChangeText} placeholder={placeholder} placeholderTextColor={colors.textMuted} style={[s.input, multiline && s.multiline]} value={value} /></View>;
}

function Notice({ text, error = false }: { text: string; error?: boolean }) {
  return <View style={[s.notice, error && s.noticeError]}><Ionicons name={error ? "alert-circle-outline" : "information-circle-outline"} size={18} color={error ? colors.error : colors.primaryButton} /><Text accessibilityRole={error ? "alert" : undefined} style={s.noticeText}>{text}</Text></View>;
}

function Avatar({ profile, size = 68, onlineDotSize }: { profile?: UserProfile | null; size?: number; onlineDotSize?: number }) {
  return <ProfileAvatar imageUri={profile?.avatarUrl} fallbackImageUri={profile?.defaultAvatar?.assetKey} displayName={profile?.nickname} gender={profile?.gender} size={size} online={profile?.presence === "AVAILABLE"} onlineDotSize={onlineDotSize} />;
}

function availableCallModes(profile: UserProfile): CallMode[] {
  if (profile.presence !== "AVAILABLE") return [];
  return [
    ...(profile.audioCallsEnabled ? ["AUDIO" as const] : []),
    ...(profile.videoCallsEnabled ? ["VIDEO" as const] : []),
  ];
}

function profilePresenceCopy(profile: UserProfile) {
  if (profile.presence === "AVAILABLE") return availableCallModes(profile).length ? "Available now" : "Online";
  if (profile.presence === "BUSY") return "Busy";
  if (profile.presence === "DO_NOT_DISTURB") return "Do not disturb";
  if (profile.presence === "AWAY") return "Away";
  if (profile.presence === "OFFLINE") {
    const elapsed = profile.offlineSinceAt ? formatOfflineDuration(profile.offlineSinceAt) : null;
    return elapsed ? `Offline · ${elapsed}` : "Offline";
  }
  return "Status unavailable";
}

function formatOfflineDuration(value: string): string | null {
  const timestamp = new Date(value).getTime();
  if (!Number.isFinite(timestamp)) return null;
  const minutes = Math.max(0, Math.floor((Date.now() - timestamp) / 60_000));
  if (minutes < 1) return "<1m";
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ${minutes % 60}m`;
  const days = Math.floor(hours / 24);
  return `${days}d ${hours % 24}h`;
}

const HomeProfileCard = React.memo(function HomeProfileCard({ profile, callerModes, width, busy, onOpen, onCall, index, scrollX, snapInterval }: {
  profile: UserProfile;
  callerModes: readonly CallMode[];
  width: number;
  busy: boolean;
  onOpen: () => void;
  onCall: (mode: CallMode) => void;
  index: number;
  scrollX: Animated.Value;
  snapInterval: number;
}) {
  const { fontScale } = useWindowDimensions();
  const metadataLines = profileMetadataLineCount(fontScale);
  const metadataHeight = profileMetadataSlotHeight(17, metadataLines, fontScale);
  const modes = availableCallModes(profile);
  const inputRange = [(index - 1) * snapInterval, index * snapInterval, (index + 1) * snapInterval];
  const opacity = scrollX.interpolate({ inputRange, outputRange: [0.84, 1, 0.84], extrapolate: "clamp" });
  const borderColor = scrollX.interpolate({ inputRange, outputRange: [colors.border, colors.primary, colors.border], extrapolate: "clamp" });
  const shadowOpacity = scrollX.interpolate({ inputRange, outputRange: [0.04, 0.18, 0.04], extrapolate: "clamp" });
  const presence = profile.presence === "AVAILABLE" && !profile.online ? "OFFLINE" : profile.presence;
  const statusText = uconnectCardPresenceCopy(presence);
  const location = cardLocationPresentation(profile.showLocation, profile.locationName);
  return <Animated.View style={[homeCardStyles.card, { width, opacity, borderColor, shadowOpacity }]}>
      <Pressable accessibilityRole="button" accessibilityLabel={`View ${profile.nickname}'s profile`} onPress={onOpen} style={homeCardStyles.portrait}>
        <ProfileAvatar imageUri={profile.avatarUrl} fallbackImageUri={profile.defaultAvatar?.assetKey} displayName={profile.nickname} gender={profile.gender} variant="portrait" width={width} height={100} borderRadius={17} style={homeCardStyles.portraitImage} />
      </Pressable>
      <View style={homeCardStyles.details}>
        <View style={homeCardStyles.nameStatusRow}>
          <Pressable accessibilityRole="button" accessibilityLabel={`View ${profile.nickname}'s profile`} onPress={onOpen} style={homeCardStyles.namePress}><Text numberOfLines={1} style={homeCardStyles.name}>{profile.nickname}{profile.age !== null && profile.age !== undefined ? `, ${profile.age}` : ""}</Text></Pressable>
          <View style={homeCardStyles.presenceSlot}><CardPresenceLabel presence={presence} label={statusText} /></View>
        </View>
        <View style={[homeCardStyles.metadataSlot, { minHeight: metadataHeight }]}>{location ? <View accessible accessibilityLabel={location.accessibilityLabel} style={homeCardStyles.metaRow}><Ionicons name="location" size={15} color={colors.primaryButton} /><Text numberOfLines={metadataLines} adjustsFontSizeToFit minimumFontScale={0.85} style={homeCardStyles.languages}>{location.approximate?<Text>Approx. </Text>:null}<Text translateContent={false}>{location.text}</Text></Text></View> : <Text numberOfLines={metadataLines} style={homeCardStyles.languages}>Location not available</Text>}</View>
        <View style={[homeCardStyles.metadataSlot, { minHeight: metadataHeight }]}>{profile.languages.length ? <View style={homeCardStyles.metaRow}><Ionicons name="globe-outline" size={15} color={colors.secondary} /><Text translateContent={false} numberOfLines={metadataLines} style={homeCardStyles.languages}>{profile.languages.join(" · ")}</Text></View> : null}</View>
        {modes.length ? <View style={homeCardStyles.actions}>{modes.map(mode => {
          const audio = mode === "AUDIO";
          const ownModeEnabled = callerModes.includes(mode);
          return <Pressable key={mode} accessibilityRole="button" accessibilityLabel={`${audio ? "Join Audio" : "Join Video"} with ${profile.nickname}${ownModeEnabled ? "" : ", unavailable in your Call Settings"}`} accessibilityHint={ownModeEnabled ? undefined : callerCallModeDisabledHint(mode)} accessibilityState={{ disabled: busy || !ownModeEnabled, busy }} disabled={busy || !ownModeEnabled} onPress={() => onCall(mode)} style={({ pressed }) => [homeCardStyles.callButton, audio ? homeCardStyles.audioButton : homeCardStyles.videoButton, modes.length === 1 && homeCardStyles.singleAction, (busy || !ownModeEnabled) && homeCardStyles.disabled, !ownModeEnabled && { backgroundColor: colors.offlineSurface, borderColor: colors.border }, pressed && !busy && ownModeEnabled && homeCardStyles.callButtonPressed]}>
            {busy ? <ActivityIndicator size="small" color={audio ? colors.primaryButton : colors.secondaryPressed} /> : <Ionicons name={audio ? "call" : "videocam"} size={16} color={ownModeEnabled ? audio ? colors.primaryButton : colors.secondaryPressed : colors.textMuted} />}
            <Text numberOfLines={1} style={[homeCardStyles.callLabel, !ownModeEnabled && { color: colors.textMuted }]}>{audio ? "Audio" : "Video"}</Text>
          </Pressable>;
        })}</View> : <View style={homeCardStyles.actions}><Pressable accessibilityRole="button" accessibilityLabel={`View ${profile.nickname}'s profile`} onPress={onOpen} style={homeCardStyles.viewProfile}><Text style={homeCardStyles.viewProfileText}>View Profile</Text></Pressable></View>}
      </View>
  </Animated.View>;
});

function relativeCallDate(date: Date, now = new Date()): string {
  const callDay = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  if (callDay === today) return "Today";
  if (callDay === today - 24 * 60 * 60 * 1000) return "Yesterday";
  return date.toLocaleDateString(undefined, { month: "long", day: "numeric" });
}

function spinCountdown(nextSpinAt: string | null, now: number): string {
  if (!nextSpinAt) return "Check back soon";
  const remaining = Math.max(0, new Date(nextSpinAt).getTime() - now);
  const totalSeconds = Math.floor(remaining / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return days ? `${days}d ${hours}h ${minutes}m` : `${hours}h ${minutes}m ${seconds}s`;
}

function ProfilePhotoButton({ uri, fallbackImageUri, displayName, gender, onPress }: { uri: string | null; fallbackImageUri?: string | null; displayName?: string | null; gender?: UserProfile["gender"]; onPress: () => void }) {
  return <Pressable accessibilityRole="button" onPress={onPress} style={s.profilePhotoPicker}>
    <View style={s.profilePhotoPreview}><ProfileAvatar imageUri={uri} fallbackImageUri={fallbackImageUri} displayName={displayName} gender={gender} size={52} /></View>
    <View style={{ flex: 1 }}><Text style={s.profilePhotoTitle}>{uri ? "Change profile photo" : "Add profile photo"}</Text><Text style={s.small}>Square photo · cropped to fit</Text></View>
    <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
  </Pressable>;
}

function Card({ children, style }: { children: React.ReactNode; style?: object }) { return <View style={[s.card, style]}>{children}</View>; }

function ProfileNavigationRow({ icon, label, summary, onPress, disabled = false, testID }: { icon: keyof typeof Ionicons.glyphMap; label: string; summary?: string; onPress?: () => void; disabled?: boolean; testID?: string }) {
  return <Pressable testID={testID} accessibilityRole={disabled ? "text" : "button"} accessibilityState={{ disabled }} accessibilityLabel={summary ? `${label}, ${summary}` : label} disabled={disabled} onPress={onPress} style={({ pressed }) => [s.settingRow, disabled && { opacity: 0.62 }, pressed && !disabled && s.pressed]}>
    <Ionicons name={icon} size={20} color={disabled ? colors.textMuted : colors.primaryButton} />
    <View style={{ flex: 1, minWidth: 0, gap: 2 }}><Text numberOfLines={1} style={{ color: colors.textPrimary, fontWeight: "700" }}>{label}</Text>{summary ? <Text numberOfLines={1} ellipsizeMode="tail" style={s.small}>{summary}</Text> : null}</View>
    {disabled ? <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}><Text style={s.small}>Coming Soon</Text><Ionicons name="lock-closed-outline" size={15} color={colors.textMuted} /></View> : <Ionicons name="chevron-forward" size={17} color={colors.textMuted} />}
  </Pressable>;
}

function ProfileSummaryCard({ icon, label, summary, disclosure, onPress }: { icon: keyof typeof Ionicons.glyphMap; label: string; summary: string; disclosure?: string; onPress: () => void }) {
  return <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [profileStyles.summaryCard, pressed && s.pressed]}>
    <View style={profileStyles.summaryIcon}><Ionicons name={icon} size={21} color={colors.primaryButton} /></View>
    <View style={{ flex: 1, minWidth: 0, gap: 3 }}><Text style={profileStyles.summaryTitle}>{label}</Text><Text numberOfLines={1} style={profileStyles.summaryText}>{summary}</Text>{disclosure ? <Text numberOfLines={1} style={profileStyles.summaryDisclosure}>{disclosure}</Text> : null}</View>
    <Ionicons name="chevron-forward" size={17} color={colors.textMuted} />
  </Pressable>;
}

function shortSummary(values: string[], maxItems = 2) {
  if (!values.length) return "Not set";
  const shown = values.slice(0, maxItems).join(", ");
  const remaining = values.length - maxItems;
  return remaining > 0 ? `${shown} +${remaining}` : shown;
}

export default function App() {
  const [accountView, setAccountView] = useState(0);
  const onAccountCleared = useCallback(() => setAccountView(value => value + 1), []);
  return <AppRuntime key={accountView} onAccountCleared={onAccountCleared} />;
}

function AppRuntime({ onAccountCleared }: { onAccountCleared: () => void }) {
  const ringtonePlayer = useAudioPlayer(require("./assets/incoming-call.wav"));
  const [appIsForeground, setAppIsForeground] = useState(AppState.currentState !== "background" && AppState.currentState !== "inactive");
  const appIsForegroundRef = useRef(AppState.currentState !== "background" && AppState.currentState !== "inactive");
  const { width, fontScale } = useWindowDimensions();
  const wide = width >= 840;
  useEffect(() => {
    const refresh = () => { void refreshLocalInstallation().catch(() => undefined); };
    refresh();
    const subscription = AppState.addEventListener("change", (state) => { if (state === "active") refresh(); });
    return () => subscription.remove();
  }, []);
  const maxWidth = wide ? 760 : 600;
  const [screen, setScreen] = useState<Screen>("welcome");
  const rootBackArmRef = useRef<RootBackArm | null>(null);
  const [sessionsInitialTab, setSessionsInitialTab] = useState<"recents" | "favourites">("recents");
  const [profileReturnScreen, setProfileReturnScreen] = useState<Screen>("home");
  const [walletReturnScreen, setWalletReturnScreen] = useState<Screen>("home");
  const [settingsReturnScreen, setSettingsReturnScreen] = useState<Screen>("home");
  const [photoReturnScreen, setPhotoReturnScreen] = useState<Screen>("profile");
  const [hostApplication, setHostApplication] = useState<CreatorApplicationView | null>(null);
  const [hostLoading, setHostLoading] = useState(false);
  const [hostStatusUnavailable, setHostStatusUnavailable] = useState(false);
  const editProfileBackRef = useRef<() => void>(() => setScreen("profile"));
  const celebrityInlineBackRef=useRef<(()=>boolean)|null>(null);
  const registerCelebrityInlineBack=useCallback((handler:()=>boolean)=>{celebrityInlineBackRef.current=handler;return()=>{if(celebrityInlineBackRef.current===handler)celebrityInlineBackRef.current=null;}},[]);
  const radioInlineBackRef = useRef<(() => boolean) | null>(null);
  const registerRadioInlineBack = useCallback((handler: () => boolean) => { radioInlineBackRef.current = handler; return () => { if (radioInlineBackRef.current === handler) radioInlineBackRef.current = null; }; }, []);
  const connectInlineBackRef = useRef<(() => boolean) | null>(null);
  const registerConnectInlineBack = useCallback((handler: () => boolean) => {
    connectInlineBackRef.current = handler;
    return () => { if (connectInlineBackRef.current === handler) connectInlineBackRef.current = null; };
  }, []);
  const profileSwipeStartRef = useRef<{ x: number; y: number } | null>(null);
  const goBackFromAbout = useCallback(() => setScreen(sessionRef.current ? "home" : "welcome"), []);
  const [startupReady, setStartupReady] = useState(false);
  const [splashVisibleAt, setSplashVisibleAt] = useState<number | null>(null);
  const [minimumSplashElapsed, setMinimumSplashElapsed] = useState(false);
  const [startupError, setStartupError] = useState<string | null>(null);
  const [retryingStartup, setRetryingStartup] = useState(false);
  const splashShownRef = useRef(false);
  const navigationLoggedRef = useRef(false);
  const [session, setSession] = useState<AuthSession | null>(null);
  const favouritesState = useFavouritesStore(session);
  const openFavouritesFromPush = useCallback(() => {
    setSessionsInitialTab("favourites");
    setScreen("history");
    setMessage("");
  }, []);
  const [favouriteUpdatingId, setFavouriteUpdatingId] = useState<string | null>(null);
  const sessionRef = useRef(session);
  sessionRef.current = session;
  const locationAttemptRef = useRef<{ accountId: string; attemptedAt: number } | null>(null);
  const [pending, setPending] = useState<PendingAuth | null>(null);
  const [qaCredentialMode, setQaCredentialMode] = useState(false);
  const [phone, setPhone] = useState("");
  const [regionCode, setRegionCode] = useState(() => getDeviceRegionCode());
  const [legalDocument, setLegalDocument] = useState<LegalDocument | null>(null);
  const [otp, setOtp] = useState("");
  const [ageOK, setAgeOK] = useState(false);
  const [termsOK, setTermsOK] = useState(false);
  const [privacyOK, setPrivacyOK] = useState(false);
  const [busy, setBusy] = useState(false);
  const [matchingMode, setMatchingMode] = useState<CallMode | null>(null);
  const [presenceSheetOpen, setPresenceSheetOpen] = useState(false);
  const [presenceSaving, setPresenceSaving] = useState(false);
  const [presenceError, setPresenceError] = useState("");
  const [randomSheetOpen, setRandomSheetOpen] = useState(false);
  const [directAudioWaitingAvailable, setDirectAudioWaitingAvailable] = useState(false);
  const directAudioMatchCheckRef = useRef(false);
  const waitingConfirmationRef = useRef<ConfirmedWaiting|null>(null);
  const waitingOriginCallRef = useRef<{userId:string;callId:string}|null>(null);
  const rememberWaitingOrigin = useCallback((current: CallSession | null, userId:string) => {
    if (current && waitingCallOrigin(current,userId,waitingConfirmationRef.current,Date.now())) waitingOriginCallRef.current={userId,callId:current.id};
  },[]);
  const [waitingSheetOwner, setWaitingSheetOwner] = useState<string | null>(null);
  useEffect(() => { setWaitingSheetOwner(null); waitingConfirmationRef.current=null; waitingOriginCallRef.current=null; }, [session?.user.id]);
  const [randomPricing, setRandomPricing] = useState<RandomConnectPricing | null>(null);
  const [randomPricingError, setRandomPricingError] = useState(false);
  const [message, setMessage] = useState("");
  const [sessionCallError, setSessionCallError] = useState<{ userId: string; text: string } | null>(null);
  const [error, setError] = useState(false);
  const [profiles, setProfiles] = useState<UserProfile[]>([]);
  const [offlineProfiles, setOfflineProfiles] = useState<UserProfile[]>([]);
  const [profilesLoading, setProfilesLoading] = useState(false);
  const [profilesLoadingMore, setProfilesLoadingMore] = useState(false);
  const [profilesHasMore, setProfilesHasMore] = useState(false);
  const discoveryRequestGate = useRef(createDiscoveryRequestGate()).current;
  const discoveryAccountRef = useRef(session?.user.id);
  discoveryAccountRef.current = session?.user.id;
  const [profilesError, setProfilesError] = useState("");
  const [homeCreators, setHomeCreators] = useState<CreatorDiscoveryProfile[]>([]);
  const homeCarouselRef = useRef<FlatList<UserProfile>>(null);
  const homeScrollX = useRef(new Animated.Value(0)).current;
  const [homeActiveIndex, setHomeActiveIndex] = useState(0);
  const knownProfilesRef = useRef<UserProfile[]>([]);
  const discoveryOffsetRef = useRef(0);
  const [demoBalance, setDemoBalance] = useState<number | null>(null);
  const [balanceLoading, setBalanceLoading] = useState(false);
  const [balanceError, setBalanceError] = useState("");
  const [spinStatus, setSpinStatus] = useState<SpinStatus | null>(null);
  const [spinReceipt, setSpinReceipt] = useState<SpinClaimReceipt | null>(null);
  const [spinStage, setSpinStage] = useState<SpinStage>("intro");
  const [spinHistory, setSpinHistory] = useState<SpinClaimHistoryItem[]>([]);
  const [spinHistoryLoading, setSpinHistoryLoading] = useState(false);
  const [spinHistoryLoadingMore, setSpinHistoryLoadingMore] = useState(false);
  const [spinHistoryHasMore, setSpinHistoryHasMore] = useState(false);
  const [spinHistoryError, setSpinHistoryError] = useState("");
  const spinHistoryPageRef = useRef(1);
  const spinHistoryLoadingMoreRef = useRef(false);
  const [spinLoading, setSpinLoading] = useState(false);
  const [spinSubmitting, setSpinSubmitting] = useState(false);
  const [spinError, setSpinError] = useState("");
  const [spinNow, setSpinNow] = useState(Date.now());
  const spinClaimKeyRef = useRef<string | null>(null);
  const spinRecoveryInProgressRef = useRef(false);
  const spinClaimInProgressRef = useRef(false);
  const spinClaimGenerationRef = useRef(0);
  const clearSpinAnimation = useCallback(() => {
    setSpinStage("result");
  }, []);
  const [appliedDiscoveryFilters, setAppliedDiscoveryFilters] = useState<RecommendedFilters>({});
  const [person, setPerson] = useState<UserProfile | null>(null);
  const [personReturnScreen, setPersonReturnScreen] = useState<Screen>("discover");
  const [personFromFavourite, setPersonFromFavourite] = useState(false);
  const openPerson = useCallback((profile: UserProfile, origin: Screen, fromFavourite = false) => {
    setPerson(profile);
    setPersonReturnScreen(origin);
    setPersonFromFavourite(fromFavourite);
    setMessage("");
    setScreen("person");
  }, []);
  const [fullName, setFullName] = useState("");
  const [name, setName] = useState("");
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [bio, setBio] = useState("");
  const [languagePreferences, setLanguagePreferences] = useState<LanguagePreferences>(DEFAULT_LANGUAGE_PREFERENCES);
  const [call, setCall] = useState<CallSession | null>(null);
  const [endingCallId, setEndingCallId] = useState<string | null>(null);
  const [activeMediaControls, setActiveMediaControls] = useState<{callId: string; controls: CallFooterMediaControls} | null>(null);
  const registerActiveMediaControls = useCallback((callId: string, controls: CallFooterMediaControls) => {
    const entry = { callId, controls };
    setActiveMediaControls(entry);
    return () => setActiveMediaControls(current => current === entry ? null : current);
  }, []);
  const [localMediaStoppedCallId, setLocalMediaStoppedCallId] = useState<string | null>(null);
  // No outside floating UI or permission request until device/controller proof.
  // A future explicit opt-in action must store consent for this account; never
  // turn a preference on simply because the call stage was minimized.
  const outsideActiveOptIn = false;
  useEffect(() => {
    if (!BACKGROUND_ACTIVE_CALL_CONTROLLER_INTEGRATED || !outsideActiveOptIn) return;
    const snapshot = confirmedActiveOverlaySnapshot({
      accountId: session?.user.id ?? "", call,
      controller: activeMediaControls ? {callId: activeMediaControls.callId,
        mediaConnected: activeMediaControls.controls.mediaConnected,
        microphoneEnabled: activeMediaControls.controls.microphoneEnabled} : null,
      stoppedCallId: localMediaStoppedCallId, nowMs: Date.now(),
    });
    if (!snapshot || endingCallId) { void stopWaitingOverlay(); return; }
    let current = true;
    void prepareActiveCallOverlay({optedIn: outsideActiveOptIn, accountId: snapshot.accountId, call: snapshot,
      isCurrent: () => current && sessionRef.current?.user.id === snapshot.accountId && callRef.current?.id === snapshot.id});
    return () => { current = false; void stopWaitingOverlay(); };
  }, [session?.user.id, call, activeMediaControls, localMediaStoppedCallId, endingCallId, outsideActiveOptIn]);
  const [callDirection, setCallDirection] = useState<CallHistoryItem["direction"]>("OUTGOING");
  const [callRecoveryLoading, setCallRecoveryLoading] = useState(false);
  const [callRecoveryError, setCallRecoveryError] = useState("");
  const callStartingRef = useRef(false);
  const callPermissionCheckRef = useRef(false);
  const matchCancelledRef = useRef(false);
  const matchAttemptRef = useRef(0);
  const cancelledMatchCallIdsRef = useRef(new Set<string>());
  const userEndedCallIdRef = useRef<string | null>(null);
  const terminalCallKeysRef = useRef(new Set<string>());
  const callRecoveryRequestRef = useRef(0);
  const callKey = (userId: string, callId: string) => userId + ":" + callId;
  const callRef = useRef<CallSession | null>(null);
  const callMediaStopRef = useRef<(() => Promise<void>) | null>(null);
  const callEndAttemptRef = useRef(0);
  const registerCallMediaStop = useCallback((stop: () => Promise<void>) => {
    callMediaStopRef.current = stop;
    return () => { if (callMediaStopRef.current === stop) callMediaStopRef.current = null; };
  }, []);
  const [friendsOverview, setFriendsOverview] = useState<FriendsOverview | null>(null);
  const [followSnapshot,setFollowSnapshot]=useState<{userId:string;following:number;followers:number}|null>(null);
  const [followLoading,setFollowLoading]=useState(false);
  useEffect(()=>{
    if(!session||screen!=="profile"||!appIsForeground)return;
    let active=true;const target=session;
    setFollowSnapshot(null);setFollowLoading(true);
    void getFollowSummary(target).then(result=>{
      if(!active||sessionRef.current?.user.id!==target.user.id)return;
      if(Number.isSafeInteger(result?.following)&&result.following>=0&&Number.isSafeInteger(result?.followers)&&result.followers>=0)setFollowSnapshot({userId:target.user.id,following:result.following,followers:result.followers});
    }).catch(()=>undefined).finally(()=>{if(active)setFollowLoading(false);});
    return()=>{active=false;};
  },[session?.user.id,screen,appIsForeground]);
  const followCounts=followSnapshot?.userId===session?.user.id?followSnapshot:null;
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [socialLoading, setSocialLoading] = useState(false);
  const [socialError, setSocialError] = useState("");
  const [nearbyDiscovery, setNearbyDiscovery] = useState<NearbyDiscoveryResponse | null>(null);
  const [nearbyDiscoveryLoading, setNearbyDiscoveryLoading] = useState(false);
  const [nearbyDiscoveryError, setNearbyDiscoveryError] = useState("");
  const nearbyDiscoveryRequestRef = useRef(0);
  const [nearbyFilters, setNearbyFilters] = useState<RecommendedFilters>({});
  const [uokaySection, setUokaySection] = useState<"nearby" | "moments">("nearby");
  const [momentsAvailable, setMomentsAvailable] = useState(false);
  const [communityFeedAvailable, setCommunityFeedAvailable] = useState(false);
  const [momentBlockedCreatorIds, setMomentBlockedCreatorIds] = useState<Set<string>>(() => new Set());
  useEffect(() => {
    nearbyDiscoveryRequestRef.current += 1;
    setNearbyDiscovery(null); setNearbyDiscoveryError(""); setNearbyDiscoveryLoading(false);
    setNearbyFilters({}); setUokaySection("nearby"); setMomentsAvailable(false); setCommunityFeedAvailable(false); setMomentBlockedCreatorIds(new Set());
  }, [session?.user.id]);
  const [notifications, setNotifications] = useState<NotificationView[]>([]);
  const [notificationsLoading, setNotificationsLoading] = useState(false);
  const [notificationsUpdating, setNotificationsUpdating] = useState(false);
  const [notificationsError, setNotificationsError] = useState("");
  const [blockedAccounts, setBlockedAccounts] = useState<BlockedAccountView[]>([]);
  const [blockedAccountsLoading, setBlockedAccountsLoading] = useState(false);
  const [blockedAccountsError, setBlockedAccountsError] = useState("");
  const [blockedAccountsUpdatingId, setBlockedAccountsUpdatingId] = useState<string | null>(null);
  const [activeConversation, setActiveConversation] = useState<ConversationSummary | null>(null);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [chatPage, setChatPage] = useState(1);
  const [chatHasMore, setChatHasMore] = useState(false);
  const [chatLoading, setChatLoading] = useState(false);
  const [chatSending, setChatSending] = useState(false);
  const [chatDraft, setChatDraft] = useState("");
  const [chatError, setChatError] = useState("");
  const [liveRooms, setLiveRooms] = useState<LiveRoomSummary[]>([]);
  const roomReturnRef=useRef<Screen>("rooms");
  const roomOpenRequestRef=useRef(0);
  const [connectRoomLanguage,setConnectRoomLanguage]=useState("all");
  const [selectedRoomCategory, setSelectedRoomCategory] = useState<RoomCategory>("CONNECT_ROOMS");
  const [selectedRoomLanguageFilter, setSelectedRoomLanguageFilter] = useState("all");
  const [appliedRoomLanguageFilter, setAppliedRoomLanguageFilter] = useState("all");
  const [activeRoom, setActiveRoom] = useState<LiveRoomDetail | null>(null);
  const [activeRoomMediaMode, setActiveRoomMediaMode] = useState<CallMode>("AUDIO");
  const [roomsLoading, setRoomsLoading] = useState(false);
  const [roomsError, setRoomsError] = useState("");
  const [roomActionBusy, setRoomActionBusy] = useState(false);
  const creatingRoomRef = useRef(false);
  const [roomCreateOpen, setRoomCreateOpen] = useState(false);
  const [roomTitle, setRoomTitle] = useState("");
  const [roomLanguage, setRoomLanguage] = useState("English");
  const [radioRefresh,setRadioRefresh]=useState(0);
  const [ownedRoomSnapshot,setOwnedRoomSnapshot]=useState<{userId:string;room:import("./src/services/api").CurrentHostedRoom|null}|null>(null);
  const ownedRadioRoom=ownedRoomSnapshot?.userId===session?.user.id?ownedRoomSnapshot?.room??null:null;
  const [reportCategory, setReportCategory] = useState<SafetyReport["category"]>("HARASSMENT");
  const [reportDetails, setReportDetails] = useState("");
  const [reportReturn, setReportReturn] = useState<Screen>("discover");
  const centered = useMemo(() => ({ width: "100%" as const, maxWidth, alignSelf: "center" as const }), [maxWidth]);

  const reconcileCurrentCall = useCallback(async (targetSession: AuthSession, enterCall = false) => {
    const request = ++callRecoveryRequestRef.current;
    const before = callRef.current;
    setCallRecoveryLoading(true);
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8_000);
    try {
      const current = await getCurrentCall(targetSession, controller.signal);
      if (!canApplyCallRecovery({
        request, latestRequest: callRecoveryRequestRef.current,
        requestedUserId: targetSession.user.id, activeUserId: sessionRef.current?.user.id,
        sameSnapshot: callRef.current === before, currentCallId: current?.id,
        locallyEndingId: userEndedCallIdRef.current, terminalKeys: terminalCallKeysRef.current,
        previousEnded: before?.status === "ENDED",
      })) return null;
      rememberWaitingOrigin(current,targetSession.user.id);
      callRef.current = current;
      setCall(current);
      setCallRecoveryError("");
      if (current) {
        setCallDirection(current.direction ?? "OUTGOING");
        if (enterCall) setScreen("call");
      }
      return current;
    } catch (e) {
      if (request === callRecoveryRequestRef.current) setCallRecoveryError(errorText(e));
      return null;
    } finally { clearTimeout(timeout); if (request === callRecoveryRequestRef.current) setCallRecoveryLoading(false); }
  }, []);

  const openIncomingCallFromPush = useCallback((callId: string, userId: string) => {
    const active = sessionRef.current;
    if (!active || active.user.id !== userId) return;
    // The push is only a wake-up hint. Never auto-answer or trust stale data.
    void reconcileCurrentCall(active).then(current => {
      if (canOpenIncomingCall(callId, userId, sessionRef.current?.user.id, current)) setScreen("call");
    });
  }, [reconcileCurrentCall]);

  useEffect(() => {
    void setAudioModeAsync({ playsInSilentMode: true }).catch(() => undefined);
  }, []);
  useEffect(() => {
    const subscription = AppState.addEventListener("change", state => {
      const foreground = state === "active";
      if (appIsForegroundRef.current === foreground) return;
      appIsForegroundRef.current = foreground;
      setAppIsForeground(foreground);
      if (!session) return;
      if (foreground) {
        void revalidateSession().catch(() => undefined);
        void reconcileCurrentCall(session);
      } else {
        const hasActiveCall = callRef.current && ["QUEUED", "RINGING", "ACTIVE"].includes(callRef.current.status);
        if (!hasActiveCall) void disconnectPresence(session).catch(() => undefined);
      }
    });
    return () => subscription.remove();
  }, [session, reconcileCurrentCall]);
  const applyApproximateLocationResult = useCallback((target: AuthSession, profile: AuthenticatedUserProfile) => {
    setSession(current => {
      if (!current || current.user.id !== target.user.id || !current.user.autoLocationEnabled) return current;
      const previous = current.user;
      // Do not apply a late result over a newer edit, privacy toggle or account switch.
      if (previous.manualLocationName !== target.user.manualLocationName || previous.showLocation !== target.user.showLocation) return current;
      if (previous.locationUpdatedAt && (!profile.locationUpdatedAt || Date.parse(previous.locationUpdatedAt) > Date.parse(profile.locationUpdatedAt))) return current;
      if (profile.locationDetectedAt === previous.locationDetectedAt && profile.locationName === previous.locationName) return current;
      return { ...current, user: {
        ...previous,
        locationName: profile.locationName,
        locationCity: profile.locationCity,
        locationState: profile.locationState,
        locationCountry: profile.locationCountry,
        locationCountryCode: profile.locationCountryCode,
        locationSource: profile.locationSource,
        locationIsApproximate: profile.locationIsApproximate,
        locationDetectedAt: profile.locationDetectedAt,
        locationUpdatedAt: profile.locationUpdatedAt,
      } };
    });
  }, []);

  useEffect(() => {
    const run = () => {
      const target = sessionRef.current;
      if (!target) { locationAttemptRef.current = null; return; }
      if (!target.user.autoLocationEnabled || !target.user.onboardingCompleted) {
        locationAttemptRef.current = null;
        return;
      }
      if (AppState.currentState !== "active") return;
      const last = locationAttemptRef.current;
      if (last?.accountId === target.user.id && Date.now() - last.attemptedAt < 5 * 60 * 1000) return;
      locationAttemptRef.current = { accountId: target.user.id, attemptedAt: Date.now() };
      void refreshForegroundApproximateLocation(target, target.user).then(profile => {
        applyApproximateLocationResult(target, profile);
      }).catch(() => undefined);
    };
    run();
    const subscription = AppState.addEventListener("change", state => { if (state === "active") run(); });
    return () => subscription.remove();
  }, [session?.user.id, session?.user.autoLocationEnabled, session?.user.onboardingCompleted, applyApproximateLocationResult]);
  const isIncomingRinging = appIsForeground && callDirection === "INCOMING" && call?.status === "RINGING";
  useEffect(() => {
    let wasBackgrounded = AppState.currentState !== "active";
    const subscription = AppState.addEventListener("change", state => {
      if (state === "active" && wasBackgrounded) {
        wasBackgrounded = false;
        void consumeSessionReplacedNotice().then(notice => { if (notice) Alert.alert("Signed out", notice); });
      } else if (state !== "active") {
        wasBackgrounded = true;
      }
    });
    return () => subscription.remove();
  }, []);

  useEffect(() => {
    let mounted = true;
    if (isIncomingRinging) {
      try {
        ringtonePlayer.loop = true;
        ringtonePlayer.volume = 0.65;
        void ringtonePlayer.seekTo(0).then(() => { if (mounted) ringtonePlayer.play(); }).catch(() => undefined);
        Vibration.vibrate([0, 900, 500, 900], true);
      } catch { /* Audio can be unavailable on this device or build. */ }
    } else {
      try { ringtonePlayer.pause(); void ringtonePlayer.seekTo(0).catch(() => undefined); } catch { /* The native player may already be unavailable. */ }
      Vibration.cancel();
    }
    return () => {
      mounted = false;
      try { ringtonePlayer.pause(); void ringtonePlayer.seekTo(0).catch(() => undefined); } catch { /* Cleanup should not interrupt app shutdown. */ }
      Vibration.cancel();
    };
  }, [isIncomingRinging, ringtonePlayer]);
  const stopIncomingRing = () => {
    try { ringtonePlayer.pause(); void ringtonePlayer.seekTo(0).catch(() => undefined); } catch { /* Native audio can already be torn down. */ }
    Vibration.cancel();
  };

  const closeProfileChild = useCallback(() => setScreen("profile"), []);
  const openWallet = useCallback(() => { setWalletReturnScreen(screen); setScreen("wallet"); }, [screen]);
  const openSettings = useCallback(() => { setSettingsReturnScreen(screen); setScreen("settings"); }, [screen]);
  const openProfile = useCallback(() => {
    setProfileReturnScreen(screen === "profile" ? "home" : screen);
    setScreen("profile");
  }, [screen]);
  const goBackFromProfile = useCallback(() => setScreen(profileReturnScreen), [profileReturnScreen]);
  const openProfileRoute = useCallback((action: ProfileAction) => {
    if (action === "demoWallet") setWalletReturnScreen("profile");
    const destination = routeForProfileAction(action) as Screen;
    setScreen((current) => current === destination ? current : destination);
  }, []);

  useEffect(() => {
    if (!session) { setHomeCreators([]); return; }
    let active = true;
    void getCreatorDiscovery(session, 8).then(items => {
      if (active) setHomeCreators(items.slice(0, 3));
    }).catch(() => {
      if (active) setHomeCreators([]);
    });
    return () => { active = false; };
  }, [session]);

  const notify = useCallback((text: string, isError = false) => { setMessage(text); setError(isError); }, []);
  useEffect(() => {
    favouritesStore.setActiveUser(session?.user.id ?? null);
    if (session) void favouritesStore.load(session);
  }, [session?.user.id]);
  useEffect(() => {
    if (!session || !appIsForeground) return;
    favouritesStore.expirePresence();
    const nextExpiry = Math.min(...[...favouritesState.peerPresence.values()].map(value => value.startedAt + PEER_PRESENCE_MAX_AGE_MS + 1).filter(expires => expires > Date.now()));
    if (!Number.isFinite(nextExpiry)) return;
    const timer = setTimeout(() => favouritesStore.expirePresence(), Math.max(0, nextExpiry - Date.now()));
    return () => clearTimeout(timer);
  }, [session?.user.id, appIsForeground, favouritesState.peerPresence]);
  useEffect(() => {
    if (!session || !appIsForeground || (screen !== "home" && screen !== "discover" && !(screen === "person" && personFromFavourite))) return;
    void favouritesStore.load(session);
    const timer = setInterval(() => void favouritesStore.load(session), 30_000);
    return () => clearInterval(timer);
  }, [session?.user.id, appIsForeground, screen, personFromFavourite]);
  const toggleConnectFavourite = async (profile: UserProfile) => {
    if (!session || favouriteUpdatingId) return;
    const wasFavourite = favouritesState.favouriteIds.has(profile.id);
    setFavouriteUpdatingId(profile.id);
    try {
      if (wasFavourite) {
        const result = await favouritesStore.remove(session, profile.id);
        notify(result.alreadyRemoved ? `${profile.nickname} was already removed from favourites.` : `${profile.nickname} was removed from favourites.`);
      } else {
        const result = await favouritesStore.add(session, profile.id);
        notify(result.alreadyAdded ? `${profile.nickname} is already in your favourites.` : `${profile.nickname} was added to favourites.`);
      }
    } catch {
      await favouritesStore.load(session);
      notify("Favourites could not be updated. Your saved list has been refreshed; please try again.", true);
    } finally {
      setFavouriteUpdatingId(null);
    }
  };

  const dismissTerminalCall = useCallback((expectedUserId?: string, expectedCallId?: string) => {
    const current = callRef.current;
    if (expectedUserId && sessionRef.current?.user.id !== expectedUserId) return;
    if (expectedCallId && current && current.id !== expectedCallId) return;
    if (current && !["ENDED", "CANCELLED", "DECLINED", "MISSED", "FAILED"].includes(current.status)) return;
    if (current && sessionRef.current) terminalCallKeysRef.current.add(callKey(sessionRef.current.user.id, current.id));
    else if (expectedUserId && expectedCallId) terminalCallKeysRef.current.add(callKey(expectedUserId, expectedCallId));
    callRecoveryRequestRef.current += 1;
    setCallRecoveryLoading(false);
    callRef.current = null;
    setCall(null);
    setScreen("history");
  }, []);

  useEffect(() => {
    if (Platform.OS !== "android") return;
    rootBackArmRef.current = null;
    const lifecycle = AppState.addEventListener("change", state => { if (state !== "active") rootBackArmRef.current = null; });
    const profileChildScreens: readonly string[] = PROFILE_CHILD_ROUTES;
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
      const action = androidBackAction(screen, callRef.current?.status, Boolean(matchingMode) || callStartingRef.current || callPermissionCheckRef.current, roomCreateOpen);
      if (action === "confirm-exit") {
        if (callRecoveryLoading) { rootBackArmRef.current = null; return true; }
        const result = confirmRootBack(screen, rootBackArmRef.current, performance.now());
        rootBackArmRef.current = result.next;
        if (result.exit) return false;
        ToastAndroid.show(translateMessage("Press Back again to exit UOkay", languagePreferences.uiLanguage), ToastAndroid.SHORT);
        return true;
      }
      rootBackArmRef.current = null;
      if (action === "stay") return true;
      if (action === "terminal-call") { if (!callRecoveryLoading || callRef.current) dismissTerminalCall(); return true; }
      if (action === "report-return") { setScreen(reportReturn); return true; }
      if (action === "person-return") { setScreen(personReturnScreen); return true; }
      if (action === "close-room-create") { setRoomCreateOpen(false); return true; }
      if (action !== "existing") {
        if (screen === "room" && action === "rooms" && radioInlineBackRef.current?.()) return true;
        if (screen === "discover" && action === "home" && connectInlineBackRef.current?.()) { connectInlineBackRef.current = null; return true; }
        if (action === "auth") setOtp("");
        if (action === "rooms") { setRoomsError(""); if(screen === "room") { roomOpenRequestRef.current++; setScreen(roomReturnRef.current); return true; } }
        setScreen(action);
        return true;
      }
      if (screen === "profile") goBackFromProfile();
      else if (screen === "spin") setScreen("home");
      else if (screen === "room-category" || screen === "flirt-rooms") setScreen("home");
      else if (screen === "creator-connect") {if(!celebrityInlineBackRef.current?.())setScreen("home");}
      else if (screen === "spotlight") setScreen("home");
      else if (screen === "avatar-selection") setScreen("photo");
      else if (screen === "photo") setScreen(photoReturnScreen);
      else if (screen === "edit-profile") editProfileBackRef.current();
      else if (screen==="following"||screen==="followers")setScreen("profile");
      else if (accountChildBack(screen)) setScreen(accountChildBack(screen)!);
      else if (screen === "settings") setScreen(settingsReturnScreen);
      else if (screen === "wallet") setScreen(walletReturnScreen);
      else if (profileChildScreens.includes(screen)) closeProfileChild();
      else if (screen === "about") goBackFromAbout();
      else if (screen === "auth") setScreen("welcome");
      else if (screen === "onboarding") return false; // Allow the onboarding step handler to consume Back.
      else return true;
      return true;
    });
    return () => { subscription.remove(); lifecycle.remove(); rootBackArmRef.current = null; };
  }, [screen, matchingMode, roomCreateOpen, reportReturn, personReturnScreen, callRecoveryLoading, dismissTerminalCall, goBackFromAbout, closeProfileChild, goBackFromProfile, photoReturnScreen, settingsReturnScreen, walletReturnScreen, languagePreferences.uiLanguage]);

  const applySavedSession = useCallback(async (saved: AuthSession | null) => {
    if (!saved) {
      sessionRef.current = null; setSession(null);
      callRecoveryRequestRef.current += 1; callRef.current = null; setCall(null); setCallRecoveryError("");
      return "welcome" as const;
    }
    sessionRef.current = saved; setSession(saved); setFullName(saved.user.fullName ?? ""); setName(saved.user.nickname); setAvatarUrl(saved.user.avatarUrl); setBio(saved.user.bio ?? "");
    void reconcileCurrentCall(saved);
    const status = await readOnboardingStatus(saved);
    return status ? (status.onboardingCompleted ? "home" as const : "onboarding" as const) : (needsProfileOnboarding(saved.user) ? "onboarding" as const : "home" as const);
  }, [reconcileCurrentCall]);

  const onSplashVisible = useCallback((timestamp: number) => {
    if (splashShownRef.current) return;
    splashShownRef.current = true;
    // The React splash is mounted and its local assets have loaded before this
    // point, so hiding Expo's native launch screen reveals the branded view.
    SplashScreen.hide();
    setSplashVisibleAt(timestamp);
  }, []);

  useEffect(() => {
    let mounted = true;
    const sessionCheck = new AbortController();
    let timeout: ReturnType<typeof setTimeout> | undefined;
    const boundedStartup = new Promise<never>((_resolve, reject) => {
      timeout = setTimeout(() => {
        sessionCheck.abort();
        reject(new Error("Startup timed out"));
      }, API_BOOTSTRAP_TIMEOUT_MS);
    });
    void Promise.race([
      Promise.all([
        loadLanguagePreferences().catch(() => DEFAULT_LANGUAGE_PREFERENCES),
        restoreSession(sessionCheck.signal),
      ]),
      boundedStartup,
    ]).then(async ([preferences, savedSession]) => {
      if (!mounted) return;
      setLanguagePreferences(preferences);
      const destination = await applySavedSession(savedSession);
      if (!mounted) return;
      setScreen(destination);
      const sessionNotice = await consumeSessionReplacedNotice();
      if (sessionNotice) Alert.alert("Signed out", sessionNotice);
      setStartupError(null);
      setStartupReady(true);
    }).catch(() => {
      if (!mounted) return;
      setStartupError("We couldn’t finish checking your sign-in. You can retry or continue to sign in.");
      setStartupReady(true);
    }).finally(() => { if (timeout) clearTimeout(timeout); });
    return () => { mounted = false; if (timeout) clearTimeout(timeout); sessionCheck.abort(); };
  }, [applySavedSession]);

  useEffect(() => {
    if (splashVisibleAt === null) return;
    return scheduleSplashCompletion(splashVisibleAt, () => setMinimumSplashElapsed(true));
  }, [splashVisibleAt]);

  const bootComplete = startupReady && minimumSplashElapsed;
  useEffect(() => {
    if (!bootComplete || splashVisibleAt === null || navigationLoggedRef.current || !__DEV__) return;
    navigationLoggedRef.current = true;
    console.info("[uokay:splash-navigation]", { timestamp: Date.now(), elapsedMs: Date.now() - splashVisibleAt, destination: screen });
  }, [bootComplete, splashVisibleAt, screen]);

  const retryStartup = useCallback(async () => {
    if (retryingStartup) return;
    setRetryingStartup(true);
    const sessionCheck = new AbortController();
    let timeout: ReturnType<typeof setTimeout> | undefined;
    const timedOut = new Promise<never>((_resolve, reject) => {
      timeout = setTimeout(() => { sessionCheck.abort(); reject(new Error("Session check timed out")); }, API_BOOTSTRAP_TIMEOUT_MS);
    });
    try {
      const saved = await Promise.race([restoreSession(sessionCheck.signal), timedOut]);
      const destination = await applySavedSession(saved);
      setScreen(destination);
      setStartupError(null);
    } catch {
      setStartupError("We still can’t check your sign-in. Check your connection and try again.");
    } finally {
      if (timeout) clearTimeout(timeout);
      setRetryingStartup(false);
    }
  }, [applySavedSession, retryingStartup]);

  const changeUiLanguage = async (uiLanguage: UiLanguage) => {
    const next = { ...languagePreferences, uiLanguage };
    setLanguagePreferences(next);
    try { await saveLanguagePreferences(next); }
    catch { notify("Language choice could not be saved on this device.", true); }
  };

  const changeConversationLanguage = async (conversationLanguage: LanguagePreferences["conversationLanguage"]) => {
    if (!session) return;
    const next = { ...languagePreferences, conversationLanguage };
    setBusy(true); setMessage("");
    try {
      const user = await updateProfile(session, { languages: mergeConversationLanguage(session.user.languages, conversationLanguage) });
      setSession({ ...session, user });
      setLanguagePreferences(next);
      try {
        await saveLanguagePreferences(next);
        notify(`Conversation preference saved: ${conversationLanguage}.`);
      } catch {
        notify(`The profile now prefers ${conversationLanguage}, but this device could not save the local language choice.`, true);
      }
    } catch (e) { notify(errorText(e), true); }
    finally { setBusy(false); }
  };

  const loadProfiles = useCallback(async (filters: RecommendedFilters = {}, quiet = false) => {
    if (!session || !validDiscoverySelection(filters)) return;
    const key = discoveryFilterKey(session.user.id,filters);
    const request = discoveryRequestGate.beginFirst(key,quiet);
    if (!request) return;
    const current = () => discoveryAccountRef.current===session.user.id && discoveryRequestGate.isCurrent(request.token);
    const presenceTicket = favouritesStore.beginPresence(session, "discovery");
    const foreground = !quiet || request.changed;
    if (request.changed) {
      setProfiles([]); setOfflineProfiles([]); knownProfilesRef.current=[];
      discoveryOffsetRef.current=0; setProfilesHasMore(false);
    }
    setProfilesLoadingMore(false);
    if (foreground) { setProfilesLoading(true); setProfilesError(""); }
    try {
      const page = await getRecommended(session, filters, CONNECT_PAGE_SIZE, 0);
      if (!current()) return;
      const deduped = [...new Map(page.map(profile => [profile.id, profile])).values()];
      favouritesStore.recordPresence(presenceTicket, deduped);
      setProfilesError("");
      setProfiles(deduped);
      setOfflineProfiles([]);
      knownProfilesRef.current = deduped;
      discoveryOffsetRef.current = page.length;
      setProfilesHasMore(page.length === CONNECT_PAGE_SIZE && page.length < CONNECT_MAX_RESULTS);
    } catch (cause) {
      if (!current()) return;
      favouritesStore.failPresence(presenceTicket);
      if (!foreground) return;
      const cached = asOfflineProfiles(knownProfilesRef.current);
      setProfiles([]);
      setOfflineProfiles(cached);
      discoveryOffsetRef.current = 0;
      setProfilesHasMore(false);
      setProfilesError(errorText(cause));
    } finally {
      if (current() && foreground) setProfilesLoading(false);
      discoveryRequestGate.finish(request.token);
    }
  }, [session,discoveryRequestGate]);

  const loadMoreProfiles = useCallback(async (filters: RecommendedFilters = {}) => {
    if (!session || !profilesHasMore || discoveryOffsetRef.current >= CONNECT_MAX_RESULTS || !validDiscoverySelection(filters)) return;
    const request=discoveryRequestGate.beginMore(discoveryFilterKey(session.user.id,filters));
    if(!request) return;
    const presenceTicket = favouritesStore.beginPresence(session, "discovery");
    const current=()=>discoveryAccountRef.current===session.user.id && discoveryRequestGate.isCurrent(request);
    setProfilesLoadingMore(true);
    setProfilesError("");
    const offset = discoveryOffsetRef.current;
    try {
      const page = await getRecommended(session, filters, CONNECT_PAGE_SIZE, offset);
      if(!current()) return;
      favouritesStore.recordPresence(presenceTicket, page);
      discoveryOffsetRef.current = offset + page.length;
      const byId = new Map(knownProfilesRef.current.map(profile => [profile.id, profile]));
      for (const profile of page) if (!byId.has(profile.id)) byId.set(profile.id, profile);
      const next = [...byId.values()];
      knownProfilesRef.current = next;
      setProfiles(next);
      setProfilesHasMore(page.length === CONNECT_PAGE_SIZE && discoveryOffsetRef.current < CONNECT_MAX_RESULTS);
    } catch (cause) {
      if(current()) setProfilesError(errorText(cause));
    } finally {
      if(current()) setProfilesLoadingMore(false);
      discoveryRequestGate.finish(request);
    }
  }, [session, profilesHasMore,discoveryRequestGate]);
  const loadDemoBalance = useCallback(async () => {
    if (!session) return;
    setBalanceLoading(true); setBalanceError("");
    try { setDemoBalance((await getDemoWallet(session)).balance); }
    catch (e) { setBalanceError(errorText(e)); }
    finally { setBalanceLoading(false); }
  }, [session]);
  const loadSpinStatus = useCallback(async () => {
    if (!session) return;
    const requestGeneration = spinClaimGenerationRef.current;
    setSpinLoading(true); setSpinError("");
    try {
      const status = await getSpinStatus(session);
      if (requestGeneration !== spinClaimGenerationRef.current || spinClaimInProgressRef.current) return;
      setSpinStatus(status);
      const pendingKey = await readPendingSpinClaimKey(SecureStore, session.user.id);
      if (pendingKey && !spinClaimInProgressRef.current && !spinRecoveryInProgressRef.current) {
        spinRecoveryInProgressRef.current = true;
        spinClaimInProgressRef.current = true;
        spinClaimGenerationRef.current += 1;
        spinClaimKeyRef.current = pendingKey;
        setSpinReceipt(null);
        setSpinStage("wheel");
        try {
          const { idempotencyKey, result: recovered } = await executeRecoverableSpinClaim(
            SecureStore,
            session.user.id,
            pendingKey,
            () => pendingKey,
            (key) => claimSpinReward(session, key),
          );
          spinClaimKeyRef.current = idempotencyKey;
          setSpinStatus(recovered);
          setDemoBalance(recovered.balance);
          setSpinReceipt(recovered.claim);
          spinClaimKeyRef.current = null;
          setSpinError("");
        } finally {
          spinRecoveryInProgressRef.current = false;
          spinClaimInProgressRef.current = false;
        }
      }
    } catch (e) {
      if (e instanceof SpinClaimRejectedError && sessionRef.current?.user.id === session.user.id) {
        spinClaimKeyRef.current = null;
        setSpinStage("intro");
        const generation = spinClaimGenerationRef.current;
        try {
          const fresh = await getSpinStatus(session);
          if (sessionRef.current?.user.id === session.user.id && generation === spinClaimGenerationRef.current) setSpinStatus(fresh);
        } catch {
          if (sessionRef.current?.user.id === session.user.id && generation === spinClaimGenerationRef.current) setSpinStatus(null);
        }
      }
      if (__DEV__) console.warn("[spin] status request failed", e instanceof ApiRequestError ? { code: e.code, statusCode: e.statusCode } : e instanceof SpinClaimStorageError ? { code: e.code, operation: e.operation } : { errorName: e instanceof Error ? e.name : "UnknownError" });
      setSpinError(spinErrorMessage(e));
    }
    finally { setSpinLoading(false); }
  }, [session]);
  const loadSpinHistory = useCallback(async () => {
    if (!session) return;
    setSpinHistoryLoading(true); setSpinHistoryError("");
    try {
      const result = await getSpinHistory(session, 1);
      setSpinHistory(result.items);
      spinHistoryPageRef.current = result.page;
      setSpinHistoryHasMore(result.page * result.pageSize < result.total);
    }
    catch (e) { setSpinHistoryError(spinErrorMessage(e)); }
    finally { setSpinHistoryLoading(false); }
  }, [session]);
  const loadMoreSpinHistory = useCallback(async () => {
    if (!session || !spinHistoryHasMore || spinHistoryLoadingMoreRef.current) return;
    spinHistoryLoadingMoreRef.current = true; setSpinHistoryLoadingMore(true);
    try {
      const result = await getSpinHistory(session, spinHistoryPageRef.current + 1);
      setSpinHistory(items => [...items, ...result.items.filter(item => !items.some(existing => existing.id === item.id))]);
      spinHistoryPageRef.current = result.page;
      setSpinHistoryHasMore(result.page * result.pageSize < result.total);
    } catch (e) { setSpinHistoryError(spinErrorMessage(e)); }
    finally { spinHistoryLoadingMoreRef.current = false; setSpinHistoryLoadingMore(false); }
  }, [session, spinHistoryHasMore]);
  const claimSpin = async (source: SpinClaimSource = "DAILY_FREE") => {
    if (!session || spinClaimInProgressRef.current || spinRecoveryInProgressRef.current || !spinStatus || (source === "DAILY_FREE" ? !spinStatus.eligible : !(spinStatus.rewardedAd?.spinsAvailable))) return;
    spinClaimInProgressRef.current = true;
    spinClaimGenerationRef.current += 1;
    if (!spinClaimKeyRef.current) spinClaimKeyRef.current = `${source === "REWARDED_AD" ? "spin-ad" : "spin"}-${session.user.id}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
    setSpinReceipt(null); setSpinStage("wheel");
    setSpinSubmitting(true); setSpinError("");
    try {
      const { idempotencyKey, result: claimed } = await executeRecoverableSpinClaim(
        SecureStore,
        session.user.id,
        spinClaimKeyRef.current,
        () => `${source === "REWARDED_AD" ? "spin-ad" : "spin"}-${session.user.id}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`,
        (key) => claimSpinReward(session, key),
      );
      spinClaimKeyRef.current = null;
      setSpinStatus(claimed);
      setDemoBalance(claimed.balance);
      setSpinReceipt(claimed.claim);
    } catch (e) {
      if (e instanceof SpinClaimRejectedError && sessionRef.current?.user.id === session.user.id) {
        spinClaimKeyRef.current = null;
        setSpinStage("intro");
        const generation = spinClaimGenerationRef.current;
        try {
          const fresh = await getSpinStatus(session);
          if (sessionRef.current?.user.id === session.user.id && generation === spinClaimGenerationRef.current) setSpinStatus(fresh);
        } catch {
          if (sessionRef.current?.user.id === session.user.id && generation === spinClaimGenerationRef.current) setSpinStatus(null);
        }
      }
      if (__DEV__) console.warn("[spin] claim request failed", e instanceof ApiRequestError ? { code: e.code, statusCode: e.statusCode } : e instanceof SpinClaimStorageError ? { code: e.code, operation: e.operation } : { errorName: e instanceof Error ? e.name : "UnknownError" });
      setSpinError(spinErrorMessage(e));
    }
    finally { spinClaimInProgressRef.current = false; setSpinSubmitting(false); }
  };
  const refreshRooms = useCallback(async () => {
    if (!session) return;
    setRoomsLoading(true); setRoomsError("");
    try { setLiveRooms(await getLiveRooms(session, appliedRoomLanguageFilter === "all" ? undefined : appliedRoomLanguageFilter, selectedRoomCategory)); }
    catch (e) { setRoomsError(errorText(e)); }
    finally { setRoomsLoading(false); }
  }, [session, appliedRoomLanguageFilter, selectedRoomCategory]);
  const refreshRoom = useCallback(async (roomId: string) => {
    if (!session) return;
    try { setActiveRoom(await getLiveRoom(session, roomId)); setRoomsError(""); }
    catch (e) { setRoomsError(errorText(e)); }
  }, [session]);

  const refreshSocial = useCallback(async () => {
    if (!session) return; setSocialLoading(true); setSocialError("");
    try {
      const [overview, threads] = await Promise.all([getFriends(session), getConversations(session)]);
      setFriendsOverview(overview); setConversations(threads);
    } catch (e) { setSocialError(errorText(e)); }
    finally { setSocialLoading(false); }
  }, [session, notify]);

  const refreshNearbyDiscovery = useCallback(async (filters: RecommendedFilters = nearbyFilters) => {
    if (!session) { setNearbyDiscovery(null); return; }
    const requestId = ++nearbyDiscoveryRequestRef.current;
    setNearbyDiscoveryLoading(true); setNearbyDiscoveryError("");
    try {
      const result = await getNearbyDiscovery(session, filters, CONNECT_PAGE_SIZE);
      if (nearbyDiscoveryRequestRef.current === requestId) setNearbyDiscovery(result);
    }
    catch (e) { if (nearbyDiscoveryRequestRef.current === requestId) setNearbyDiscoveryError(errorText(e)); }
    finally { if (nearbyDiscoveryRequestRef.current === requestId) setNearbyDiscoveryLoading(false); }
  }, [session, nearbyFilters]);

  useEffect(() => {
    const target = sessionRef.current;
    if (screen !== "friends" || !session || !appIsForeground || !target) {
      setMomentsAvailable(false);
      setCommunityFeedAvailable(false);
      setUokaySection("nearby");
      return;
    }
    const controller = new AbortController();
    setMomentsAvailable(false);
    setCommunityFeedAvailable(false);
    void (async () => {
      const community = await canShowCommunityFeed(target, controller.signal);
      if (controller.signal.aborted) return;
      if (community) {
        setCommunityFeedAvailable(true);
        setMomentsAvailable(true);
        setUokaySection("moments");
        return;
      }
      // Preserve the explicit synthetic QA path only when that build flag is on.
      const available = momentsQaEnabled && await canShowMoments(target, controller.signal);
      if (!controller.signal.aborted) {
        setMomentsAvailable(available);
        setUokaySection("nearby");
      }
    })();
    return () => controller.abort();
  }, [screen, session?.user.id, appIsForeground]);

  const refreshNotifications = useCallback(async () => {
    if (!session) return;
    setNotificationsLoading(true); setNotificationsError("");
    try { setNotifications(await getNotifications(session)); }
    catch (e) { setNotificationsError(errorText(e)); }
    finally { setNotificationsLoading(false); }
  }, [session]);

  const refreshBlockedAccounts = useCallback(async () => {
    if (!session) return;
    setBlockedAccountsLoading(true); setBlockedAccountsError("");
    try { setBlockedAccounts(await getBlockedAccounts(session)); }
    catch (e) { setBlockedAccountsError(errorText(e)); }
    finally { setBlockedAccountsLoading(false); }
  }, [session]);

  const unblockAccount = useCallback(async (account: BlockedAccountView) => {
    if (!session) return;
    setBlockedAccountsUpdatingId(account.id); setBlockedAccountsError("");
    try {
      await unblockUser(session, account.id);
      setBlockedAccounts((items) => items.filter((item) => item.id !== account.id));
      notify(`${account.nickname} is unblocked. They can appear in discovery again, and you can contact each other in the future.`);
    } catch (e) { setBlockedAccountsError(errorText(e)); }
    finally { setBlockedAccountsUpdatingId(null); }
  }, [session, notify]);

  const markOneNotificationRead = useCallback(async (notificationId: string) => {
    if (!session) return;
    setNotificationsUpdating(true); setNotificationsError("");
    try {
      const updated = await markNotificationRead(session, notificationId);
      setNotifications((items) => items.map((item) => item.id === updated.id ? updated : item));
    } catch (e) { setNotificationsError(errorText(e)); }
    finally { setNotificationsUpdating(false); }
  }, [session]);

  const markAllNotificationsRead = useCallback(async () => {
    if (!session) return;
    setNotificationsUpdating(true); setNotificationsError("");
    try {
      await markAllNotificationsReadApi(session);
      setNotifications(await getNotifications(session));
    } catch (e) { setNotificationsError(errorText(e)); }
    finally { setNotificationsUpdating(false); }
  }, [session]);

  const loadChatPage = useCallback(async (conversationId: string, page = 1) => {
    if (!session) return; setChatLoading(true); setChatError("");
    try {
      const result = await getConversationMessages(session, conversationId, page, 30);
      setChatMessages((current) => page === 1 ? mergeMessages([], result.items) : mergeMessages(result.items, current));
      setChatPage(result.page);
      setChatHasMore(result.page * result.pageSize < result.total);
    } catch (e) { setChatError(errorText(e)); }
    finally { setChatLoading(false); }
  }, [session]);

  useEffect(() => {
    if (screen === "home" || screen === "discover") void loadProfiles(screen === "discover" ? appliedDiscoveryFilters : {}, true);
    if (screen === "home") void loadSpinStatus();
    if (screen === "home" || screen === "discover") void loadDemoBalance();
    if (screen === "home") { void refreshSocial(); }
    if (screen === "spin") void loadSpinStatus();
    if (screen === "spin-history") void loadSpinHistory();
    if (screen === "profile") {
      void loadDemoBalance();
      void refreshSocial();
      if (session) { setHostLoading(true); setHostStatusUnavailable(false); void getCreatorApplication(session).then((application) => { setHostApplication(application); setHostStatusUnavailable(false); }).catch(() => { setHostApplication(null); setHostStatusUnavailable(true); }).finally(() => setHostLoading(false)); }
    }
    if (screen === "friends") { void refreshSocial(); void refreshNearbyDiscovery(); void loadDemoBalance(); }
    if (screen === "flirt-rooms") void refreshRooms();
    if (screen === "notifications") void refreshNotifications();
    if (screen === "blocked") void refreshBlockedAccounts();
  }, [screen, loadProfiles, appliedDiscoveryFilters, refreshSocial, refreshNearbyDiscovery, refreshRooms, refreshNotifications, refreshBlockedAccounts, loadDemoBalance, loadSpinStatus, loadSpinHistory, session]);
  useEffect(() => {
    const discoveryOriginProfile = screen === "person" && !personFromFavourite && (personReturnScreen === "home" || personReturnScreen === "discover");
    if (!session || !appIsForeground || (screen !== "home" && screen !== "discover" && !discoveryOriginProfile)) return;
    const filters = screen === "discover" || (discoveryOriginProfile && personReturnScreen === "discover") ? appliedDiscoveryFilters : {};
    void loadProfiles(filters, true);
    const timer = setInterval(() => void loadProfiles(filters, true), 15_000);
    return () => clearInterval(timer);
  }, [session, appIsForeground, screen, personFromFavourite, personReturnScreen, appliedDiscoveryFilters, loadProfiles]);
  useEffect(() => {
    if ((screen !== "home" && screen !== "spin") || spinStatus?.eligible) return;
    const timer = setInterval(() => setSpinNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [screen, spinStatus?.eligible]);
  useEffect(() => {
    if (screen !== "room" || !activeRoom || activeRoom.status !== "LIVE") return;
    const timer = setInterval(() => void refreshRoom(activeRoom.id), 5000);
    return () => clearInterval(timer);
  }, [screen, activeRoom?.id, activeRoom?.status, refreshRoom]);
  useEffect(() => {
    if (!session || !call || !["QUEUED", "RINGING", "ACTIVE"].includes(call.status)) return;
    let mounted = true;
    let inFlight = false;
    const pollCallState = async () => {
      if (inFlight || userEndedCallIdRef.current === call.id) return;
      inFlight = true;
      try {
        const latest = await getCall(session, call.id);
        if (!mounted || userEndedCallIdRef.current === call.id || sessionRef.current?.user.id !== session.user.id || callRef.current?.id !== call.id || terminalCallKeysRef.current.has(callKey(session.user.id, call.id))) return;
        if (["ENDED", "CANCELLED", "DECLINED", "MISSED", "FAILED"].includes(latest.status)) terminalCallKeysRef.current.add(callKey(session.user.id, latest.id));
        rememberWaitingOrigin(latest,session.user.id);
        callRef.current = latest;
        setCall(latest);
        const neverConnected = !latest.startedAt && ["ENDED", "CANCELLED", "DECLINED", "MISSED", "FAILED"].includes(latest.status);
        if (neverConnected) {
          callRef.current = null;
          setCall(null);
          setScreen("home");
          notify(`${latest.participant?.nickname ?? "They"} didn’t answer. You’re back on Home.`);
        }
      } catch { /* Preserve the call UI through brief network interruptions. */ }
      finally { inFlight = false; }
    };
    const timer = setInterval(() => void pollCallState(), 2000);
    return () => { mounted = false; clearInterval(timer); };
  }, [session, call?.id, call?.status, callDirection, notify]);
  useEffect(() => {
    if (!session || !appIsForeground) return;
    let mounted = true;
    const synchronizePresence = async () => {
      try {
        const profile = await refreshPresence(session);
        if (!mounted) return;
        setSession(current => {
          if (!current || current.user.id !== profile.id) return current;
          const previous = current.user;
          if (previous.presence === profile.presence && previous.online === profile.online
            && previous.offlineSinceAt === profile.offlineSinceAt
            && previous.presencePreference === profile.presencePreference
            && previous.presencePreferenceStartsAt === profile.presencePreferenceStartsAt
            && previous.presencePreferenceExpiresAt === profile.presencePreferenceExpiresAt) return current;
          return { ...current, user: {
            ...previous,
            presence: profile.presence,
            online: profile.online,
            offlineSinceAt: profile.offlineSinceAt,
            presencePreference: profile.presencePreference,
            presencePreferenceStartsAt: profile.presencePreferenceStartsAt,
            presencePreferenceExpiresAt: profile.presencePreferenceExpiresAt,
          } };
        });
      } catch { /* Discovery/profile keep their last good state while offline. */ }
    };
    void synchronizePresence();
    const timer = setInterval(() => void synchronizePresence(), 30_000);
    return () => { mounted = false; clearInterval(timer); };
  }, [session, appIsForeground, screen, call?.status]);
  useEffect(() => {
    if (!session || (call && ["QUEUED", "RINGING", "ACTIVE"].includes(call.status))) return;
    let mounted = true;
    let inFlight = false;
    const pollIncoming = async () => {
      if (!mounted || inFlight || callStartingRef.current) return;
      inFlight = true;
      try {
        // History can contain a newer stale ring while an active call is being
        // recovered. Only the server-authoritative current reservation may ring.
        const current = await getCurrentCall(session);
        if (!mounted || callStartingRef.current || sessionRef.current?.user.id !== session.user.id) return;
        const latestCall = callRef.current;
        if (latestCall && ["QUEUED", "RINGING", "ACTIVE"].includes(latestCall.status)) return;
        if (!current || !["QUEUED", "RINGING", "ACTIVE"].includes(current.status) || userEndedCallIdRef.current === current.id || terminalCallKeysRef.current.has(callKey(session.user.id, current.id))) return;
        rememberWaitingOrigin(current,session.user.id);
        callRef.current = current;
        setCallDirection(current.direction ?? "OUTGOING");
        setCall(current);
        if (current.direction === "INCOMING" && current.status === "RINGING") setScreen("call");
      } catch {
        // Incoming-call polling is best-effort; the signed-in screen stays usable offline.
      } finally {
        inFlight = false;
      }
    };
    void pollIncoming();
    const timer = setInterval(() => void pollIncoming(), 5000);
    return () => { mounted = false; clearInterval(timer); };
  }, [session, call?.id, call?.status]);

  const otpRequestInFlight = useRef(false);
  const requestCode = async () => {
    if (otpRequestInFlight.current) return;
    const parsed = parseMobileNumber(phone, regionCode);
    if (!parsed) return notify("Enter a valid mobile number for the selected country.", true);
    if (!isSupportedPhoneVerificationRegion(parsed.regionCode)) return notify("Phone sign-in is currently available only for United States and India numbers.", true);
    if (parsed.regionCode !== regionCode.toUpperCase()) return notify("Choose the country that matches this phone number.", true);
    if (!ageOK) return notify("Confirm that you are at least 18 years old.", true);
    if (!termsOK || !privacyOK) return notify("Agree to the Terms of Use and Privacy Policy to continue.", true);
    otpRequestInFlight.current = true;
    setBusy(true); setMessage(""); const next = { countryCode: parsed.countryCode, phoneNumber: parsed.e164 };
    try {
      const result = await requestOtp({ countryCode: next.countryCode, phoneNumber: next.phoneNumber });
      setPending(next); setQaCredentialMode(result.delivery === "QA_SIMULATION"); setScreen("verify");
    } catch (e) { notify(authRequestErrorText(e), true); } finally { otpRequestInFlight.current = false; setBusy(false); }
  };

  const completeOtpSignIn = async (next: AuthSession) => {
    setSession(next);
    setAppliedDiscoveryFilters({});
    setFullName(next.user.fullName ?? ""); setName(next.user.nickname); setAvatarUrl(next.user.avatarUrl); setBio(next.user.bio ?? "");
    const status = await readOnboardingStatus(next);
    const needsOnboarding = status ? !status.onboardingCompleted : needsProfileOnboarding(next.user);
    setScreen(needsOnboarding ? "onboarding" : "home");
    notify(needsOnboarding ? "Welcome to UOkay. Finish your profile to get started." : "You're signed in.");
  };

  const verifyCode = async () => {
    if (!pending) return;
    if (!/^\d{6}$/.test(otp)) return notify("Enter the 6-digit verification code you received.", true);
    setBusy(true); setMessage("");
    try {
      const result = await verifyOtp({ ...pending, code: otp, ageConfirmed: true, termsAccepted: true, privacyAccepted: true });
      if ("switchRequired" in result) {
        const prompt = sessionSwitchPrompt(Platform.OS);
        Alert.alert(prompt.title, prompt.message, [
          { text: "Cancel", style: "cancel", onPress: () => { setOtp(""); setScreen("auth"); notify("Your other device stays signed in."); } },
          { text: "Switch", style: "destructive", onPress: () => {
            setBusy(true);
            void confirmSessionSwitch(result.confirmationToken).then(completeOtpSignIn).catch(e => notify(authRequestErrorText(e), true)).finally(() => setBusy(false));
          } },
        ]);
        return;
      }
      await completeOtpSignIn(result);
    } catch (e) { notify(authRequestErrorText(e), true); } finally { setBusy(false); }
  };

  const chooseProfilePhoto = async () => {
    try {
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], allowsEditing: true, aspect: [1, 1], quality: 0.8, exif: false });
      if (result.canceled || !result.assets[0]) return;
      const resized = await ImageManipulator.manipulate(result.assets[0].uri).resize({ width: 256 }).renderAsync();
      const compressed = await resized.saveAsync({ compress: 0.55, format: SaveFormat.JPEG, base64: true });
      if (!compressed.base64) return notify("That photo could not be prepared. Choose another image.", true);
      const dataUrl = `data:image/jpeg;base64,${compressed.base64}`;
      if (dataUrl.length > 80_000) return notify("That photo is still too large. Choose a smaller image.", true);
      setAvatarUrl(dataUrl);
    } catch (e) { notify(errorText(e), true); }
  };

  const saveProfile = async () => {
    if (!session) return;
    if (fullName.trim().length < 2 || fullName.trim().length > 120) return notify("Enter your name (2–120 characters).", true);
    if (name.trim().length < 2 || name.trim().length > 32) return notify("Nickname must be 2–32 characters.", true);
    if (bio.trim().length > 500) return notify("About me must be 500 characters or fewer.", true);
    const patch: { fullName?: string; nickname?: string; bio?: string | null } = {};
    if (fullName.trim() !== (session.user.fullName ?? "")) patch.fullName = fullName.trim();
    if (name.trim() !== session.user.nickname) patch.nickname = name.trim();
    if ((bio.trim() || "") !== (session.user.bio ?? "")) patch.bio = bio.trim() || null;
    if (!Object.keys(patch).length) return;
    setBusy(true); setMessage("");
    try {
      const user = await updateProfile(session, patch);
      setSession({ ...session, user }); setFullName(user.fullName ?? ""); setName(user.nickname); setBio(user.bio ?? "");
      setScreen("profile"); notify("Your profile is saved.");
    } catch (e) { notify(errorText(e), true); } finally { setBusy(false); }
  };

  const profileEditChanged = Boolean(session && (
    fullName.trim() !== (session.user.fullName ?? "") ||
    name.trim() !== session.user.nickname ||
    (bio.trim() || "") !== (session.user.bio ?? "")
  ));
  const closeProfileEdit = () => {
    if (!profileEditChanged) { setScreen("profile"); return; }
    Alert.alert("Discard profile changes?", "Your unsaved name and About me changes will be lost.", [
      { text: "Keep editing", style: "cancel" },
      { text: "Discard", style: "destructive", onPress: () => { setFullName(session?.user.fullName ?? ""); setName(session?.user.nickname ?? ""); setBio(session?.user.bio ?? ""); setScreen("profile"); } },
    ]);
  };
  editProfileBackRef.current = closeProfileEdit;
  const openProfilePhoto = (returnTo: Screen) => { setPhotoReturnScreen(returnTo); openProfileRoute("profilePhoto"); };

  const randomCallModeChoices = getRandomCallModeChoices(session?.user);
  const randomCallModes = randomCallModeChoices.filter(choice => choice.enabled).map(choice => choice.mode);
  const requestCallPermissions = async (mode: CallMode, report: (text: string, isError?: boolean) => void = notify) => {
    if (callPermissionCheckRef.current) return false;
    callPermissionCheckRef.current = true;
    try {
      if (AppState.currentState !== "active") return false;
      const currentMicrophone = await getRecordingPermissionsAsync();
      const microphone = shouldRequestContextualPermission(currentMicrophone, true, AppState.currentState === "active")
        ? await requestRecordingPermissionsAsync() : currentMicrophone;
      if (!microphone.granted) { report("Allow microphone access in device settings before starting a call.", true); return false; }
      if (mode === "VIDEO") {
        if (AppState.currentState !== "active") return false;
        const currentCamera = await ImagePicker.getCameraPermissionsAsync();
        const camera = shouldRequestContextualPermission(currentCamera, true, AppState.currentState === "active")
          ? await ImagePicker.requestCameraPermissionsAsync() : currentCamera;
        if (!camera.granted) { report("Allow camera access in device settings before starting a video call.", true); return false; }
      }
      // Android's ongoing-call notification is optional; denial does not block the call.
      // Ask only from this intended call action, never during recovery/startup.
      if (Platform.OS === "android" && Number(Platform.Version) >= 33 && AppState.currentState === "active") {
        try {
          const currentNotification = await Notifications.getPermissionsAsync();
          if (shouldRequestContextualPermission(currentNotification, true, AppState.currentState === "active")) {
            await Notifications.requestPermissionsAsync();
          }
        } catch { /* Call can continue in foreground without background audio. */ }
      }
      return AppState.currentState === "active";
    } catch {
      report("We couldn't check call permissions. Please try again.", true);
      return false;
    } finally { callPermissionCheckRef.current = false; }
  };
  const match = async (mode: CallMode, directAudioWaitingJoin = false) => {
    if (!session || busy || callStartingRef.current || directAudioMatchCheckRef.current || !randomCallModes.includes(mode)) return;
    if (callRef.current && ["ACTIVE","QUEUED","RINGING"].includes(callRef.current.status)) { setScreen("call"); return; }
    if (directAudioWaitingJoin && mode !== "AUDIO") return;
    if (!await requestCallPermissions(mode)) return;
    if (directAudioWaitingJoin) {
      directAudioMatchCheckRef.current = true;
      const targetUserId = session.user.id;
      const ready = await readDirectAudioWaitingReadiness(() => getDirectAudioWaitingCapability(session));
      directAudioMatchCheckRef.current = false;
      if (sessionRef.current?.user.id !== targetUserId) return;
      if (!ready) {
        notify("Secure direct audio is no longer available. Choose a regular call instead.", true);
        return;
      }
    }
    setBusy(true); setMatchingMode(mode); matchCancelledRef.current = false; setMessage(""); callStartingRef.current = true;
    const attempt = ++matchAttemptRef.current;
    let timeoutId: ReturnType<typeof setTimeout> | undefined;
    userEndedCallIdRef.current = null;
    try {
      const request = startMatch(session, { mode, languages: session.user.languages, interests: session.user.interests }, directAudioWaitingJoin);
      const cancelCallWhenAvailable = async (pendingCall: CallSession) => {
        if (cancelledMatchCallIdsRef.current.has(pendingCall.id)) return;
        cancelledMatchCallIdsRef.current.add(pendingCall.id);
        if (["QUEUED", "RINGING"].includes(pendingCall.status)) await cancelCall(session, pendingCall.id).catch(() => undefined);
        else if (pendingCall.status === "ACTIVE") await endCall(session, pendingCall.id).catch(() => undefined);
      };
      void request.then(pendingCall => {
        if (attempt !== matchAttemptRef.current || matchCancelledRef.current) void cancelCallWhenAvailable(pendingCall);
      }).catch(() => undefined);
      const timedOut = new Promise<never>((_, reject) => {
        timeoutId = setTimeout(() => reject(new Error("CONNECT_MATCH_TIMEOUT")), 30_000);
      });
      const nextCall = await Promise.race([request, timedOut]);
      if (matchCancelledRef.current) {
        await cancelCallWhenAvailable(nextCall);
        setMessage("Match request cancelled.");
        setError(false);
        return;
      }
      callRef.current = nextCall; setCallDirection(nextCall.direction ?? "OUTGOING"); setCall(nextCall); setScreen("call");
    } catch (e) {
      if (attempt !== matchAttemptRef.current) return;
      if (e instanceof Error && e.message === "CONNECT_MATCH_TIMEOUT") {
        matchCancelledRef.current = true;
        notify("Matching took too long. Try again.", true);
        return;
      }
      if (e instanceof ApiRequestError && e.code === "CALL_ALREADY_ENGAGED") {
        const current = await reconcileCurrentCall(session, true);
        if (!current) notify("Your previous call has ended. Try again.", true);
      } else notify(errorText(e), true);
    } finally { if (timeoutId) clearTimeout(timeoutId); callStartingRef.current = false; setMatchingMode(null); setBusy(false); }
  };

  const cancelMatching = () => {
    if (!matchingMode) return;
    matchCancelledRef.current = true;
    matchAttemptRef.current += 1;
    setMessage("Cancelling your match request…");
    setError(false);
  };

  const selectRandomCallType = () => {
    if (busy || callStartingRef.current) return;
    setRandomPricing(null); setRandomPricingError(false);
    setDirectAudioWaitingAvailable(false);
    if (session) {
      const userId=session.user.id;
      void getRandomConnectPricing(session).then(setRandomPricing).catch(() => setRandomPricingError(true));
      void readDirectAudioWaitingReadiness(() => getDirectAudioWaitingCapability(session)).then(available=>{
        if(sessionRef.current?.user.id===userId) setDirectAudioWaitingAvailable(available);
      });
    }
    setRandomSheetOpen(true);
  };

  const callProfile = async (target: UserProfile, mode: CallMode, onFailure?: (text: string) => void) => {
    let reported = false;
    const fail = (text: string) => { reported = true; notify(text, true); onFailure?.(text); };
    if (!session || callStartingRef.current) return;
    if (callRef.current && ["ACTIVE","QUEUED","RINGING"].includes(callRef.current.status)) { fail("End the current call first."); return; }
    if (busy) { fail("Another action is still processing. Please try again."); return; }
    if (!callerAllowsCallMode(session.user, mode)) { fail(callerCallModeDisabledHint(mode)); return; }
    callStartingRef.current = true;
    const controller = new AbortController();
    let timeout: ReturnType<typeof setTimeout> | undefined;
    try {
      if (!await requestCallPermissions(mode, fail)) { if (!reported) fail("Call was not started. Please try again."); return; }
      setBusy(true); setMessage("");
      userEndedCallIdRef.current = null;
      timeout = setTimeout(() => controller.abort(), 15_000);
      const nextCall = await startDirectCall(session, target.id, mode, controller.signal);
      if (sessionRef.current?.user.id !== session.user.id) return;
      callRef.current = nextCall; setCallDirection("OUTGOING"); setCall(nextCall); setScreen("call");
    } catch (e) {
      if (controller.signal.aborted || (e instanceof ApiRequestError && e.code === "CALL_ALREADY_ENGAGED")) {
        // The request may have reached the server before its response was lost.
        // Reconcile before a retry rather than blindly creating a second call.
        const current = await reconcileCurrentCall(session, true);
        if (!current) fail("Call connection could not be confirmed. Please try again.");
      } else fail(errorText(e));
    }
    finally {
      if (timeout) clearTimeout(timeout);
      callStartingRef.current = false; setBusy(false);
    }
  };

  const openCreatorRoom = async (roomId: string, mediaMode: CallMode) => {
    if (!session) return;
    if (callRef.current && ["ACTIVE","QUEUED","RINGING"].includes(callRef.current.status)) { notify("End the current call before entering a live room.",true); return; }
    roomReturnRef.current="creator-connect";
    setRoomsError(""); setActiveRoom(null); setScreen("room");
    setActiveRoomMediaMode(mediaMode);
    try { setActiveRoom(await joinLiveRoom(session, roomId)); }
    catch (cause) { setRoomsError(errorText(cause)); }
  };

  const openStartedCreatorLive = (live: CreatorLiveStartResult) => {
    roomReturnRef.current="host";
    setActiveRoom(live.room);
    setActiveRoomMediaMode(live.mediaMode);
    setRoomsError("");
    setScreen("room");
  };

  const stopCall = async () => {
    if (!session || !call || userEndedCallIdRef.current === call.id) return; userEndedCallIdRef.current = call.id; stopIncomingRing(); setEndingCallId(call.id); setBusy(true);
    const endingCall = call;
    const endingSessionUserId = session.user.id;
    const attempt = ++callEndAttemptRef.current;
    const stopLocalMedia = endingCall.status === "ACTIVE" ? callMediaStopRef.current : null;
    setLocalMediaStoppedCallId(endingCall.id);
    const shouldRateCompletedCall = call.status === "ACTIVE" && Boolean(call.startedAt && call.participant);
    const signal = callHangupAction(call.status, callDirection) === "cancel"
      ? () => withCallSignalDeadline(() => cancelCall(session, endingCall.id))
      : () => endCall(session, endingCall.id);
    try {
      await stopMediaBeforeCallSignal({
        stopLocalMedia: () => stopLocalMedia?.(),
        signal,
        isCurrent: () => callEndAttemptRef.current === attempt && sessionRef.current?.user.id === endingSessionUserId && callRef.current?.id === endingCall.id,
        onEnded: finished => {
          if (["ENDED", "CANCELLED", "DECLINED", "MISSED", "FAILED"].includes(finished.status)) terminalCallKeysRef.current.add(callKey(endingSessionUserId, finished.id));
          if (!finished.startedAt) {
            callRef.current = null; setCall(null); setScreen("home");
            notify("Call closed.");
          } else {
            callRef.current = finished; setCall(finished);
            setScreen(shouldRateCompletedCall && finished.status === "ENDED" ? "call" : "history");
          }
        },
        onFailure: cause => {
          userEndedCallIdRef.current = null;
          notify(`Could not confirm the call ended. Tap ${endingCall.status === "ACTIVE" ? "End call" : "Cancel call"} to retry. ${errorText(cause)}`, true);
        },
      });
    } finally { if (callEndAttemptRef.current === attempt) { setEndingCallId(null); setBusy(false); } }
  };

  const acceptIncomingCall = async () => {
    if (!session || !call || callDirection !== "INCOMING" || call.status !== "RINGING") return;
    const requestedCallId = call.id;
    if (!await requestCallPermissions(call.mode)) return;
    if (sessionRef.current?.user.id !== session.user.id || callRef.current?.id !== requestedCallId || callRef.current.status !== "RINGING") return;
    stopIncomingRing(); setBusy(true); setMessage("");
    try {
      const accepted = await acceptCall(session, call.id);
      if (sessionRef.current?.user.id !== session.user.id || callRef.current?.id !== requestedCallId || terminalCallKeysRef.current.has(callKey(session.user.id, requestedCallId))) return;
      rememberWaitingOrigin(accepted,session.user.id);
      callRef.current = accepted; setCall(accepted); setScreen("call");
      if (accepted.status !== "ACTIVE" || accepted.provider !== "LIVEKIT_LOCAL" && accepted.provider !== "P2P") notify("Calls are unavailable right now. Please try again later.", true);
      else notify("Call accepted. Connecting your audio session.");
    } catch (e) { notify(errorText(e), true); }
    finally { setBusy(false); }
  };

  const startReport = (subject: UserProfile | null) => {
    if (!subject) return notify("There isn't another participant to report in this session.");
    setPerson(subject); setReportReturn(screen); setReportCategory("HARASSMENT"); setReportDetails(""); setScreen("report");
  };
  const sendReport = async () => {
    if (!session || !person) return; setBusy(true); setMessage("");
    try { await submitReport(session, { subjectUserId: person.id, category: reportCategory, ...(reportDetails.trim() ? { details: reportDetails.trim() } : {}) }); setScreen(reportReturn); notify("Thanks. Your report was submitted."); }
    catch (e) { notify(errorText(e), true); } finally { setBusy(false); }
  };
  const block = (target: UserProfile) => Alert.alert(translateMessage("Block this person?", languagePreferences.uiLanguage), translateMessage("They won't appear in discovery or matching. Existing chats and calls with this person will be closed.", languagePreferences.uiLanguage), [
    { text: translateMessage("Cancel", languagePreferences.uiLanguage), style: "cancel" },
    { text: translateMessage("Block", languagePreferences.uiLanguage), style: "destructive", onPress: () => { if (!session) return; setBusy(true); blockUser(session, target.id).then(() => { setProfiles(rows => rows.filter(row => row.id !== target.id)); setScreen(screen === "chat" ? "friends" : "discover"); void refreshSocial(); notify(`${target.nickname} has been blocked.`); }).catch(e => notify(errorText(e), true)).finally(() => setBusy(false)); } },
  ]);

  const openConversationWith = async (participant: UserProfile, existing?: ConversationSummary) => {
    if (!session || !friendsOverview?.friends.some(friend => friend.id === participant.id)) {
      notify("You can message someone after they accept your friend request.", true); return;
    }
    setBusy(true); setChatError("");
    try {
      const conversation = existing ?? conversations.find(thread => thread.participant.id === participant.id) ?? await createConversation(session, { participantId: participant.id });
      setActiveConversation(conversation); setChatMessages([]); setChatPage(1); setChatHasMore(false); setChatDraft(""); setScreen("chat");
      if (!conversations.some(thread => thread.id === conversation.id)) setConversations(rows => [conversation, ...rows]);
      await loadChatPage(conversation.id, 1);
    } catch (e) { notify(errorText(e), true); }
    finally { setBusy(false); }
  };

  const sendChatMessage = async () => {
    const body = chatDraft.trim();
    if (!session || !activeConversation || !body || chatSending) return;
    if (!friendsOverview?.friends.some(friend => friend.id === activeConversation.participant.id)) {
      setChatError("This conversation is available only while you are friends."); return;
    }
    setChatSending(true); setChatError("");
    try {
      const saved = await sendConversationMessage(session, activeConversation.id, { body });
      setChatMessages(current => mergeMessages(current, [saved]));
      setChatDraft("");
      setConversations(rows => rows.map(thread => thread.id === activeConversation.id ? { ...thread, lastMessage: saved, updatedAt: saved.createdAt } : thread).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)));
    } catch (e) { setChatError(errorText(e)); }
    finally { setChatSending(false); }
  };

  const createRoom = async (adultFlirtConsent = false, radio?: {title:string;language:string;interestIds:string[]}): Promise<"created"|"conflict"|"failed"> => {
    if (!session || creatingRoomRef.current || roomActionBusy) return "failed";
    if (callRef.current && ["ACTIVE","QUEUED","RINGING"].includes(callRef.current.status)) { notify("End the current call before entering a live room.",true); return "failed"; }
    const title = (radio?.title ?? roomTitle).trim(); const language = (radio?.language ?? roomLanguage).trim();
    if (radio ? !validRadioRoomTitle(title) : title.length < 3 || title.length > 60) { setRoomsError("Room title must be 3–60 characters."); return "failed"; }
    if (!language || (radio ? Array.from(language).length < 2 || Array.from(language).length > 32 : language.length > 40)) { setRoomsError("Enter a language (up to 40 characters)."); return "failed"; }
    if (selectedRoomCategory === "FLIRT_LOUNGE_18_PLUS" && !adultFlirtConsent) {
      Alert.alert("Flirt Room · 18+", "Joining this room requires an account date of birth showing you are 18 or older. It is audio-first and must stay respectful.", [
        { text: "Cancel", style: "cancel" },
        { text: "I am 18+ · Continue", onPress: () => void createRoom(true) },
      ]);
      return "failed";
    }
    creatingRoomRef.current = true; setRoomActionBusy(true); setRoomsError("");
    try {
      const created = await createLiveRoom(session, { title, language, category: radio ? "RADIO" : selectedRoomCategory,...(radio?{interestIds:radio.interestIds}:{}), ...(selectedRoomCategory === "FLIRT_LOUNGE_18_PLUS" ? { adultFlirtConsent: true } : {}) });
      if (sessionRef.current?.user.id !== session.user.id) return "failed";
      roomReturnRef.current=radio?"rooms":"flirt-rooms"; setActiveRoom(created); setRoomTitle(""); if(radio)setRadioRefresh(value=>value+1); if (selectedRoomCategory === "RADIO") setRoomCreateOpen(false); setScreen("room"); void refreshRooms(); return "created";
    } catch (e) { if (sessionRef.current?.user.id === session.user.id) setRoomsError(errorText(e)); return e instanceof ApiRequestError && e.code === "ROOM_ALREADY_LIVE" ? "conflict" : "failed"; }
    finally { creatingRoomRef.current = false; setRoomActionBusy(false); }
  };
  const joinRoom = async (adultFlirtConsent = false) => {
    if (callRef.current && ["ACTIVE","QUEUED","RINGING"].includes(callRef.current.status)) { notify("End the current call before entering a live room.",true); return; }
    if (!session || !activeRoom) return;
    if (activeRoom.category === "FLIRT_LOUNGE_18_PLUS" && !adultFlirtConsent) {
      Alert.alert("Flirt Room · 18+", "Your account date of birth must show that you are 18 or older. This room is audio-first, and video is unavailable until mutual-consent video is supported.", [
        { text: "Cancel", style: "cancel" },
        { text: "I am 18+ · Join", onPress: () => void joinRoom(true) },
      ]);
      return;
    }
    setRoomActionBusy(true); setRoomsError("");
    try { setActiveRoom(activeRoom.category === "FLIRT_LOUNGE_18_PLUS" ? await joinLiveRoomWithConsent(session, activeRoom.id, true) : await joinLiveRoom(session, activeRoom.id)); void refreshRooms(); }
    catch (e) { setRoomsError(errorText(e)); }
    finally { setRoomActionBusy(false); }
  };
  const leaveRoom = async () => {
    if (!session || !activeRoom) return;
    setRoomActionBusy(true); setRoomsError("");
    try { await leaveLiveRoom(session, activeRoom.id); setActiveRoom(null); setScreen(roomReturnRef.current); void refreshRooms(); }
    catch (e) { setRoomsError(errorText(e)); }
    finally { setRoomActionBusy(false); }
  };
  const promoteRoomListener = async (userId: string) => {
    if (!session || !activeRoom) return;
    setRoomActionBusy(true); setRoomsError("");
    try { setActiveRoom(await promoteLiveRoomSpeaker(session, activeRoom.id, userId)); }
    catch (e) { setRoomsError(errorText(e)); }
    finally { setRoomActionBusy(false); }
  };
  const revokeRadioRoomSpeaker = async (userId: string) => {
    if (!session || !activeRoom || activeRoom.category !== "RADIO" || activeRoom.status !== "LIVE" || activeRoom.host.id !== session.user.id || roomActionBusy) return;
    setRoomActionBusy(true); setRoomsError("");
    try { setActiveRoom(await revokeLiveRoomSpeaker(session, activeRoom.id, userId)); }
    catch (e) { setRoomsError(errorText(e)); }
    finally { setRoomActionBusy(false); }
  };
  const endRoom = async () => {
    if (!session || !activeRoom) return;
    setRoomActionBusy(true); setRoomsError("");
    try { setActiveRoom(await endLiveRoom(session, activeRoom.id)); void refreshRooms(); }
    catch (e) { setRoomsError(errorText(e)); }
    finally { setRoomActionBusy(false); }
  };
  const openRoom = async (room: LiveRoomSummary) => {
    if (!session) return;
    if (callRef.current && ["ACTIVE","QUEUED","RINGING"].includes(callRef.current.status)) { notify("End the current call before entering a live room.",true); return; }
    roomReturnRef.current=screen; const request=++roomOpenRequestRef.current;
    setRoomsError(""); setActiveRoom(null); setActiveRoomMediaMode(room.mediaMode ?? "AUDIO"); setScreen("room");
    try { const detail=await getLiveRoom(session, room.id); if(request===roomOpenRequestRef.current&&sessionRef.current?.accessToken===session.accessToken)setActiveRoom(detail); }
    catch (e) { if(request===roomOpenRequestRef.current&&sessionRef.current?.accessToken===session.accessToken)setRoomsError(errorText(e)); }
  };

  const resetAuthForm = useCallback(() => {
    setPhone("");
    setOtp("");
    setPending(null);
    setQaCredentialMode(false);
    setAgeOK(false);
    setTermsOK(false);
    setPrivacyOK(false);
    setRegionCode(getDeviceRegionCode());
    setLegalDocument(null);
    setMessage("");
    setError(false);
  }, []);

  useEffect(() => subscribeSessionInvalidated(() => {
    const userId = sessionRef.current?.user.id;
    if (userId) void clearPendingSpinClaim(SecureStore, userId).catch(() => undefined);
    resetAuthForm();
    sessionRef.current = null; setSession(null);
    callRecoveryRequestRef.current += 1; callRef.current = null; setCall(null);
    setScreen("welcome");
    onAccountCleared();
  }), [onAccountCleared, resetAuthForm]);

  const logout = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const userId = session?.user.id;
      await clearSession();
      if (userId) await clearPendingSpinClaim(SecureStore, userId).catch(() => undefined);
      resetAuthForm();
      sessionRef.current = null; setSession(null);
      callRecoveryRequestRef.current += 1; callRef.current = null; setCall(null);
      setScreen("welcome");
      onAccountCleared();
    } catch {
      notify("Could not sign out. Please try again.", true);
    } finally {
      setBusy(false);
    }
  };

  const welcome = <WelcomeScreen onGetStarted={() => { resetAuthForm(); setScreen("auth"); }} onAbout={() => setScreen("about")} onLegal={setLegalDocument} startupError={startupError} retryingStartup={retryingStartup} onRetryStartup={() => { void retryStartup(); }} />;

  const about = <AboutUOkay onBack={goBackFromAbout} />;

  const auth = <LoginScreen
    regionCode={regionCode}
    onSelectCountry={country => setRegionCode(country.regionCode)}
    phone={phone}
    onPhoneChange={value => { setPhone(value); if (error) setMessage(""); }}
    ageConfirmed={ageOK}
    onAgeConfirmedChange={setAgeOK}
    termsAccepted={termsOK}
    onTermsAcceptedChange={setTermsOK}
    privacyAccepted={privacyOK}
    onPrivacyAcceptedChange={setPrivacyOK}
    onBack={() => setScreen("welcome")}
    onOpenLegal={setLegalDocument}
    onRequestOtp={() => { void requestCode(); }}
    loading={busy}
    requestError={error ? message : ""}
  />;

  const verify = <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}><ScrollView contentContainerStyle={[s.form, wide && { maxWidth: 550, alignSelf: "center" }]} keyboardShouldPersistTaps="handled">
    <Pressable accessibilityRole="button" accessibilityLabel="Change number" onPress={() => { setOtp(""); setScreen("auth"); }} style={s.back}><Ionicons name="chevron-back" size={24} color={colors.textPrimary} /></Pressable><Brand /><Text style={s.eyebrow}>PHONE VERIFICATION</Text><Text style={s.title}>{qaCredentialMode ? "Enter verification code" : "Enter the OTP received"}</Text><Text style={s.body}>{qaCredentialMode ? "Enter the verification code provided for this sign-in." : `Enter the 6-digit code sent to ${pending?.phoneNumber}.`}</Text>
    <Card><Field label={qaCredentialMode ? "Verification code" : "6-digit verification code"} value={otp} onChangeText={value => setOtp(qaCredentialMode ? value.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 43) : value.replace(/\D/g, "").slice(0, 6))} placeholder={qaCredentialMode ? "Enter verification code" : "Enter 6-digit code"} keyboardType={qaCredentialMode ? "default" : "numeric"} />{qaCredentialMode ? <Notice text="No text message is sent for this sign-in method." /> : null}{message ? <Notice text={message} error={error} /> : null}<Button label="Verify and continue" icon="checkmark" onPress={() => void verifyCode()} loading={busy} /></Card>
  </ScrollView></KeyboardAvoidingView>;

  const onboarding = session ? <OnboardingFlow
    session={session}
    initialProfile={session.user}
    onBack={() => void logout()}
    onChoosePhoto={() => void chooseProfilePhoto()}
    photoUri={avatarUrl}
    onComplete={(user) => {
      setSession({ ...session, user });
      setFullName(user.fullName ?? ""); setName(user.nickname); setAvatarUrl(user.avatarUrl); setBio(user.bio ?? "");
      setScreen("home");
      notify("Your profile is ready. Welcome to UOkay!");
      // Explicitly completing opted-in onboarding may request location after navigation.
      // Do not await permission or location; neither can delay Home.
      if (user.autoLocationEnabled) {
        const target = { ...session, user };
        void refreshForegroundApproximateLocation(target, user, true)
          .then(profile => applyApproximateLocationResult(target, profile)).catch(() => undefined);
      }
    }}
  /> : welcome;

  const canonicalProfiles = profiles.map(profile => withCanonicalPeerPresence(profile, favouritesState));
  const homeProfiles = [...new Map([...canonicalProfiles, ...offlineProfiles].map(profile => [profile.id, profile])).values()]
    .sort((left, right) => presencePriority[left.presence] - presencePriority[right.presence]);
  const homeCarouselWidth = Math.max(0, Math.min(width, maxWidth) - 36);
  const homeCardWidth = Math.min(homeCarouselWidth || 160, Math.max(160, Math.min(180, homeCarouselWidth * 0.47)));
  const homeSnapInterval = homeCardWidth + 12;
  const homeSidePadding = Math.max(0, (homeCarouselWidth - homeCardWidth) / 2);
  const compactHomeHeader = width < 520;
  const homeCoinMetrics = getUCoinHeaderMetrics(demoBalance, balanceLoading, balanceError, compactHomeHeader, fontScale);
  const homeHeaderLayout = getHomeCoinHeaderLayout(Math.max(0, Math.min(width, maxWidth) - 36), homeCoinMetrics.badgeWidth, compactHomeHeader);
  const homePageDotStart = Math.max(0, Math.min(homeActiveIndex - 2, homeProfiles.length - 5));
  const homeVisibleDots = homeProfiles.slice(homePageDotStart, homePageDotStart + 5);
  const homeAvailableCount = homeProfiles.filter(profile => profile.presence === "AVAILABLE").length;
  useEffect(() => {
    if (homeProfiles.length === 0) {
      if (homeActiveIndex !== 0) setHomeActiveIndex(0);
      homeScrollX.setValue(0);
      return;
    }
    const boundedIndex = Math.min(homeActiveIndex, homeProfiles.length - 1);
    if (boundedIndex !== homeActiveIndex) {
      setHomeActiveIndex(boundedIndex);
      homeCarouselRef.current?.scrollToOffset({ offset: boundedIndex * homeSnapInterval, animated: false });
    }
  }, [homeProfiles.length, homeActiveIndex, homeSnapInterval, homeScrollX]);
  const preferredLanguage = session?.user.languages[0]?.trim();
  const homeLanguageContext = preferredLanguage && homeProfiles.length > 0 && homeProfiles.every(profile => profile.languages.some(language => language.toLocaleLowerCase() === preferredLanguage.toLocaleLowerCase()))
    ? `People who speak ${preferredLanguage}`
    : homeAvailableCount > 0 ? "People available now" : homeProfiles.length > 0 ? "Discover people" : "Discover people who share your interests";
  const spinBannerSubtitle = spinLoading && !spinStatus ? "Checking reward availability…" : spinError && !spinStatus ? "Rewards temporarily unavailable" : spinStatus?.eligible ? "Your free spin is ready" : spinStatus?.nextSpinAt ? `Next spin in ${spinCountdown(spinStatus.nextSpinAt, spinNow)}` : spinStatus ? "No spin available right now" : "Open rewards and check availability";
  const spinBannerActionLabel = spinStatus?.eligible ? "Spin Now" : "View";
  const roomCategories: { id: RoomCategory | "SPOTLIGHT"; title: string; tint: string; artwork?: number; icon: keyof typeof Ionicons.glyphMap }[] = [
    { id: "CONNECT_ROOMS", title: "Connect Rooms", tint: roomCategorySurfaces.connect, artwork: require("./assets/rooms/connect-rooms.jpg"), icon: "people" },
    { id: "MAKING_FRIENDS", title: "Making Friends", tint: roomCategorySurfaces.friends, artwork: require("./assets/rooms/making-friends.jpg"), icon: "heart" },
    { id: "CELEBRITY_LIVE", title: "Celebrity Connect", tint: roomCategorySurfaces.celebrity, artwork: require("./assets/rooms/celebrity-connect.jpg"), icon: "trophy" },
    { id: "RADIO", title: "Live Audio", tint: colors.blueSurface, artwork: require("./assets/rooms/live-radio.jpg"), icon: "radio" },
    { id: "FLIRT_LOUNGE_18_PLUS", title: "Flirt Room · 18+", tint: colors.pinkSurface, icon: "heart" },
    { id: "SPOTLIGHT", title: "Spotlight", tint: colors.lavenderSurface, icon: "sparkles" },
  ];
  const returnableCall = call && ["QUEUED", "RINGING", "ACTIVE"].includes(call.status);
  const home = <ScrollView testID="home-screen" contentContainerStyle={[s.homePage, centered]} showsVerticalScrollIndicator={false}>
    <View style={[s.homeTopbar, homeHeaderLayout.stacked && homeHeaderStyles.stacked]}>
      <View style={[homeHeaderStyles.sideSlot, { width: homeHeaderLayout.leftWidth }]}>
        <Pressable testID="home-profile-navigation" accessibilityRole="button" accessibilityLabel="Open profile" onPress={openProfile} style={s.homeIdentity}><View style={homeHeaderStyles.avatarRim}><Avatar profile={session?.user} size={48} onlineDotSize={14} /></View></Pressable>
      </View>
      <View pointerEvents="none" style={homeHeaderStyles.logoSlot}><UOkayLogo width={homeHeaderLayout.logoWidth} height={46} /></View>
      <View style={[homeHeaderStyles.rightSlot, homeHeaderLayout.stacked && homeHeaderStyles.stackedRight]}>
        <View style={[homeHeaderStyles.actions, { gap: homeHeaderLayout.actionsGap }]}>
          <UCoinHeaderBadge testID="home-open-wallet" balance={demoBalance} balanceLoading={balanceLoading} balanceError={balanceError} compact={compactHomeHeader} onOpenWallet={openWallet} onRetryBalance={() => void loadDemoBalance()} />
          <Pressable testID="home-open-updates" accessibilityRole="button" accessibilityLabel="Updates" hitSlop={compactHomeHeader ? 6 : 0} onPress={() => setScreen("notifications")} style={[homeHeaderStyles.settings, compactHomeHeader && homeHeaderStyles.compactSettings]}><Ionicons name="notifications-outline" size={compactHomeHeader ? 21 : 22} color={colors.textPrimary} /></Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="Settings" hitSlop={compactHomeHeader ? 6 : 0} onPress={openSettings} style={[homeHeaderStyles.settings, compactHomeHeader && homeHeaderStyles.compactSettings]}><Ionicons name="settings-outline" size={compactHomeHeader ? 21 : 22} color={colors.textPrimary} /></Pressable>
        </View>
      </View>
    </View>
    <HomeSpinBanner subtitle={spinBannerSubtitle} actionLabel={spinBannerActionLabel} onOpen={() => { setSpinStage("intro"); setScreen("spin"); }} />
    {returnableCall ? <Pressable accessibilityRole="button" onPress={() => { if (session) void reconcileCurrentCall(session, true); }} style={homeCallStyles.returnCall}><Ionicons name="call-outline" size={17} color={colors.white} /><Text style={homeCallStyles.returnCallText}>{callRecoveryLoading ? "Checking your call…" : "Return to Call"}</Text><Ionicons name="chevron-forward" size={17} color={colors.white} /></Pressable> : callRecoveryError ? <Pressable accessibilityRole="button" onPress={() => { if (session) void reconcileCurrentCall(session); }} style={homeCallStyles.callRecovery}><Ionicons name="refresh-outline" size={16} color={colors.secondary} /><Text style={s.small}>Could not verify your call. Tap to retry.</Text></Pressable> : null}
    <View style={s.sectionHeading}><View><Text style={s.sectionTitle}>UOkay Connect</Text><Text style={s.small}>{homeLanguageContext}</Text></View><Pressable testID="home-random-call" accessibilityRole="button" disabled={busy} onPress={selectRandomCallType} style={[s.randomButton, busy && s.disabled]}><Ionicons name="shuffle-outline" size={15} color={colors.primary} /><Text style={s.randomButtonLabel}>Random</Text></Pressable></View>
    {profilesLoading && homeProfiles.length === 0 ? <Loading label="Finding people to connect with…" /> : null}
    {!profilesLoading && homeProfiles.length === 0 ? <View style={s.homeEmpty}><Ionicons name={profilesError ? "cloud-offline-outline" : "people-outline"} size={22} color={colors.primary} /><View style={{ flex: 1, minWidth: 0 }}><Text style={s.profileName}>{profilesError ? "Discovery unavailable" : "No profiles to show yet"}</Text><Text style={s.small}>{profilesError ? profilesError : "Try again later or explore more people."}</Text></View><Pressable accessibilityRole="button" accessibilityLabel="Retry discovery" onPress={() => void loadProfiles({})} style={s.homeEmptyAction}><Ionicons name="refresh-outline" size={16} color={colors.primary} /></Pressable><Pressable accessibilityRole="button" accessibilityLabel="Open Connect" onPress={() => setScreen("discover")} style={s.homeEmptyAction}><Ionicons name="chevron-forward" size={18} color={colors.primary} /></Pressable></View> : null}
    {homeProfiles.length > 0 ? <Animated.FlatList
      ref={homeCarouselRef}
      horizontal
      data={homeProfiles}
      keyExtractor={profile => profile.id}
      renderItem={({ item: profile, index }) => <HomeProfileCard profile={profile} callerModes={randomCallModes} index={index} scrollX={homeScrollX} snapInterval={homeSnapInterval} width={homeCardWidth} busy={busy} onOpen={() => openPerson(profile,"home")} onCall={mode => void callProfile(profile, mode)} />}
      ItemSeparatorComponent={() => <View style={{ width: 12 }} />}
      contentInsetAdjustmentBehavior="never"
      automaticallyAdjustContentInsets={false}
      contentContainerStyle={homeCarouselStyles.content}
      getItemLayout={(_, index) => ({ length: homeSnapInterval, offset: homeSnapInterval * index, index })}
      onScroll={Animated.event([{ nativeEvent: { contentOffset: { x: homeScrollX } } }], { useNativeDriver: false })}
      onMomentumScrollEnd={event => setHomeActiveIndex(Math.max(0, Math.min(homeProfiles.length - 1, Math.round(event.nativeEvent.contentOffset.x / homeSnapInterval))))}
      scrollEventThrottle={16}
      snapToInterval={homeSnapInterval}
      snapToAlignment="start"
      decelerationRate="fast"
      initialNumToRender={4}
      maxToRenderPerBatch={6}
      windowSize={5}
      showsHorizontalScrollIndicator={false}
      style={homeCarouselStyles.list}
    /> : null}
    {homeProfiles.length > 1 ? <View accessibilityLabel={`Profile ${homeActiveIndex + 1} of ${homeProfiles.length}`} style={homeCarouselStyles.dots}>{homeVisibleDots.map((profile, index) => { const absoluteIndex = homePageDotStart + index; const active = absoluteIndex === homeActiveIndex; return <Pressable key={profile.id} accessibilityRole="button" accessibilityLabel={`Show profile ${absoluteIndex + 1}`} onPress={() => homeCarouselRef.current?.scrollToOffset({ offset: absoluteIndex * homeSnapInterval, animated: true })} style={[homeCarouselStyles.dot, active && homeCarouselStyles.activeDot]} />; })}</View> : null}
    <View style={s.sectionHeading}><Text style={s.sectionTitle}>Explore Rooms</Text></View>
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={homeRoomStyles.carousel}>
      {roomCategories.map(category => <Pressable key={category.id} accessibilityRole="button" accessibilityLabel={`Open ${category.title}`} onPress={() => {
        if (category.id === "MAKING_FRIENDS") { setScreen("discover"); return; }
        if (category.id === "RADIO") { setScreen("rooms"); return; }
        if (category.id === "FLIRT_LOUNGE_18_PLUS") { setLiveRooms([]); setSelectedRoomCategory(category.id); setRoomCreateOpen(false); setRoomsError(""); setScreen("flirt-rooms"); return; }
        if (category.id === "CELEBRITY_LIVE") { setScreen("creator-connect"); return; }
        if (category.id === "SPOTLIGHT") { setScreen("spotlight"); return; }
        setLiveRooms([]); setRoomsError(""); setSelectedRoomCategory(category.id); setConnectRoomLanguage("all"); setScreen("room-category");
      }} style={homeRoomStyles.card}>{category.id === "FLIRT_LOUNGE_18_PLUS" || category.id === "SPOTLIGHT" ? <RoomFeatureArtwork kind={category.id === "FLIRT_LOUNGE_18_PLUS" ? "flirt" : "spotlight"} style={homeRoomStyles.artwork} /> : category.artwork ? <Image source={category.artwork} resizeMode="cover" style={homeRoomStyles.artwork} /> : <View style={[homeRoomStyles.artwork, homeRoomStyles.artworkFallback, { backgroundColor: category.tint }]}><Ionicons name={category.icon} size={37} color={colors.primaryButton} /></View>}<View style={[homeRoomStyles.titlePanel, { backgroundColor: category.tint }]}><Text numberOfLines={2} style={homeRoomStyles.title}>{category.title}</Text></View></Pressable>)}
    </ScrollView>
    {session ? <HomeFavouritesRail sessionUserId={session.user.id} snapshot={favouritesState} caller={session.user} active={screen === "home" && appIsForeground} callAvailable={session.user.presence === "AVAILABLE" && session.user.online && !busy && matchingMode === null && !returnableCall} featured={homeCreators.find(profile=>profile.featuredCelebrity === true)} onViewAll={openFavouritesFromPush} onRetry={() => void favouritesStore.load(session)} onOpenProfile={profile => { if (sessionRef.current?.user.id !== session.user.id) return; openPerson(profile,"home",profile.featuredCelebrity !== true); }} /> : null}
    {homeCreators.length ? <>
      <View style={s.sectionHeading}><Text style={s.sectionTitle}>Celebrity Connect</Text></View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={homeCreatorStyles.carousel}>
        {homeCreators.map(creator => {
          const status = creator.presence === "AVAILABLE" ? "Online" : creator.presence === "BUSY" ? "Busy" : creator.presence === "DO_NOT_DISTURB" ? "Do not disturb" : creator.presence === "AWAY" ? "Away" : creator.presence === "OFFLINE" ? "Offline" : "Status unavailable";
          return <Pressable key={creator.id} accessibilityRole="button" accessibilityLabel={`Open approved creator ${creator.displayName}, ${status}`} onPress={() => setScreen("creator-connect")} style={homeCreatorStyles.card}>
            <View style={homeCreatorStyles.creatorIdentity}><Avatar profile={creator} size={46} /><View style={homeCreatorStyles.creatorCopy}><Text translateContent={false} numberOfLines={1} style={homeCreatorStyles.creatorName}>{creator.displayName}</Text><Text style={creator.presence === "AVAILABLE" ? homeCreatorStyles.creatorOnline : homeCreatorStyles.creatorStatus}>{status}</Text></View></View>
            {creator.languages.length ? <Text numberOfLines={1} style={homeCreatorStyles.sampleTag}>{creator.languages.slice(0, 2).join(" · ")}</Text> : null}
            <Text style={homeCreatorStyles.creatorAction}>View creator</Text>
          </Pressable>;
        })}
      </ScrollView>
    </> : null}
  </ScrollView>;

  const discover = session ? <ConnectScreen
    session={session}
    appliedFilters={appliedDiscoveryFilters}
    onApplyFilters={filters => { if(validDiscoverySelection(filters)){setAppliedDiscoveryFilters(filters); void loadProfiles(filters);} }}
    onOpenOwnProfile={openProfile}
    profiles={canonicalProfiles}
    loading={profilesLoading}
    loadingMore={profilesLoadingMore}
    hasMore={profilesHasMore}
    error={profilesError}
    balance={demoBalance}
    balanceLoading={balanceLoading}
    balanceError={balanceError}
    compactCoinHeader={compactHomeHeader}
    onRetryBalance={() => void loadDemoBalance()}
    matchingMode={matchingMode}
    callBusy={busy}
    enabledMatchModes={randomCallModes}
    notice={message}
    noticeError={error}
    favouriteIds={favouritesState.favouriteIds}
    onToggleFavourite={profile => { void toggleConnectFavourite(profile); }}
    onRefresh={() => void loadProfiles(appliedDiscoveryFilters)}
    onLoadMore={() => void loadMoreProfiles(appliedDiscoveryFilters)}
    onOpenWallet={openWallet}
    onOpenProfile={profile => openPerson(profile,"discover")}
    onCall={(profile, mode) => void callProfile(profile, mode)}
    onMatch={mode => void match(mode)}
    onCancelMatch={cancelMatching}
    onOpenWaitingRoom={() => setWaitingSheetOwner(session.user.id)}
    registerInlineBack={registerConnectInlineBack}
  /> : welcome;

  const blockFromSessions = (target: UserProfile) => new Promise<boolean>(resolve => Alert.alert(
    translateMessage("Block this person?", languagePreferences.uiLanguage),
    translateMessage("Blocking prevents future calls and interactions. This person will be removed from your favourites.", languagePreferences.uiLanguage),
    [
      { text: translateMessage("Cancel", languagePreferences.uiLanguage), style: "cancel", onPress: () => resolve(false) },
      { text: translateMessage("Block", languagePreferences.uiLanguage), style: "destructive", onPress: () => {
        if (!session) { resolve(false); return; }
        setBusy(true);
        blockUser(session, target.id)
          .then(() => { setProfiles(rows => rows.filter(row => row.id !== target.id)); void refreshBlockedAccounts(); notify(`${target.nickname} has been blocked.`); resolve(true); })
          .catch(e => { notify(errorText(e), true); resolve(false); })
          .finally(() => setBusy(false));
      } },
    ],
  ));
  const historyPage = session ? <SessionsScreen session={session} balance={demoBalance} balanceLoading={balanceLoading} onWallet={openWallet} initialTab={sessionsInitialTab} onTabChange={setSessionsInitialTab}
    onCall={(profile, mode) => { const userId = session.user.id; setSessionCallError(null); void callProfile(profile, mode, text => { if (sessionRef.current?.user.id === userId) setSessionCallError({ userId, text }); }); }}
    callStartError={sessionCallError?.userId === session.user.id ? sessionCallError.text : ""}
    onDismissCallError={() => setSessionCallError(null)}
    onProfile={profile => openPerson(profile,"history",sessionsInitialTab==="favourites")}
    onReport={startReport}
    onBlock={blockFromSessions}
    active={screen === "history" && appIsForeground}
    callBusy={busy || matchingMode !== null || Boolean(call && ["QUEUED","RINGING","ACTIVE"].includes(call.status))}
  /> : welcome;

  const spinPage = <SpinWinScreen
    session={session}
    onAddCoins={openWallet}
    status={spinStatus}
    receipt={spinReceipt}
    stage={spinStage}
    loading={spinLoading}
    submitting={spinSubmitting}
    pendingRegular={Boolean(spinClaimKeyRef.current)}
    error={spinError}
    now={spinNow}
    onStage={setSpinStage}
    onSpin={(source) => void claimSpin(source)}
    onAnimationComplete={clearSpinAnimation}
    onBack={() => setScreen("home")}
    onHistory={() => setScreen("spin-history")}
    onRules={() => setScreen("spin-rules")}
    onRetry={() => void loadSpinStatus()}
  />;

  const spinHistoryPage = <SpinHistoryScreen items={spinHistory} loading={spinHistoryLoading} balance={spinStatus?.balance} hasMore={spinHistoryHasMore} loadingMore={spinHistoryLoadingMore} onLoadMore={() => void loadMoreSpinHistory()} error={spinHistoryError} onRefresh={() => void loadSpinHistory()} onRetry={() => void loadSpinHistory()} onBack={() => setScreen("spin")} onRules={() => setScreen("spin-rules")} />;
  const spinRulesPage = <SpinRulesScreen status={spinStatus} onBack={() => setScreen("spin")} />;

  const acceptedIds = new Set((friendsOverview?.friends ?? []).map(friend => friend.id));
  const acceptedConversations = conversations.filter(thread => acceptedIds.has(thread.participant.id));
  const momentPermittedProfiles = profiles.filter(profile => !momentBlockedCreatorIds.has(profile.id) && !blockedAccounts.some(blocked => blocked.id === profile.id));
  const friendsAndChatsContent = <View testID="friends-and-chats-section" style={{ width: "100%", gap: 14, paddingTop: 16, borderTopWidth: 1, borderColor: colors.border }}>
    <View style={s.rowBetween}><View style={{ flex: 1 }}><Text style={s.eyebrow}>YOUR PEOPLE</Text><Text style={s.sectionTitle}>Friends & chats</Text></View><Pressable accessibilityRole="button" accessibilityLabel="Refresh friends and chats" onPress={() => void refreshSocial()} style={s.iconButton}><Ionicons name="refresh-outline" size={20} color={colors.primaryButton} /></Pressable></View>
    <Text style={s.body}>Text chats are available after both people accept a friend request.</Text>
    <Card><View style={s.rowBetween}><View style={{ flex: 1 }}><Text style={s.eyebrow}>MEET TOGETHER</Text><Text style={s.sectionTitle}>Friend-making rooms</Text><Text style={s.small}>Browse local group conversations and join as a listener. Audio and video are not connected in this build.</Text></View><Ionicons name="people-circle-outline" size={28} color={colors.primaryButton} /></View><Button label="Browse group rooms" icon="chatbubbles-outline" variant="outline" onPress={() => setScreen("rooms")} /></Card>
    {socialError ? <Notice text={socialError} error /> : null}
    {socialLoading && !friendsOverview ? <Loading label="Loading friends and conversations…" /> : null}
    {!socialLoading && socialError && !friendsOverview ? <Button label="Try again" icon="refresh-outline" variant="outline" onPress={() => void refreshSocial()} /> : null}
    {friendsOverview ? <>
      <Text style={s.sectionTitle}>Your friends</Text>
      {friendsOverview.friends.length === 0 ? <Card><Text style={s.body}>No private chat connections yet. Visit Connect to follow people.</Text><Button label="Find people" icon="compass-outline" variant="outline" onPress={() => setScreen("discover")} /></Card> : null}
      {friendsOverview.friends.map(friend => <Card key={friend.id} style={s.socialCard}><Avatar profile={friend} size={50} /><View style={{ flex: 1 }}><Text translateContent={false} style={s.profileName}>{friend.nickname}</Text><Text style={s.small}>{profilePresenceCopy(friend)}</Text></View><Button label="Open chat" icon="chatbubble-ellipses-outline" onPress={() => void openConversationWith(friend)} loading={busy} /></Card>)}
      <Text style={s.sectionTitle}>Recent chats</Text>
      {acceptedConversations.length === 0 ? <Text style={s.small}>Your text conversations will appear here.</Text> : null}
      {acceptedConversations.map(thread => <Pressable key={thread.id} accessibilityRole="button" accessibilityLabel={`Open chat with ${thread.participant.nickname}`} onPress={() => void openConversationWith(thread.participant, thread)} style={s.profileCard}><Avatar profile={thread.participant} size={48} /><View style={{ flex: 1, gap: 4 }}><Text translateContent={false} style={s.profileName}>{thread.participant.nickname}</Text><Text translateContent={!thread.lastMessage} numberOfLines={1} style={s.small}>{thread.lastMessage?.body ?? "No messages yet"}</Text></View><Ionicons name="chevron-forward" size={19} color={colors.textMuted} /></Pressable>)}
    </> : null}
    </View>;
  const onFeedBlocked = (creatorId: string) => {
    setMomentBlockedCreatorIds(current => new Set(current).add(creatorId));
    setProfiles(current => current.filter(profile => profile.id !== creatorId));
    setOfflineProfiles(current => current.filter(profile => profile.id !== creatorId));
    setNearbyDiscovery(current => current ? { ...current, matches: current.matches.filter(match => match.profile.id !== creatorId), languageFallback: current.languageFallback.filter(profile => profile.id !== creatorId) } : current);
    void refreshBlockedAccounts();
    void refreshNearbyDiscovery();
  };
  const feedUnavailable = () => { setCommunityFeedAvailable(false); setMomentsAvailable(false); setUokaySection("nearby"); };
  const friendsPage = <View style={[s.page, centered, { flex: 1, minHeight: 0 }]}>
    <NearbyFriendsScreen
      activeSection={uokaySection}
      revealSession={screen === "friends" && appIsForeground ? session : null}
      momentsAvailable={momentsAvailable}
      momentsContent={session && uokaySection === "moments" && momentsAvailable ? communityFeedAvailable ? <CommunityFeedScreen key={session.user.id} session={session} onBlocked={onFeedBlocked} onUnavailable={feedUnavailable} onFindPeople={() => setScreen("discover")} /> : <MomentsScreen
        key={`${session.user.id}:${blockedAccounts.map(account => account.id).sort().join(",")}:${[...momentBlockedCreatorIds].sort().join(",")}`}
        session={session}
        profiles={momentPermittedProfiles}
        onCall={(profile, mode) => void callProfile(profile, mode)}
        onBlocked={onFeedBlocked}
        onUnavailable={feedUnavailable}
      /> : null}
      legacyContent={friendsAndChatsContent}
      callerModes={randomCallModes}
      availableLanguages={session?.user.languages ?? []}
      availableTopics={session?.user.interests ?? []}
      selectedFilters={nearbyFilters}
      onFiltersChange={filters => { setNearbyFilters(filters); void refreshNearbyDiscovery(filters); }}
      response={nearbyDiscovery}
      loading={nearbyDiscoveryLoading}
      error={nearbyDiscoveryError}
      balance={demoBalance}
      balanceLoading={balanceLoading}
      balanceError={balanceError}
      compactCoinHeader={compactHomeHeader}
      onRetryBalance={() => void loadDemoBalance()}
      onRefresh={() => void refreshNearbyDiscovery()}
      onSelectSection={setUokaySection}
      onLocationSettings={() => openProfileRoute("location")}
      onWallet={openWallet}
      onProfile={profile => openPerson(profile,"friends")}
      onCall={(profile, mode) => void callProfile(profile, mode)}
    />
  </View>;

  const chooseRoomLanguage = (language: string) => {
    setSelectedRoomLanguageFilter(language); setAppliedRoomLanguageFilter(language);
    if (!session) return;
    setRoomsLoading(true); setRoomsError("");
    void getLiveRooms(session, language === "all" ? undefined : language, selectedRoomCategory).then(setLiveRooms).catch(cause => setRoomsError(errorText(cause))).finally(() => setRoomsLoading(false));
  };
  useEffect(()=>{
    if(!session||screen!=="rooms")return;
    let active=true;const target=session;
    setOwnedRoomSnapshot(null);
    void getCurrentHostedRoom(target).catch(()=>getLiveRooms(target).then(rooms=>rooms.find(room=>room.host.id===target.user.id&&room.status==="LIVE")??null)).then(room=>{if(active)setOwnedRoomSnapshot({userId:target.user.id,room});}).catch(()=>undefined);
    return()=>{active=false;};
  },[session?.user.id,screen,radioRefresh]);
  const radioCreateOpen = roomCreateOpen && selectedRoomCategory === "RADIO";
  const roomsPage = <ScrollView testID="group-live-room-screen" contentContainerStyle={[referenceScreenStyles.groupPage, centered]} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
    <View style={referenceScreenStyles.connectTopbar}>
      <Pressable accessibilityRole="button" accessibilityLabel="Back to Home" disabled={roomActionBusy} onPress={() => { if (radioCreateOpen) { setRoomCreateOpen(false); setRoomsError(""); } else setScreen("home"); }} style={referenceScreenStyles.connectTopAction}><Ionicons name="chevron-back" size={23} color={colors.primaryButton} /></Pressable>
      <View style={referenceScreenStyles.connectTopLogo}><UOkayLogo width={compactHomeHeader ? 58 : 94} height={42} /></View>
      <Pressable testID="group-radio-create" accessibilityRole="button" accessibilityLabel={ownedRadioRoom ? "Edit your room" : "Create a live room"} accessibilityState={{ disabled: !session || roomActionBusy, expanded: radioCreateOpen }} disabled={!session || roomActionBusy} onPress={() => { setSelectedRoomCategory("RADIO"); setRoomCreateOpen(!radioCreateOpen); setRoomsError(""); }} style={referenceScreenStyles.groupAddButton}><Ionicons name={ownedRadioRoom ? "create-outline" : "add"} size={18} color={colors.white} /></Pressable>
    </View>
    {session && radioCreateOpen ? <Modal transparent animationType="fade" visible onRequestClose={()=>{if(!roomActionBusy)setRoomCreateOpen(false);}}><SafeAreaView style={{flex:1,justifyContent:"center",padding:16,backgroundColor:colors.scrim}}><KeyboardAvoidingView behavior={Platform.OS==="ios"?"padding":undefined} style={{maxHeight:"94%",width:"100%",maxWidth:520,alignSelf:"center"}}><ScrollView keyboardShouldPersistTaps="handled" style={{borderRadius:20,backgroundColor:colors.surface}} contentContainerStyle={{padding:18,gap:12}}><View style={s.rowBetween}><Text accessibilityRole="header" style={s.sectionTitle}>{ownedRadioRoom?"Edit your room":"Create a live room"}</Text><Pressable accessibilityRole="button" accessibilityLabel="Close room editor" disabled={roomActionBusy} onPress={()=>{setRoomCreateOpen(false);setRadioRefresh(value=>value+1);}} style={{minWidth:48,minHeight:48,justifyContent:"center",alignItems:"center"}}><Ionicons name="close" size={22} color={colors.textPrimary}/></Pressable></View>
      <RadioRoomCreateForm key={session.user.id} session={session} busy={roomActionBusy} error={roomsError} onCreate={(title,language,interestIds)=>createRoom(false,{title,language,interestIds})} onSaved={()=>{setRoomCreateOpen(false);setRadioRefresh(value=>value+1);}} onReopen={room=>{setSelectedRoomCategory(room.category);setRoomCreateOpen(false);void openRoom(room);}}/>
    </ScrollView></KeyboardAvoidingView></SafeAreaView></Modal> : null}
    {session ? <GroupLiveRoom key={session.user.id+":"+radioRefresh} ownedRoom={ownedRadioRoom} onEdit={()=>{setSelectedRoomCategory("RADIO");setRoomCreateOpen(true);}} session={session} onOpen={room => { if (roomActionBusy) return; setSelectedRoomCategory("RADIO"); setRoomCreateOpen(false); void openRoom(room); }} /> : null}
  </ScrollView>;
  const flirtRoomsPage = session ? <FlirtRoomsScreen
    accountAge={session.user.age}
    rooms={liveRooms}
    loading={roomsLoading}
    error={roomsError}
    actionBusy={roomActionBusy}
    selectedLanguage={selectedRoomLanguageFilter}
    languages={CONVERSATION_LANGUAGE_OPTIONS}
    createOpen={roomCreateOpen}
    roomTitle={roomTitle}
    roomLanguage={roomLanguage}
    balanceBadge={<UCoinHeaderBadge testID="flirt-open-wallet" balance={demoBalance} balanceLoading={balanceLoading} balanceError={balanceError} compact={compactHomeHeader} onOpenWallet={openWallet} onRetryBalance={() => void loadDemoBalance()} />}
    onBack={() => setScreen("home")}
    onRefresh={() => void refreshRooms()}
    onSelectLanguage={chooseRoomLanguage}
    onToggleCreate={() => setRoomCreateOpen(value => !value)}
    onRoomTitle={setRoomTitle}
    onRoomLanguage={setRoomLanguage}
    onCreate={() => void createRoom()}
    onOpenRoom={room => void openRoom(room)}
  /> : welcome;
  const roomCategoryPage = session ? <ConnectRoomDirectory key={session.user.id} session={session} language={connectRoomLanguage} onLanguage={setConnectRoomLanguage} onBack={()=>setScreen("home")} onOpen={room=>void openRoom(room)} /> : welcome;

  const roomPage = <ScrollView contentContainerStyle={[s.page, centered]}>
    {activeRoom?.category !== "RADIO" && activeRoom?.category !== "CONNECT_ROOMS" ? <Pressable accessibilityRole="button" accessibilityLabel="Back to rooms" onPress={() => { roomOpenRequestRef.current++; setScreen(roomReturnRef.current); setRoomsError(""); }} style={s.back}><Ionicons name="chevron-back" size={24} color={colors.textPrimary} /></Pressable> : null}
    {roomsError ? <Notice text={roomsError} error /> : null}
    {!activeRoom ? roomsError ? <Empty icon="alert-circle-outline" title="Room unavailable" body={roomsError} action="Back to rooms" onPress={() => { setRoomsError(""); roomOpenRequestRef.current++; setScreen(roomReturnRef.current); }} /> : <Loading label="Loading room details…" /> : activeRoom.category === "RADIO" && session ? <RadioRoomDetail key={activeRoom.id+":"+session.user.id} registerInlineBack={registerRadioInlineBack} session={session} room={activeRoom} onBack={() => { setScreen("rooms"); setRoomsError(""); }} actionBusy={roomActionBusy} refreshing={roomsLoading} onJoin={() => void joinRoom()} onLeave={() => void leaveRoom()} onEnd={() => void endRoom()} onPromote={id => void promoteRoomListener(id)} onRevoke={id => void revokeRadioRoomSpeaker(id)} onRefresh={() => void refreshRoom(activeRoom.id)} onReport={startReport} /> : activeRoom.category === "CONNECT_ROOMS" && session ? <ConnectRoomDetail key={activeRoom.id+":"+session.user.id} registerInlineBack={registerRadioInlineBack} session={session} room={activeRoom} busy={roomActionBusy} refreshing={roomsLoading} onBack={()=>{roomOpenRequestRef.current++;setScreen(roomReturnRef.current);setRoomsError("");}} onJoin={()=>void joinRoom()} onLeave={()=>void leaveRoom()} onEnd={()=>void endRoom()} onRefresh={()=>void refreshRoom(activeRoom.id)} onPromote={id=>void promoteRoomListener(id)} onReport={startReport}/> : <>
      <View style={s.rowBetween}><View style={{ flex: 1 }}><Text style={s.eyebrow}>{activeRoom.provider === "LIVEKIT_LOCAL" ? activeRoom.category === "CELEBRITY_LIVE" ? `LIVE ${activeRoomMediaMode}` : "LIVE AUDIO" : "Room chat"}</Text><Text style={s.title}>{activeRoom.title}</Text></View><Text style={s.roomLive}>{activeRoom.status === "LIVE" ? activeRoom.provider === "LIVEKIT_LOCAL" ? "LIVE" : "OPEN" : "ENDED"}</Text></View>
      <Text style={s.small}>{activeRoom.language}</Text>
      {(() => {
        const me = activeRoom.participants.find(participant => participant.user.id === session?.user.id);
        const isHost = activeRoom.host.id === session?.user.id;
        const canPromote = activeRoom.category !== "CELEBRITY_LIVE" && isHost && activeRoom.status === "LIVE" && activeRoom.speakers.length < 6;
        return <>
          <Card><View style={s.rowBetween}><Text style={s.sectionTitle}>{activeRoom.category === "CELEBRITY_LIVE" ? "Live viewers" : "People in this room"}</Text><Text accessibilityLabel={activeRoom.category === "CELEBRITY_LIVE" ? `${activeRoom.viewerCount ?? activeRoom.listenerCount} live viewers` : `${activeRoom.speakers.length} speakers, ${activeRoom.listenerCount} listeners`} style={s.small}>{activeRoom.category === "CELEBRITY_LIVE" ? `${activeRoom.viewerCount ?? activeRoom.listenerCount} watching` : `${activeRoom.speakers.length} speakers · ${activeRoom.listenerCount} listeners`}</Text></View>{activeRoom.category !== "CELEBRITY_LIVE" ? <Text style={s.small}>Roles: host, speaker, listener. Up to six speakers including the host.</Text> : <Text style={s.small}>Viewer count comes from connected local LiveKit participants.</Text>}
            {activeRoom.category === "CELEBRITY_LIVE" ? null : activeRoom.participants.length === 0 ? <Text style={s.small}>No participants are currently listed.</Text> : activeRoom.participants.map(participant => <View key={participant.user.id} style={s.roomPerson}>
              <Avatar profile={participant.user} size={44} /><View style={{ flex: 1 }}><Text style={s.profileName}>{participant.user.nickname}{participant.user.id === session?.user.id ? " (you)" : ""}</Text><Text style={s.small}>{participant.role.toLowerCase()}</Text></View><Text accessibilityLabel={`${participant.role.toLowerCase()} role`} style={s.roleBadge}>{participant.role}</Text>
              {canPromote && participant.role === "LISTENER" ? <Button label="Invite to speak" icon="mic-outline" variant="outline" loading={roomActionBusy} onPress={() => void promoteRoomListener(participant.user.id)} /> : null}
            </View>)}
            {isHost && activeRoom.status === "LIVE" && activeRoom.speakers.length >= 6 ? <Text style={s.small}>Speaker capacity reached (6 of 6).</Text> : null}
          </Card>
          <Card><Text style={s.sectionTitle}>Your role</Text><Text style={s.body}>{isHost ? "Host" : me?.role?.toLowerCase() ?? "Not in this room"}</Text>
          {activeRoom.status !== "LIVE" ? <Notice text="This room has ended. You can return to the rooms list." /> : !me ? <Button label={activeRoom.category === "CELEBRITY_LIVE" ? "Join live broadcast" : "Join as listener"} icon="enter-outline" loading={roomActionBusy} onPress={() => void joinRoom()} /> : isHost ? <Button label="End room" icon="stop-circle-outline" variant="danger" loading={roomActionBusy} onPress={() => void endRoom()} /> : <Button label="Leave room" icon="exit-outline" variant="outline" loading={roomActionBusy} onPress={() => void leaveRoom()} />}
          </Card>
          {activeRoom.provider === "LIVEKIT_LOCAL" && activeRoom.status === "LIVE" && me && session ? <LiveMediaRoom session={session} roomId={activeRoom.id} initialMode={activeRoomMediaMode} /> : activeRoom.provider === "LIVEKIT_LOCAL" && activeRoom.status === "LIVE" && !me ? <Notice text="Join as a listener to connect to this live room." /> : activeRoom.provider === "LOCAL_SIMULATION" && activeRoom.status === "LIVE" ? <Notice text="Live audio and video are unavailable for this room." /> : activeRoom.status !== "LIVE" ? <Notice text="This room has ended. Live audio and video are disconnected." /> : null}
        </>;
      })()}
      {session && activeRoom.category === "CONNECT_ROOMS" ? <RoomTriviaGame session={session} roomId={activeRoom.id} isHost={activeRoom.host.id === session.user.id} isMember={activeRoom.participants.some(participant => participant.user.id === session.user.id)} roomLive={activeRoom.status === "LIVE"} /> : null}
      {session && activeRoom.category !== "CELEBRITY_LIVE" && activeRoom.category !== "RADIO" && activeRoom.category !== "FLIRT_LOUNGE_18_PLUS" ? <RoomSpeakerRequests session={session} roomId={activeRoom.id} isHost={activeRoom.host.id === session.user.id} isListener={activeRoom.participants.some(participant => participant.user.id === session.user.id && participant.role === "LISTENER")} roomLive={activeRoom.status === "LIVE"} speakerCount={activeRoom.speakers.length} onRoomChange={() => void refreshRoom(activeRoom.id)} /> : null}
      {session ? <RoomChat session={session} roomId={activeRoom.id} isMember={activeRoom.participants.some(participant => participant.user.id === session.user.id)} roomLive={activeRoom.status === "LIVE"} onReport={startReport} /> : null}
      {session && activeRoom.category !== "CELEBRITY_LIVE" && activeRoom.category !== "RADIO" && activeRoom.category !== "FLIRT_LOUNGE_18_PLUS" ? <RoomGifts session={session} roomId={activeRoom.id} participants={activeRoom.participants} isMember={activeRoom.participants.some(participant => participant.user.id === session.user.id)} roomLive={activeRoom.status === "LIVE"} /> : null}
      <Button label="Refresh room" icon="refresh-outline" variant="outline" loading={roomsLoading} onPress={() => void refreshRoom(activeRoom.id)} />
    </>}
  </ScrollView>;

  const chatScreen = <KeyboardAvoidingView style={s.chatRoot} behavior={Platform.OS === "ios" ? "padding" : undefined}>
    <View style={[s.chatHeader, { maxWidth }]}><Pressable accessibilityRole="button" accessibilityLabel="Back to Friends" onPress={() => setScreen("friends")} style={s.back}><Ionicons name="chevron-back" size={24} color={colors.textPrimary} /></Pressable><Avatar profile={activeConversation?.participant} size={42} /><View style={{ flex: 1 }}><Text style={s.profileName}>{activeConversation?.participant.nickname ?? "Friend"}</Text><Text style={s.small}>Private text chat</Text></View><Pressable accessibilityRole="button" accessibilityLabel="Report friend" onPress={() => startReport(activeConversation?.participant ?? null)} style={s.iconButton}><Ionicons name="flag-outline" size={19} color={colors.primaryButton} /></Pressable><Pressable accessibilityRole="button" accessibilityLabel="Block friend" disabled={!activeConversation} onPress={() => activeConversation && block(activeConversation.participant)} style={s.iconButton}><Ionicons name="ban-outline" size={19} color={colors.error} /></Pressable></View>
    {chatError ? <View style={[s.chatError, { maxWidth }]}><Notice text={chatError} error /></View> : null}
    <ScrollView style={s.chatScroll} contentContainerStyle={[s.chatMessages, { maxWidth }]} keyboardShouldPersistTaps="handled">
      {chatHasMore ? <Button label="Load earlier messages" variant="outline" loading={chatLoading} onPress={() => activeConversation && void loadChatPage(activeConversation.id, chatPage + 1)} /> : null}
      {chatLoading && chatMessages.length === 0 ? <Loading label="Loading messages…" /> : null}
      {!chatLoading && chatMessages.length === 0 && !chatError ? <Card><Text style={s.sectionTitle}>No messages yet</Text><Text style={s.body}>Say hello when you’re ready.</Text></Card> : null}
      {chatMessages.map(item => { const mine = item.senderId === session?.user.id; return <View key={item.id} accessibilityLabel={`${mine ? "You" : activeConversation?.participant.nickname ?? "Friend"}: ${item.body}`} style={[s.messageRow, mine && s.messageRowMine]}><View style={[s.messageBubble, mine ? s.messageMine : s.messageTheirs]}><Text translateContent={false} style={[s.messageText, mine && s.messageTextMine]}>{item.body}</Text><Text style={[s.messageTime, mine && s.messageTimeMine]}>{new Date(item.createdAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}</Text></View></View>; })}
      {chatLoading && chatMessages.length > 0 ? <Loading label="Loading messages…" /> : null}
    </ScrollView>
    <View style={[s.chatComposer, { maxWidth }]}><TextInput accessibilityLabel="Message" accessibilityHint="Messages are sent to your accepted friend." multiline maxLength={2000} placeholder="Write a message…" placeholderTextColor={colors.textMuted} value={chatDraft} onChangeText={setChatDraft} style={s.chatInput} onSubmitEditing={() => void sendChatMessage()} returnKeyType="send" blurOnSubmit={false} /><Button label="Send" icon="send" disabled={!chatDraft.trim() || chatSending} loading={chatSending} onPress={() => void sendChatMessage()} /></View>
  </KeyboardAvoidingView>;

  const profileEdit = <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
    <ScrollView contentContainerStyle={[profileStyles.page, centered]} keyboardShouldPersistTaps="handled">
      <View style={profileStyles.navigation}>
        <Pressable accessibilityRole="button" accessibilityLabel="Back to profile" onPress={closeProfileEdit} style={profileStyles.back}><Ionicons name="chevron-back" size={24} color={colors.textPrimary} /></Pressable>
        <Text style={profileStyles.navigationTitle}>Edit profile</Text>
        <View style={profileStyles.navigationSpacer} />
      </View>
      <View style={s.profileHead}><Avatar profile={session?.user} size={72} /><View style={profileStyles.identity}><Text style={profileStyles.name}>{session?.user.nickname}</Text><Text style={profileStyles.copy}>Your public profile details.</Text></View></View>
      <Card style={profileStyles.detailsCard}>
        <ProfilePhotoButton uri={avatarUrl} fallbackImageUri={session?.user.defaultAvatar?.assetKey} displayName={session?.user.nickname} gender={session?.user.gender} onPress={() => openProfilePhoto("edit-profile")} />
        <Field label="Your name · private" value={fullName} onChangeText={setFullName} placeholder="First and last name" autoCapitalize="words" />
        <Field label="Nickname · public" value={name} onChangeText={setName} placeholder="What should people call you?" autoCapitalize="words" />
        <Field label="About me" value={bio} onChangeText={setBio} placeholder="Share a line about yourself" multiline />
        <Text style={[s.small, { textAlign: "right" }]}>{bio.length}/500</Text>
        {message ? <Notice text={message} error={error} /> : null}
        <Button label="Save changes" icon="checkmark" onPress={() => void saveProfile()} loading={busy} disabled={!profileEditChanged || fullName.trim().length < 2 || fullName.trim().length > 120 || name.trim().length < 2 || name.trim().length > 32 || bio.trim().length > 500} />
      </Card>
      <Notice text="Your full name, phone number, and date of birth are private." />
    </ScrollView>
  </KeyboardAvoidingView>;

  const savePresence = async (patch: Pick<ProfileUpdate, "presencePreference" | "presencePreferenceStartsAt" | "presencePreferenceExpiresAt">) => {
    if (!session) return;
    setPresenceSaving(true);
    setPresenceError("");
    try {
      const user = await updateProfile(session, patch);
      setSession(current => current ? { ...current, user } : current);
      setPresenceSheetOpen(false);
      notify("Presence updated.");
    } catch (cause) {
      setPresenceError(errorText(cause));
    } finally {
      setPresenceSaving(false);
    }
  };
  const currentPresence = session?.user.presence ?? "UNKNOWN";
  const currentPresenceColor = presenceColor(currentPresence);
  const futureAwayStart = session?.user.presencePreference === "AWAY" && session.user.presencePreferenceStartsAt && new Date(session.user.presencePreferenceStartsAt).getTime() > Date.now();
  const presenceSummary = futureAwayStart
    ? `Away starts ${formatPresenceSchedule(session?.user.presencePreferenceStartsAt) ?? "later"}`
    : currentPresence === "AVAILABLE" ? "You can receive enabled calls" : currentPresence === "BUSY" ? "Calls are paused while you’re in a call" : currentPresence === "DO_NOT_DISTURB" ? "Incoming calls are turned off" : currentPresence === "AWAY" ? `Away until ${formatPresenceSchedule(session?.user.presencePreferenceExpiresAt) ?? "your schedule ends"}` : currentPresence === "OFFLINE" ? "You won’t appear online or receive calls" : "Presence is unavailable";

  const profile = <ScrollView testID="profile-screen" contentContainerStyle={[profileStyles.page, centered]} showsVerticalScrollIndicator={false}>
    <View style={profileStyles.navigation}>
      <Pressable testID="profile-back-navigation" accessibilityRole="button" accessibilityLabel="Go back" onPress={goBackFromProfile} style={profileStyles.backButton}><Ionicons name="chevron-back" size={24} color={colors.textPrimary} /></Pressable>
      <View style={profileStyles.logo}><UOkayLogo width={92} height={46} /></View>
      <Pressable accessibilityRole="button" accessibilityLabel="Edit profile" onPress={() => openProfileRoute("editProfile")} style={profileStyles.settingsButton}><Ionicons name="create-outline" size={20} color={colors.primaryButton} /></Pressable>
    </View>
    <Pressable accessibilityRole="button" accessibilityLabel="Change profile photo" onPress={() => openProfilePhoto("profile")} style={referenceScreenStyles.profileHero}>
      <View style={referenceScreenStyles.profileHeroAura} />
      <View style={referenceScreenStyles.profilePhotoRing}><Avatar profile={session?.user} size={90} /></View>
      <View style={profileStyles.identity}><Text numberOfLines={1} style={profileStyles.name}>{session?.user.nickname}</Text><Text style={profileStyles.copy}>Your UOkay profile</Text><View style={referenceScreenStyles.profileOnlineChip}><View style={[referenceScreenStyles.profileOnlineDot, { backgroundColor: currentPresenceColor }]} /><Text style={[profileStyles.onlineStatus, { color: currentPresenceColor }]}>{presenceLabel(currentPresence)}</Text></View></View>
      <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
    </Pressable>
    <View style={[referenceScreenStyles.profileStatsRow,(width<360||fontScale>=1.3)&&referenceScreenStyles.profileStatsRoomy]}>
      <Pressable accessibilityRole="button" accessibilityLabel="Open UCoin balance" onPress={() => openProfileRoute("demoWallet")} style={[referenceScreenStyles.profileMetric,(width<360||fontScale>=1.3)&&referenceScreenStyles.profileMetricRoomy]}><View style={referenceScreenStyles.profileMetricIcon}><UCoinIcon size={20} /></View><Text style={referenceScreenStyles.profileMetricValue}>{demoBalance === null ? balanceLoading ? "…" : "—" : demoBalance.toLocaleString()}</Text><Text style={referenceScreenStyles.profileMetricLabel}>UCoins</Text></Pressable>
      {(["following","followers"] as const).map(direction=><Pressable key={direction} testID={`profile-${direction}-count`} accessibilityRole="button" onPress={()=>setScreen(direction)} accessibilityLabel={`${direction==="following"?"Following":"Followers"}: ${followCounts?followCounts[direction]:followLoading?"Loading":"Unavailable"}`} style={[referenceScreenStyles.profileMetric,(width<360||fontScale>=1.3)&&referenceScreenStyles.profileMetricRoomy]}><View style={referenceScreenStyles.profileMetricIcon}><Ionicons name={direction==="following"?"person-add-outline":"people-outline"} size={17} color={direction==="following"?colors.secondary:colors.primaryButton}/></View><Text style={referenceScreenStyles.profileMetricValue}>{followCounts?followCounts[direction].toLocaleString():followLoading?"…":"—"}</Text><Text style={referenceScreenStyles.profileMetricLabel}>{direction==="following"?"Following":"Followers"}</Text></Pressable>)}

      <Pressable accessibilityRole="button" accessibilityLabel="Edit language preferences" onPress={() => openProfileRoute("languages")} style={[referenceScreenStyles.profileMetric,(width<360||fontScale>=1.3)&&referenceScreenStyles.profileMetricRoomy]}><View style={referenceScreenStyles.profileMetricIcon}><Ionicons name="globe-outline" size={17} color={colors.primaryButton} /></View><Text style={referenceScreenStyles.profileMetricValue}>{session?.user.languages.length ?? 0}</Text><Text style={referenceScreenStyles.profileMetricLabel}>Languages</Text></Pressable>
    </View>
    <Pressable accessibilityRole="button" accessibilityLabel={`Manage presence. Current status ${presenceLabel(currentPresence)}`} onPress={() => { setPresenceError(""); setPresenceSheetOpen(true); }} style={profileStyles.presenceCard}>
      <View style={[profileStyles.presenceIcon, { backgroundColor: `${currentPresenceColor}1A` }]}><View style={[profileStyles.presenceDot, { backgroundColor: currentPresenceColor }]} /></View>
      <View style={profileStyles.presenceCopy}><Text style={profileStyles.sectionTitle}>Presence</Text><Text numberOfLines={2} style={profileStyles.sectionCopy}>{presenceSummary}</Text></View>
      <View style={[profileStyles.presenceManage, { borderColor: `${currentPresenceColor}55` }]}><Text style={[profileStyles.presenceManageText, { color: currentPresenceColor }]}>{presenceSaving ? "Saving…" : "Manage"}</Text><Ionicons name="chevron-forward" size={15} color={currentPresenceColor} /></View>
    </Pressable>
    <Card style={profileStyles.detailsCard}>
      <View style={profileStyles.sectionHeader}><Text style={profileStyles.sectionTitle}>Account</Text></View>
      <ProfileNavigationRow icon="person-outline" label="My Profile" summary="Photo, name and about me" onPress={() => openProfileRoute("editProfile")} />
      <ProfileNavigationRow icon="mic-outline" label="Creator & Host" summary={hostLoading ? "Loading status…" : hostStatusUnavailable ? "Status unavailable" : hostApplication?.status ?? "Not applied"} onPress={() => openProfileRoute("creatorHost")} />
      <ProfileNavigationRow icon="person-circle-outline" label="Gender" summary={session?.user.gender ? session.user.gender[0] + session.user.gender.slice(1).toLowerCase() : "Choose your gender"} onPress={() => openProfileRoute("gender")} />
      <ProfileNavigationRow icon="compass-outline" label="Show me" summary={session?.user.discoveryPreference ?? "Choose who you’d like to meet"} onPress={() => openProfileRoute("showMe")} />
      <ProfileNavigationRow icon="heart-outline" label="My Interests" summary={shortSummary(session?.user.interests ?? [])} onPress={() => openProfileRoute("interests")} />
      <ProfileNavigationRow icon="globe-outline" label="Language Preference" summary={shortSummary(session?.user.languages ?? [])} onPress={() => openProfileRoute("languages")} />
      <ProfileNavigationRow testID="profile-location-settings" icon="location-outline" label="Location" summary={session?.user.showLocation ? session.user.locationName ?? "Location unavailable" : "Location hidden"} onPress={() => openProfileRoute("location")} />
      <ProfileNavigationRow icon="call-outline" label="Call Preferences" summary={session?.user.audioCallsEnabled && session.user.videoCallsEnabled ? "Audio & Video" : session?.user.audioCallsEnabled ? "Audio Only" : session?.user.videoCallsEnabled ? "Video Only" : "Calls Off"} onPress={() => openProfileRoute("callAvailability")} />
      <ProfileNavigationRow icon="heart-circle-outline" label="Matrimony" disabled />
    </Card>
    <Notice text="Your full name, phone number, and date of birth are private." />
    {session ? <PresenceSettingsSheet visible={presenceSheetOpen} profile={session.user} saving={presenceSaving} error={presenceError} onClose={() => setPresenceSheetOpen(false)} onSave={savePresence} /> : null}
  </ScrollView>;

  const profilePhoto = session ? <ProfilePhotoManager
    imageUri={avatarUrl}
    fallbackImageUri={session.user.defaultAvatar?.assetKey}
    displayName={session.user.nickname}
    gender={session.user.gender}
    saving={busy}
    onClose={() => setScreen(photoReturnScreen)}
    onChooseAvatar={() => openProfileRoute("chooseAvatar")}
    onSavePhoto={async (imageDataUrl) => {
      const user = await updateProfile(session, { avatarUrl: imageDataUrl });
      setSession({ ...session, user });
      setAvatarUrl(user.avatarUrl);
    }}
  /> : welcome;
  const avatarSelectionPage = session ? <AvatarSelectionScreen
    session={session}
    profile={session.user as AuthenticatedUserProfile}
    onClose={() => setScreen("photo")}
    onUploadPhoto={() => setScreen("photo")}
    onSaved={(updated) => {
      setSession((current) => current ? { ...current, user: updated } : current);
      setAvatarUrl(updated.avatarUrl); setScreen("profile");
    }}
  /> : welcome;

  const profileSettingsView: Partial<Record<Screen, ProfileSettingsView>> = {
    "gender-settings": "gender",
    "discovery-settings": "discovery",
    "language-settings": "languages",
    "location-settings": "location",
    "interest-settings": "interests",
    "call-settings": "calls",
  };
  const profileSettingsPage = session && profileSettingsView[screen] ? <ProfileSettingsScreens
    session={session}
    currentProfile={session.user as AuthenticatedUserProfile}
    initialScreen={profileSettingsView[screen] as Exclude<ProfileSettingsView, "menu">}
    onClose={closeProfileChild}
    onBack={closeProfileChild}
    onSaved={(updated, stayOpen) => {
      setSession((current) => current ? { ...current, user: updated } : current);
      setFullName(updated.fullName ?? ""); setName(updated.nickname); setAvatarUrl(updated.avatarUrl); setBio(updated.bio ?? "");
      if (!stayOpen) setScreen("profile");
      setMessage("");
    }}
  /> : welcome;
  const walletPage = session ? <ScrollView contentContainerStyle={[s.page, centered]}><View style={profileStyles.navigation}><Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={() => setScreen(walletReturnScreen)} style={profileStyles.back}><Ionicons name="chevron-back" size={23} color={colors.textPrimary} /></Pressable><Text style={profileStyles.navigationTitle}>UCoins</Text><View style={profileStyles.navigationSpacer} /></View><WalletPanel session={session} /></ScrollView> : welcome;
  const hostPage = session ? <ScrollView contentContainerStyle={[s.page, centered]}><View style={profileStyles.navigation}><Pressable accessibilityRole="button" accessibilityLabel="Back to profile" onPress={closeProfileChild} style={profileStyles.back}><Ionicons name="chevron-back" size={23} color={colors.textPrimary} /></Pressable><Text style={profileStyles.navigationTitle}>Creator & Host</Text><View style={profileStyles.navigationSpacer} /></View>{returnableCall ? <Notice text="End the current call before starting a live room." /> : <CreatorApplicationPanel key={session.user.id} session={session} onLiveStarted={openStartedCreatorLive} onOpenGroup={()=>setScreen("rooms")} />}</ScrollView> : welcome;

  const currentFavouritePerson = personFromFavourite && person ? favouritesState.items.find(row => row.id === person.id) : undefined;
  const basePerson = currentFavouritePerson ?? person;
  const canonicalPerson = Boolean(basePerson && (personFromFavourite || personReturnScreen === "discover" || personReturnScreen === "history" || (personReturnScreen === "home" && !basePerson.featuredCelebrity)));
  const displayPerson = basePerson && canonicalPerson ? withCanonicalPeerPresence(basePerson, favouritesState) : basePerson;
  const membershipFresh = !personFromFavourite || Boolean(currentFavouritePerson && !favouritesState.error && favouritesState.loadedAt !== null && Date.now() - favouritesState.loadedAt <= HOME_FAVOURITES_MAX_AGE_MS && Date.now() >= favouritesState.loadedAt);
  const personFresh = membershipFresh && (!canonicalPerson || Boolean(displayPerson && peerPresenceAt(favouritesState, displayPerson.id) !== null));
  const personBlocked = Boolean(displayPerson && blockedAccounts.some(account => account.id === displayPerson.id));
  const personPage = <PublicPersonProfile
    session={session}
    profile={displayPerson}
    fresh={personFresh}
    blocked={personBlocked}
    callerModes={session?.user.presence === "AVAILABLE" && session.user.online ? randomCallModes : []}
    busy={busy || matchingMode !== null || Boolean(call && ["QUEUED","RINGING","ACTIVE"].includes(call.status))}
    favourite={Boolean(displayPerson && favouritesState.favouriteIds.has(displayPerson.id))}
    favouriteReady={Boolean(session && displayPerson && favouritesState.loadedAt !== null && !favouritesState.error && !favouriteUpdatingId && !personBlocked)}
    alreadyFriend={Boolean(displayPerson && friendsOverview?.friends.some(friend => friend.id === displayPerson.id))}
    notice={message} noticeError={error}
    onBack={() => setScreen(personReturnScreen)}
    onFavourite={() => { if (displayPerson) void toggleConnectFavourite(displayPerson); }}
    onCall={mode => { if (displayPerson && personFresh && !personBlocked) void callProfile(displayPerson, mode); }}
    onReport={() => { if (displayPerson) startReport(displayPerson); }}
    onBlock={() => { if (displayPerson) block(displayPerson); }}
  />;

  const waitingOriginCall = Boolean(session && call && (waitingOriginCallRef.current?.userId === session.user.id && waitingOriginCallRef.current.callId === call.id || waitingCallOrigin(call,session.user.id,waitingConfirmationRef.current,Date.now())));
  const callHasMediaProvider = call?.provider === "LIVEKIT_LOCAL" || call?.provider === "P2P";
  const unavailableLegacyCall = Boolean(call && !callHasMediaProvider && ["QUEUED","RINGING","ACTIVE"].includes(call.status));
  const incomingRinging = Boolean(call && callDirection === "INCOMING" && call.status === "RINGING");
  const isCallEngaged = Boolean(call && ["QUEUED", "RINGING", "ACTIVE"].includes(call.status));
  const mediaFooter = call?.status === "ACTIVE" && callHasMediaProvider && localMediaStoppedCallId !== call.id && activeMediaControls?.callId === call.id ? activeMediaControls.controls : null;
  const activeVideoSurface = Boolean(call?.status === "ACTIVE" && call.mode === "VIDEO" && callHasMediaProvider && session && localMediaStoppedCallId !== call.id);
  const callControlsRoomy = width < 340 || fontScale >= 1.5;
  const keepCallStage = Boolean(session && call?.status === "ACTIVE" && callHasMediaProvider);
  const showCallStage = screen === "call";
  const callPage = call?.status === "ENDED" && call.startedAt && call.participant && session
    ? <CallFeedbackScreen key={call.id} session={session} call={call} onDone={() => dismissTerminalCall(session.user.id, call.id)} onReport={() => startReport(call.participant)} onBlock={() => call.participant && block(call.participant)} />
    : <View testID="call-stage-screen" style={callStyles.frame}>
      {/* The enclosing SafeAreaView supplies system insets. Only call content scrolls. */}
      <ScrollView testID="call-stage-scroll" style={callStyles.scroll} contentContainerStyle={[callStyles.page, centered, activeVideoSurface && callStyles.videoPage]} showsVerticalScrollIndicator={false}>
      {call ? <>
        <View style={callStyles.header}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={!isCallEngaged || call.status === "ACTIVE" ? "Return to Home" : incomingRinging ? "Decline incoming call" : "Cancel call request"}
            disabled={busy && call.status !== "ACTIVE"}
            accessibilityState={{ disabled: busy && call.status !== "ACTIVE" }}
            onPress={() => !isCallEngaged || call.status === "ACTIVE" ? setScreen("home") : void stopCall()}
            style={callStyles.backButton}
          ><Ionicons name={call.status === "ACTIVE" ? "chevron-back" : "close"} size={21} color={colors.textPrimary} /></Pressable>
          <View style={callStyles.headerTitleBlock}>
            <Text accessibilityRole="header" numberOfLines={2} style={callStyles.headerTitle}>{call.mode === "VIDEO" ? "Video call" : "Audio call"}</Text>
            {!isCallEngaged || unavailableLegacyCall ? <Text style={callStyles.headerSubtitle}>{unavailableLegacyCall ? "Unavailable" : "Call closed"}</Text> : null}
          </View>
          {call.status === "ACTIVE" && call.provider === "LIVEKIT_LOCAL" && call.participant ? <View accessibilityLabel="Private call" style={callStyles.secureTag}><Ionicons name="lock-closed-outline" size={13} color={colors.textSecondary} />{!callControlsRoomy ? <Text style={callStyles.secureTagText}>Private call</Text> : null}</View> : <View style={callStyles.headerSpacer} />}
        </View>
        <View style={[callStyles.stageBody, activeVideoSurface && callStyles.videoStageBody]}>
        {!activeVideoSurface && isCallEngaged && call.status !== "ACTIVE" ? <View style={[callStyles.stageBadge, call.mode === "VIDEO" && callStyles.stageBadgeVideo]}>
          <Ionicons name={call.mode === "AUDIO" ? "call-outline" : "videocam-outline"} size={15} color={call.mode === "VIDEO" ? colors.secondaryPressed : colors.primaryButton} />
          <Text style={[callStyles.stageBadgeText, call.mode === "VIDEO" && callStyles.stageBadgeTextVideo]}>{unavailableLegacyCall ? "Unavailable" : incomingRinging ? "Incoming" : call.status === "QUEUED" ? "Finding a match" : "Outgoing"}</Text>
        </View> : null}
        {waitingOriginCall && call.status === "ACTIVE" && call.mode === "AUDIO" && session ? <View testID="waiting-audio-participants" style={callStyles.waitingAudioParticipantGroup}>
          <View style={callStyles.waitingAudioParticipants}>
            <View style={callStyles.waitingAudioPerson}><Avatar profile={session.user} size={68}/><Text style={callStyles.waitingAudioRole}>Waiting owner</Text><Text numberOfLines={2} style={callStyles.waitingAudioName}>{session.user.nickname}</Text></View>
            <Ionicons name="arrow-forward" size={21} color={colors.primaryButton}/>
            <View style={callStyles.waitingAudioPerson}><Avatar profile={call.participant} size={68}/><Text style={callStyles.waitingAudioRole}>Joined</Text><Text numberOfLines={2} style={callStyles.waitingAudioName}>{call.participant?.nickname ?? "Participant"}</Text></View>
          </View>
          <Text testID="waiting-audio-billing-status" style={callStyles.waitingAudioBilling}>Billing is disabled. No UCoins are charged, so no remaining talk-time estimate is available.</Text>
        </View> : !activeVideoSurface ? <View style={callStyles.hero}>
          <CallStageHalos enabled={appIsForeground && (call.status === "QUEUED" || call.status === "RINGING")} video={call.mode === "VIDEO"} />
          <View style={callStyles.avatarFrame}><Avatar profile={call.participant} size={116} /></View>
          <View style={[callStyles.modeBadge, call.mode === "VIDEO" && callStyles.modeBadgeVideo]}>
            <Ionicons name={call.mode === "AUDIO" ? "call" : "videocam"} size={17} color={colors.white} />
          </View>
        </View> : null}
        {!(waitingOriginCall && call.status === "ACTIVE" && call.mode === "AUDIO") ? <View testID="call-participant-identity" style={[callStyles.identity, activeVideoSurface && callStyles.videoIdentity]}>
          {activeVideoSurface ? <Avatar profile={call.participant} size={44} /> : null}
          <View style={[callStyles.identityCopy, activeVideoSurface && callStyles.videoIdentityCopy]}>
            <Text numberOfLines={2} style={[callStyles.name, activeVideoSurface && callStyles.videoName]}>{call.participant?.nickname ?? "Finding someone to talk to"}</Text>
            <Text style={[callStyles.statusTitle, activeVideoSurface && callStyles.videoStatusTitle]}>{unavailableLegacyCall ? "Call unavailable" : call.status === "MISSED" ? "Call missed" : call.status === "CANCELLED" ? "Call cancelled" : call.status === "DECLINED" ? "Call declined" : call.status === "FAILED" ? "Call unavailable" : call.status === "ENDED" ? "Call ended" : call.status === "QUEUED" ? "Connecting you…" : call.status === "RINGING" ? incomingRinging ? "Incoming call" : "Ringing…" : "Call accepted"}</Text>
          </View>
          {!unavailableLegacyCall && call.status === "ACTIVE" && call.startedAt ? <CallElapsed startedAt={call.startedAt} /> : null}
          {!unavailableLegacyCall && !activeVideoSurface && isCallEngaged && call.status !== "ACTIVE" ? <Text style={callStyles.statusCopy}>{incomingRinging ? "Accept when you're ready." : call.status === "QUEUED" ? "Looking for someone available." : `Waiting for ${call.participant?.nickname ?? "them"} to answer.`}</Text> : null}
        </View> : <Text accessibilityLiveRegion="polite" style={callStyles.waitingAudioStatus}>Audio connected</Text>}
        {call.status === "ACTIVE" && call.provider === "LIVEKIT_LOCAL" && session && localMediaStoppedCallId !== call.id ? <View style={[callStyles.media, activeVideoSurface && callStyles.videoMedia]}><LiveMediaCall session={session} callId={call.id} mode={call.mode} surfaceVisible={showCallStage} initialMicrophoneMuted={waitingOriginCall} registerLocalStop={registerCallMediaStop} registerControls={registerActiveMediaControls} /></View> : call.status === "ACTIVE" && call.provider === "P2P" && session && localMediaStoppedCallId !== call.id ? <View style={[callStyles.media, activeVideoSurface && callStyles.videoMedia]}><P2pMediaCall key={call.id} session={session} callId={call.id} mode={call.mode} surfaceVisible={showCallStage} initialMicrophoneMuted={waitingOriginCall} registerLocalStop={registerCallMediaStop} registerControls={registerActiveMediaControls} /></View> : call.status === "ACTIVE" && localMediaStoppedCallId !== call.id ? <Notice text="Calls are unavailable right now. Please try again later." /> : null}
        {call.status === "ACTIVE" ? <Pressable testID="call-report-person" accessibilityRole="button" accessibilityLabel="Report this person" onPress={() => startReport(call.participant)} style={callStyles.reportAction}><Ionicons name="flag-outline" size={16} color={colors.textSecondary} /><Text style={callStyles.reportText}>Report this person</Text></Pressable> : null}
        </View>
      </> : <Empty icon="call-outline" title="No active call" body="Start a call from Home or Connect." action="Go home" onPress={() => setScreen("home")} />}
      </ScrollView>
      {call ? <View testID="call-action-footer" style={callStyles.actionFooter}>
        <View style={callStyles.footerActions}>
          {!waitingOriginCall && !unavailableLegacyCall && call.status === "ACTIVE" && call.provider === "LIVEKIT_LOCAL" && localMediaStoppedCallId !== call.id && session && call.participant && call.participant.id !== session.user.id ? <CallGiftTray key={session.user.id + ":" + call.id} session={session} callId={call.id} peerId={call.participant.id} mediaAvailable={Boolean(mediaFooter && !mediaFooter.disabled)} balance={demoBalance} onBalanceChanged={() => void loadDemoBalance()} /> : null}
          {incomingRinging ? <>
            <Pressable testID="call-accept" accessibilityRole="button" accessibilityState={{ disabled: busy || unavailableLegacyCall }} disabled={busy || unavailableLegacyCall} onPress={() => void acceptIncomingCall()} style={[callStyles.primaryAction, call.mode === "VIDEO" && callStyles.primaryVideo, busy && s.disabled]}>
              <Ionicons name={call.mode === "VIDEO" ? "videocam" : "call"} size={19} color={colors.white} /><Text style={callStyles.primaryActionText}>{call.mode === "VIDEO" ? "Accept video" : "Accept audio"}</Text>
            </Pressable>
            <Pressable testID="call-decline" accessibilityRole="button" accessibilityState={{ disabled: busy }} disabled={busy} onPress={() => void stopCall()} style={[callStyles.secondaryAction, busy && s.disabled]}>
              <Ionicons name="close" size={18} color={colors.error} /><Text style={callStyles.secondaryActionText}>Decline</Text>
            </Pressable>
          </> : call.status === "ACTIVE" && waitingOriginCall && call.mode === "AUDIO" ? <View testID="waiting-call-controls" style={callStyles.activeControls}>
            <Pressable testID="waiting-call-speaker" accessibilityRole="button" accessibilityLabel={mediaFooter?.speakerEnabled ? "Turn speaker off" : "Turn speaker on"} accessibilityState={{disabled:busy||!mediaFooter||mediaFooter.disabled,selected:Boolean(mediaFooter?.speakerEnabled)}} disabled={busy||!mediaFooter||mediaFooter.disabled} onPress={()=>mediaFooter?.toggleSpeaker()} style={[callStyles.mediaAction,busy&&s.disabled]}><View style={[callStyles.controlCircle,mediaFooter?.speakerEnabled&&callStyles.controlCircleSelected]}><Ionicons name="volume-high-outline" size={25} color={mediaFooter?.speakerEnabled?colors.white:colors.textPrimary}/></View><Text style={callStyles.mediaActionText}>Speaker</Text></Pressable>
            <Pressable testID="waiting-call-leave" accessibilityRole="button" accessibilityLabel="Leave call" accessibilityState={{disabled:busy}} disabled={busy} onPress={()=>void stopCall()} style={[callStyles.mediaAction,busy&&s.disabled]}><View style={callStyles.endCircle}><Ionicons name="call" size={25} color={colors.white} style={callStyles.endIcon}/></View><Text style={callStyles.endCompactText}>Leave</Text></Pressable>
            <Pressable testID="waiting-call-mute" accessibilityRole="button" accessibilityLabel={mediaFooter?.microphoneEnabled?"Mute microphone":"Unmute microphone"} accessibilityState={{disabled:busy||!mediaFooter||mediaFooter.disabled,selected:Boolean(mediaFooter&&!mediaFooter.microphoneEnabled)}} disabled={busy||!mediaFooter||mediaFooter.disabled} onPress={()=>mediaFooter?.toggleMicrophone()} style={[callStyles.mediaAction,busy&&s.disabled]}><View style={[callStyles.controlCircle,mediaFooter&&!mediaFooter.microphoneEnabled&&callStyles.controlCircleOff]}><Ionicons name={mediaFooter?.microphoneEnabled?"mic-outline":"mic-off-outline"} size={25} color={mediaFooter&&!mediaFooter.microphoneEnabled?colors.primaryButton:colors.textPrimary}/></View><Text style={callStyles.mediaActionText}>Mute</Text></Pressable>
          </View> : call.status === "ACTIVE" ? <View testID="call-active-controls" style={callStyles.activeControls}>
            {callHasMediaProvider && localMediaStoppedCallId !== call.id ? <>
              <Pressable testID="call-microphone-control" accessibilityRole="button" accessibilityLabel={mediaFooter ? mediaFooter.microphoneEnabled ? "Mute microphone" : "Unmute microphone" : "Microphone unavailable"} accessibilityState={{ disabled: busy || !mediaFooter || mediaFooter.disabled, selected: Boolean(mediaFooter && !mediaFooter.microphoneEnabled) }} disabled={busy || !mediaFooter || mediaFooter.disabled} onPress={() => mediaFooter?.toggleMicrophone()} style={({ pressed }) => [callStyles.mediaAction, callControlsRoomy && callStyles.mediaActionRoomy, pressed && callStyles.controlPressed, (busy || !mediaFooter || mediaFooter.disabled) && s.disabled]}>
                <View style={[callStyles.controlCircle, mediaFooter && !mediaFooter.microphoneEnabled && callStyles.controlCircleOff]}><Ionicons name={mediaFooter?.microphoneEnabled ? "mic-outline" : "mic-off-outline"} size={23} color={mediaFooter && !mediaFooter.microphoneEnabled ? colors.primaryButton : colors.textPrimary} /></View>
                <Text style={[callStyles.mediaActionText, mediaFooter && !mediaFooter.microphoneEnabled && callStyles.controlTextOff]}>{mediaFooter ? mediaFooter.microphoneEnabled ? "Mute" : "Unmute" : "Mic"}</Text>
              </Pressable>
              <Pressable testID="call-audio-output-control" accessibilityRole="button" accessibilityLabel={mediaFooter?.speakerEnabled ? "Turn speaker off" : "Turn speaker on"} accessibilityState={{ disabled: busy || !mediaFooter || mediaFooter.disabled, selected: Boolean(mediaFooter?.speakerEnabled) }} disabled={busy || !mediaFooter || mediaFooter.disabled} onPress={() => mediaFooter?.toggleSpeaker()} style={({ pressed }) => [callStyles.mediaAction, callControlsRoomy && callStyles.mediaActionRoomy, pressed && callStyles.controlPressed, (busy || !mediaFooter || mediaFooter.disabled) && s.disabled]}><View style={[callStyles.controlCircle, mediaFooter?.speakerEnabled && callStyles.controlCircleSelected]}><Ionicons name="volume-high-outline" size={23} color={mediaFooter?.speakerEnabled ? colors.white : colors.textPrimary}/></View><Text style={callStyles.mediaActionText}>{mediaFooter?.speakerEnabled ? "Speaker on" : "Speaker"}</Text></Pressable>
              {call.mode === "VIDEO" ? <Pressable testID="call-camera-control" accessibilityRole="button" accessibilityLabel={mediaFooter ? mediaFooter.cameraEnabled ? "Turn camera off" : "Turn camera on" : "Camera unavailable"} accessibilityState={{ disabled: busy || !mediaFooter || mediaFooter.disabled, selected: Boolean(mediaFooter && !mediaFooter.cameraEnabled) }} disabled={busy || !mediaFooter || mediaFooter.disabled} onPress={() => mediaFooter?.toggleCamera()} style={({ pressed }) => [callStyles.mediaAction, callControlsRoomy && callStyles.mediaActionRoomy, pressed && callStyles.controlPressed, (busy || !mediaFooter || mediaFooter.disabled) && s.disabled]}>
                <View style={[callStyles.controlCircle, mediaFooter && !mediaFooter.cameraEnabled && callStyles.controlCircleOff]}><Ionicons name={mediaFooter?.cameraEnabled ? "videocam-outline" : "videocam-off-outline"} size={23} color={mediaFooter && !mediaFooter.cameraEnabled ? colors.primaryButton : colors.textPrimary} /></View>
                <Text style={[callStyles.mediaActionText, mediaFooter && !mediaFooter.cameraEnabled && callStyles.controlTextOff]}>{mediaFooter ? mediaFooter.cameraEnabled ? "Camera off" : "Camera on" : "Camera"}</Text>
              </Pressable> : null}
              {call.mode === "VIDEO" && mediaFooter?.cameraFlipAvailable ? <Pressable testID="call-camera-flip" accessibilityRole="button" accessibilityLabel="Switch front or rear camera" accessibilityState={{ disabled: busy || mediaFooter.disabled || !mediaFooter.cameraEnabled }} disabled={busy || mediaFooter.disabled || !mediaFooter.cameraEnabled} onPress={() => mediaFooter.flipCamera()} style={({ pressed }) => [callStyles.mediaAction, callControlsRoomy && callStyles.mediaActionRoomy, pressed && callStyles.controlPressed, (busy || mediaFooter.disabled || !mediaFooter.cameraEnabled) && s.disabled]}>
                <View style={callStyles.controlCircle}><Ionicons name="camera-reverse-outline" size={23} color={colors.textPrimary} /></View>
                <Text style={callStyles.mediaActionText}>Flip camera</Text>
              </Pressable> : null}
            </> : null}
            <Pressable testID="call-end-conversation" accessibilityRole="button" accessibilityLabel="End conversation" accessibilityState={{ disabled: busy }} disabled={busy} onPress={() => void stopCall()} style={({ pressed }) => [callStyles.endAction, callStyles.endCompact, callControlsRoomy && callStyles.mediaActionRoomy, pressed && callStyles.controlPressed, busy && s.disabled]}>
              <View style={callStyles.endCircle}><Ionicons name="call" size={24} color={colors.white} style={callStyles.endIcon} /></View><Text style={callStyles.endCompactText}>End call</Text>
            </Pressable>
          </View> : isCallEngaged ? <Pressable testID="call-cancel" accessibilityRole="button" accessibilityLabel="Cancel call request" accessibilityState={{ disabled: endingCallId === call.id, busy: endingCallId === call.id }} disabled={endingCallId === call.id} onPress={() => void stopCall()} style={[callStyles.cancelAction, endingCallId === call.id && s.disabled]}>
            <Ionicons name="close-circle-outline" size={19} color={colors.error} /><Text style={callStyles.cancelActionText}>{endingCallId === call.id ? "Cancelling." : "Cancel call"}</Text>
          </Pressable> : <Pressable accessibilityRole="button" accessibilityLabel="Back to Recents" onPress={() => { callRef.current = null; setCall(null); setScreen("history"); }} style={callStyles.primaryAction}><Text style={callStyles.primaryActionText}>Back to Recents</Text></Pressable>}
        </View>
      </View> : null}
    </View>;

  const reportPage = <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}><ScrollView contentContainerStyle={[s.page, centered]} keyboardShouldPersistTaps="handled"><Pressable accessibilityRole="button" onPress={() => setScreen(reportReturn)} style={s.back}><Ionicons name="chevron-back" size={24} color={colors.textPrimary} /></Pressable><Text style={s.eyebrow}>COMMUNITY SAFETY</Text><Text style={s.title}>Report a concern.</Text><Text style={s.body}>Choose the closest reason. Details are optional.</Text><Card><Text style={s.fieldLabel}>Reason</Text><View style={s.chips}>{(["HARASSMENT", "INAPPROPRIATE_CONTENT", "UNDERAGE", "SPAM", "OTHER"] as const).map(item => <Pressable accessibilityRole="radio" accessibilityState={{ checked: reportCategory === item }} key={item} onPress={() => setReportCategory(item)} style={[s.reasonChip, reportCategory === item && s.reasonSelected]}><Text style={s.reasonText}>{item.replaceAll("_", " ")}</Text></Pressable>)}</View><Field label="Details (optional)" value={reportDetails} onChangeText={setReportDetails} placeholder="What happened?" multiline />{message ? <Notice text={message} error={error} /> : null}<Button label="Submit report" icon="flag-outline" variant="danger" onPress={() => void sendReport()} loading={busy} /></Card></ScrollView></KeyboardAvoidingView>;

  const settingsLabels = getSettingsCopy(languagePreferences.uiLanguage);
  const settings = <ScrollView contentContainerStyle={[s.page, centered]}>
    <View style={profileStyles.navigation}><Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={() => setScreen(settingsReturnScreen)} style={profileStyles.back}><Ionicons name="chevron-back" size={24} color={colors.textPrimary} /></Pressable><Text style={profileStyles.navigationTitle}>{settingsLabels.settings}</Text><View style={profileStyles.navigationSpacer} /></View>
    <Text style={s.eyebrow}>{settingsLabels.yourAccount}</Text>
    <Card><Text style={s.fieldLabel}>{settingsLabels.uiLanguage}</Text><View style={s.chips}>{UI_LANGUAGE_OPTIONS.map(option => <Pressable key={option.value} accessibilityRole="radio" accessibilityState={{ checked: languagePreferences.uiLanguage === option.value }} onPress={() => void changeUiLanguage(option.value)} style={[s.reasonChip, languagePreferences.uiLanguage === option.value && s.reasonSelected]}><Text style={s.reasonText}>{option.label}</Text></Pressable>)}</View><Text style={[s.small, { marginBottom: 14, marginTop: 8 }]}>{settingsLabels.languageScope}</Text><Text style={s.fieldLabel}>{settingsLabels.conversationLanguage}</Text><View style={[s.chips, { marginBottom: 12 }]}>{CONVERSATION_LANGUAGE_OPTIONS.map(option => <Pressable key={option} accessibilityRole="radio" accessibilityState={{ checked: languagePreferences.conversationLanguage === option }} disabled={busy || !session} onPress={() => void changeConversationLanguage(option)} style={[s.reasonChip, languagePreferences.conversationLanguage === option && s.reasonSelected, busy && { opacity: 0.6 }]}><Text style={s.reasonText}>{option}</Text></Pressable>)}</View>
      <Pressable accessibilityRole="button" onPress={() => setScreen("privacy")} style={s.settingRow}><Ionicons name="shield-checkmark-outline" size={19} color={colors.primaryButton} /><Text style={{ flex: 1, color: colors.textPrimary, fontWeight: "600" }}>Privacy & Safety</Text><Ionicons name="chevron-forward" size={16} color={colors.textMuted} /></Pressable>
      <Pressable accessibilityRole="button" onPress={() => setScreen("notifications")} style={s.settingRow}><Ionicons name="notifications-outline" size={19} color={colors.primaryButton} /><Text style={{ flex: 1, color: colors.textPrimary, fontWeight: "600" }}>{settingsLabels.notifications}</Text><Ionicons name="chevron-forward" size={16} color={colors.textMuted} /></Pressable>
      <Pressable testID="settings-help" accessibilityRole="button" onPress={() => setScreen("help")} style={s.settingRow}><Ionicons name="help-circle-outline" size={19} color={colors.primaryButton}/><Text style={{flex:1,color:colors.textPrimary,fontWeight:"600"}}>Help &amp; Support</Text><Ionicons name="chevron-forward" size={16} color={colors.textMuted}/></Pressable>
      <Pressable accessibilityRole="button" onPress={() => setScreen("release-notes")} style={s.settingRow}><Ionicons name="document-text-outline" size={19} color={colors.primaryButton} /><Text style={{ flex: 1, color: colors.textPrimary, fontWeight: "600" }}>Release notes</Text><Ionicons name="chevron-forward" size={16} color={colors.textMuted} /></Pressable>
    </Card>
    {message ? <Notice text={message} error={error} /> : null}
    <Button label="Sign out" icon="log-out-outline" variant="outline" onPress={() => void logout()} loading={busy} />
    <Text style={s.smallCentered}>UOkay 0.1 · Local development · Adults 18+</Text>
  </ScrollView>;
  const helpPage = session ? <ScrollView testID="authenticated-help-screen" contentContainerStyle={[s.page,centered]}>
    <View style={profileStyles.navigation}><Pressable testID="help-back" accessibilityRole="button" accessibilityLabel="Back to Settings" onPress={()=>setScreen("settings")} style={profileStyles.back}><Ionicons name="chevron-back" size={24} color={colors.textPrimary}/></Pressable><Text style={profileStyles.navigationTitle}>Help &amp; Support</Text><View style={profileStyles.navigationSpacer}/></View>
    <Card><Text style={s.sectionTitle}>How can we help?</Text><Text style={s.body}>Find answers about your account, calls and community safety, or open the official support portal.</Text>
      <ProfileNavigationRow icon="help-circle-outline" label="Help Centre" onPress={()=>void Linking.openURL(SUPPORT_PORTAL_URLS.help).catch(()=>notify("Could not open the help website.",true))}/>
      <ProfileNavigationRow icon="mail-outline" label="Contact Us" onPress={()=>void Linking.openURL(SUPPORT_PORTAL_URLS.contact).catch(()=>notify("Could not open the contact website.",true))}/>
    </Card>
    <Card><Text style={s.sectionTitle}>Legal information</Text><ProfileNavigationRow icon="document-text-outline" label="Terms of Use" onPress={()=>setLegalDocument("terms")}/><ProfileNavigationRow icon="shield-checkmark-outline" label="Privacy Policy" onPress={()=>setLegalDocument("privacy")}/></Card>
    {message?<Notice text={message} error={error}/>:null}
  </ScrollView> : welcome;
  const privacyPage = session ? <ScrollView contentContainerStyle={[s.page, centered]}>
    <View style={profileStyles.navigation}><Pressable accessibilityRole="button" accessibilityLabel="Back to Settings" onPress={()=>setScreen("settings")} style={profileStyles.back}><Ionicons name="chevron-back" size={24} color={colors.textPrimary} /></Pressable><Text style={profileStyles.navigationTitle}>Privacy & Safety</Text><View style={profileStyles.navigationSpacer} /></View>
    <Text style={s.body}>Manage your private account data and safety tools.</Text>
    <AccountPrivacy session={session} onDeleted={async () => { const userId = session?.user.id; await clearSession(); if (userId) await clearPendingSpinClaim(SecureStore, userId).catch(() => undefined); resetAuthForm(); sessionRef.current = null; setSession(null); callRecoveryRequestRef.current += 1; callRef.current = null; setCall(null); setScreen("welcome"); setMessage("Your account and local data were deleted."); setError(false); onAccountCleared(); }} />
    <ProfileNavigationRow icon="ban-outline" label="Blocked accounts" onPress={() => setScreen("blocked")} />
  </ScrollView> : welcome;

  const notificationsPage = <ScrollView contentContainerStyle={[s.page, centered]}><Pressable accessibilityRole="button" onPress={() => setScreen("settings")} style={s.back}><Ionicons name="chevron-back" size={24} color={colors.textPrimary} /></Pressable><Text style={s.eyebrow}>YOUR ACCOUNT</Text><Text style={s.title}>Updates</Text>{session ? <IncomingCallPushControl session={session} favouriteAlertsEnabled={favouritesState.notifyWhenOnline} /> : null}<NotificationsInbox notifications={notifications} loading={notificationsLoading} updating={notificationsUpdating} error={notificationsError} onRefresh={() => void refreshNotifications()} onMarkRead={(id) => void markOneNotificationRead(id)} onMarkAllRead={() => void markAllNotificationsRead()} onOpen={(item) => { if (item.kind !== "FAVOURITE_AVAILABLE") return; if (item.readAt === null) void markOneNotificationRead(item.id); setSessionsInitialTab("favourites"); setScreen("history"); }} /><Notice text="In-app friend and favourite updates. Remote push delivery is not configured." /></ScrollView>;

  const blockedAccountsPage = <ScrollView contentContainerStyle={[s.page, centered]}><Pressable accessibilityRole="button" accessibilityLabel="Back to Privacy & Safety" onPress={() => setScreen("privacy")} style={s.back}><Ionicons name="chevron-back" size={24} color={colors.textPrimary} /></Pressable><Text style={s.eyebrow}>PRIVACY & SAFETY</Text><Text style={s.title}>Blocked accounts</Text>{message ? <Notice text={message} error={error} /> : null}<BlockedAccounts accounts={blockedAccounts} loading={blockedAccountsLoading} error={blockedAccountsError} unblockingId={blockedAccountsUpdatingId} onRefresh={() => void refreshBlockedAccounts()} onUnblock={(account) => void unblockAccount(account)} /></ScrollView>;

  const followListPage=session&&(screen==="following"||screen==="followers")?<ScrollView contentContainerStyle={[s.page,centered]}><FollowListScreen key={session.user.id+":"+screen} session={session} direction={screen} onBack={()=>setScreen("profile")} onOpen={profile=>openPerson(profile,screen)}/></ScrollView>:welcome;
  const page = ({ welcome, about, auth, verify, onboarding, home, discover, "creator-connect": session ? <CelebrityConnectScreen key={session.user.id} registerInlineBack={registerCelebrityInlineBack} session={session} onBack={() => setScreen("home")} onJoinRoom={(roomId, mediaMode) => void openCreatorRoom(roomId, mediaMode)} onCall={(creator: CreatorDiscoveryProfile, mode) => void callProfile(creator, mode)} /> : welcome, spotlight: session ? <CreatorSpotlightScreen session={session} onBack={() => setScreen("home")} onRequestIntro={(creator, mode) => callProfile(creator, mode)} onReport={startReport} onBlock={block} /> : welcome, friends: friendsPage, rooms: roomsPage, "flirt-rooms": flirtRoomsPage, "room-category": roomCategoryPage, room: roomPage, games: session ? <ConversationGames onBack={() => setScreen("discover")} /> : welcome, chat: chatScreen, history: historyPage, spin: spinPage, "spin-history": spinHistoryPage, "spin-rules": spinRulesPage, profile, "edit-profile": profileEdit, photo: profilePhoto, "gender-settings": profileSettingsPage, "discovery-settings": profileSettingsPage, "language-settings": profileSettingsPage, "location-settings": profileSettingsPage, "interest-settings": profileSettingsPage, "call-settings": profileSettingsPage, "avatar-selection": avatarSelectionPage, wallet: walletPage, host: hostPage, privacy: privacyPage, person: personPage, call: null, report: reportPage, settings, help: helpPage, "release-notes": <ReleaseNotesScreen onBack={() => setScreen("settings")} />, notifications: notificationsPage, blocked: blockedAccountsPage, following:followListPage,followers:followListPage } as const)[screen];
  const activeTabKey: Tab = screen === "games" ? "discover" : screen === "creator-connect" || screen === "profile" ? "friends" : screen as Tab;
  const showTabBar = tabs.some(tab => tab.key === screen) || screen === "creator-connect" || screen === "profile" || screen === "games";
  const tabBar = session && showTabBar ? <View style={[s.tabs, wide && s.rail]}>{wide ? <View style={{ paddingHorizontal: 12, paddingBottom: 22 }}><Brand /></View> : null}{tabs.map(tab => <Pressable key={tab.key} testID={`tab-${tab.key}`} accessibilityRole="tab" accessibilityState={{ selected: activeTabKey === tab.key }} onPress={() => { setScreen(tab.key); setMessage(""); }} style={[s.tab, wide && s.tabWide, activeTabKey === tab.key && s.tabActive]}><Ionicons name={tab.icon} size={21} color={activeTabKey === tab.key ? colors.primaryButton : colors.textMuted} /><Text style={[s.tabLabel, activeTabKey === tab.key && s.tabLabelActive]}>{tab.label}</Text></Pressable>)}</View> : null;

  return <LanguageProvider language={languagePreferences.uiLanguage}><SafeAreaProvider>{!bootComplete ? <SplashScreenView onVisible={onSplashVisible} /> : <SafeAreaView
    style={[s.root, screen === "welcome" && s.welcomeRoot, screen === "auth" && s.authRoot, screen === "about" && s.aboutRoot]}
    onTouchStart={(event) => { const { pageX, pageY } = event.nativeEvent; profileSwipeStartRef.current = { x: pageX, y: pageY }; }}
    onTouchEnd={(event) => {
      const start = profileSwipeStartRef.current; profileSwipeStartRef.current = null;
      const { pageX, pageY } = event.nativeEvent;
      if (!start || (screen !== "profile" && !PROFILE_CHILD_ROUTES.includes(screen as typeof PROFILE_CHILD_ROUTES[number])) || start.x > 24 || pageX - start.x < 90 || Math.abs(pageY - start.y) > 60) return;
      if (screen === "profile") goBackFromProfile();
      else if (screen === "avatar-selection") setScreen("photo");
      else if (screen === "photo") setScreen(photoReturnScreen);
      else if (screen === "edit-profile") editProfileBackRef.current();
      else if (screen==="following"||screen==="followers")setScreen("profile");
      else if (accountChildBack(screen)) setScreen(accountChildBack(screen)!);
      else if (screen === "settings") setScreen(settingsReturnScreen);
      else if (screen === "wallet") setScreen(walletReturnScreen);
      else closeProfileChild();
    }}
  ><StatusBar style="dark" /><View style={{flex:1}}>
      {!showCallStage ? (session && wide && tabBar ? <View style={s.wideShell}>{tabBar}<View style={s.wideContent}>{page}</View></View> : <View style={{flex:1}}>{page}{!wide && tabBar}</View>) : null}
      {showCallStage || keepCallStage ? <View key={session && call ? callKey(session.user.id,call.id)+":"+call.provider : "call-empty"} testID="persistent-call-stage" pointerEvents={showCallStage ? "auto" : "none"} accessibilityElementsHidden={!showCallStage} importantForAccessibility={showCallStage ? "auto" : "no-hide-descendants"} style={[StyleSheet.absoluteFill,!showCallStage && {opacity:0}]}>{callPage}</View> : null}
      {!showCallStage && keepCallStage && call && session ? <ActiveCallBubble key={callKey(session.user.id,call.id)} mode={call.mode} startedAt={call.startedAt} controls={mediaFooter} ending={endingCallId === call.id} stopped={localMediaStoppedCallId === call.id} onOpen={() => setScreen("call")} onEnd={() => void stopCall()} /> : null}
    </View>{session && !["welcome","auth","verify","onboarding"].includes(screen) ? <ConnectCallPreferencesSheet key={session.user.id} session={session} visible={waitingSheetOwner === session.user.id} engaged={Boolean(returnableCall)} onOpen={() => setWaitingSheetOwner(session.user.id)} onClose={() => setWaitingSheetOwner(null)} onEnded={text => notify(text,true)} onLeaseConfirmed={lease => { waitingConfirmationRef.current={userId:session.user.id,mode:lease.mode,confirmedAt:Date.now()}; }} onLeaseCleared={() => { if(waitingConfirmationRef.current?.userId===session.user.id) waitingConfirmationRef.current=null; }} /> : null}<LegalDocumentSheet visible={legalDocument !== null} document={legalDocument ?? "terms"} onClose={() => setLegalDocument(null)} /><RandomCallTypeSheet visible={randomSheetOpen} choices={randomCallModeChoices} pricing={randomPricing} pricingError={randomPricingError} directAudioWaitingAvailable={directAudioWaitingAvailable} onClose={() => setRandomSheetOpen(false)} onMatch={(mode) => { setRandomSheetOpen(false); void match(mode); }} onJoinAudioWaitingRoom={() => { setRandomSheetOpen(false); void match("AUDIO",true); }} onOpenCallSettings={() => { setRandomSheetOpen(false); openProfileRoute("callAvailability"); }} /></SafeAreaView>}<NativePushRegistration session={session} favouriteAlertsEnabled={favouritesState.notifyWhenOnline} onOpenFavourites={openFavouritesFromPush} onOpenIncomingCall={openIncomingCallFromPush} /></SafeAreaProvider></LanguageProvider>;
}

function Loading({ label }: { label: string }) { return <View style={s.loading}><ActivityIndicator color={colors.primaryButton} /><Text style={s.small}>{label}</Text></View>; }
function Empty({ icon, title, body, action, onPress }: { icon: keyof typeof Ionicons.glyphMap; title: string; body: string; action: string; onPress: () => void }) { return <Card><Ionicons name={icon} size={25} color={colors.primaryButton} /><Text style={s.sectionTitle}>{title}</Text><Text style={s.body}>{body}</Text><Button label={action} variant="outline" onPress={onPress} /></Card>; }
function RecentCallRow({ call, callerModes, onAddFriend, onViewProfile, alreadyFriend, requestPending, busy, onCall }: { call: CallHistoryItem; callerModes: readonly CallMode[]; onAddFriend?: () => void; onViewProfile?: () => void; alreadyFriend: boolean; requestPending: boolean; busy: boolean; onCall?: (mode: CallMode) => void }) {
  const participant = call.participant;
  const modes = participant ? availableCallModes(participant) : [];
  const date = new Date(call.createdAt);
  const time = Number.isNaN(date.getTime()) ? "Time unavailable" : date.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  const languages = participant?.languages.slice(0, 2).join(" · ") || "Language not listed";
  return <View style={s.recentCallRow}>
    <Pressable accessibilityRole="button" accessibilityLabel={participant ? `View ${participant.nickname}'s profile` : "Call participant unavailable"} disabled={!onViewProfile} onPress={onViewProfile} style={s.recentCallProfile}>
      <Avatar profile={participant} size={52} />
      <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
        <Text numberOfLines={1} style={s.recentCallName}>{participant?.nickname ?? "UOkay member"}</Text>
        <View style={s.recentCallMeta}><Text numberOfLines={1} style={s.recentCallLanguage}>{languages}</Text><Ionicons name={call.mode === "AUDIO" ? "call" : "videocam"} size={14} color={colors.textMuted} /><Text numberOfLines={1} style={s.recentCallTime}>{time}</Text></View>
      </View>
    </Pressable>
    {participant && !alreadyFriend && !requestPending ? <Pressable accessibilityRole="button" accessibilityLabel={`Add ${participant.nickname} as a friend`} disabled={busy} onPress={onAddFriend} style={[s.addFriendAction, busy && s.disabled]}><Ionicons name="add-circle" size={22} color={colors.primary} /></Pressable> : <View style={s.recentFriendState}><Text style={s.recentFriendStateText}>{alreadyFriend ? "Friends" : "Sent"}</Text></View>}
    {modes.length ? <View style={s.recentOnlineActions}>{modes.map(mode => <Pressable key={mode} accessibilityRole="button" accessibilityLabel={`${mode === "AUDIO" ? "Start audio call" : "Start video call"} with ${participant?.nickname ?? "participant"}`} accessibilityHint={callerModes.includes(mode) ? undefined : callerCallModeDisabledHint(mode)} accessibilityState={{ disabled: busy || !onCall || !callerModes.includes(mode) }} disabled={busy || !onCall || !callerModes.includes(mode)} onPress={() => onCall?.(mode)} style={[s.recentModeAction, (busy || !callerModes.includes(mode)) && s.disabled]}><Ionicons name={mode === "AUDIO" ? "call" : "videocam"} size={13} color={colors.primary} /><Text style={s.recentModeLabel}>{mode === "AUDIO" ? "Audio" : "Video"}</Text></Pressable>)}</View> : <Text style={[s.offlineBadge, participant?.presence === "BUSY" && { color: colors.warning }]}>{participant ? profilePresenceCopy(participant) : "Offline"}</Text>}
  </View>;
}

const presenceStyles = StyleSheet.create({ busyDot: { backgroundColor: colors.warning } });

const homeHeaderStyles = StyleSheet.create({
  sideSlot: { width: 54, flexShrink: 0, alignItems: "flex-start", justifyContent: "center" },
  rightSlot: { flexShrink: 0, alignItems: "flex-end" },
  stacked: { flexWrap: "wrap" },
  stackedRight: { width: "100%", alignItems: "flex-end" },
  logoSlot: { flex: 1, minWidth: 0, alignItems: "center", justifyContent: "center" },
  avatarRim: { width: 54, height: 54, alignItems: "center", justifyContent: "center", borderRadius: 27, padding: 2, backgroundColor: colors.pinkSurface },
  actions: { flexDirection: "row", alignItems: "center", flexShrink: 0 },
  settings: { width: sizes.touchTarget, height: sizes.touchTarget, alignItems: "center", justifyContent: "center", borderRadius: 22, borderWidth: 1, borderColor: colors.pinkSurface, backgroundColor: colors.white },
  compactSettings: { width: sizes.touchTarget, height: sizes.touchTarget, borderRadius: 22, borderWidth: 1 },
});

const homeCarouselStyles = StyleSheet.create({
  list: { width: "100%", flexGrow: 0, flexShrink: 0, alignSelf: "stretch" },
  content: { alignItems: "flex-start", paddingBottom: 4 },
  dots: { minHeight: 14, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 7 },
  dot: { width: 6, height: 6, borderRadius: 4, backgroundColor: colors.textMuted },
  activeDot: { width: 17, height: 7, borderRadius: 4, backgroundColor: colors.primary },
});

const homeRoomStyles = StyleSheet.create({
  carousel: { alignItems: "flex-start", gap: 10, paddingVertical: 2, paddingRight: 4 },
  card: { width: 120, height: 164, overflow: "hidden", borderRadius: 18, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.border },
  artwork: { width: "100%", height: 105 },
  artworkFallback: { alignItems: "center", justifyContent: "center" },
  titlePanel: { flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 6, paddingVertical: 5 },
  title: { width: "100%", color: colors.textPrimary, fontSize: 14, lineHeight: 17, fontWeight: "800", textAlign: "center" },
});

const homeCreatorStyles = StyleSheet.create({
  carousel: { alignItems: "flex-start", gap: 11, paddingTop: 2, paddingBottom: 3, paddingRight: 3 },
  card: { width: 190, minHeight: 76, flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 8, padding: 9, borderRadius: 16, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.border, elevation: 2 },
  creatorIdentity: { width: "100%", flexDirection: "row", alignItems: "center", gap: 8 },
  creatorCopy: { flex: 1, minWidth: 0, gap: 2 },
  creatorName: { color: colors.textPrimary, fontSize: 13, fontWeight: "800" },
  creatorOnline: { color: colors.success, fontSize: 10, fontWeight: "700" },
  creatorStatus: { color: colors.textMuted, fontSize: 10, fontWeight: "700" },
  sampleTag: { color: colors.textMuted, fontSize: 10, fontWeight: "600" },
  creatorAction: { marginLeft: "auto", color: colors.primary, fontSize: 11, fontWeight: "800" },
});

const homeCallStyles = StyleSheet.create({
  returnCall: { minHeight: sizes.touchTarget, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8, paddingHorizontal: 13, borderRadius: 14, backgroundColor: colors.primaryButton },
  returnCallText: { flex: 1, color: colors.white, fontSize: 13, fontWeight: "800" },
  callRecovery: { minHeight: sizes.touchTarget, flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 11, borderRadius: 12, backgroundColor: colors.blueSurface },
});

const homeCardStyles = StyleSheet.create({
  card: { overflow: "hidden", borderRadius: 20, borderWidth: 1, borderColor: colors.pinkBorderSoft, backgroundColor: colors.connectProfileCardSurface, shadowColor: colors.secondary, shadowOffset: { width: 0, height: 5 }, shadowRadius: 16, elevation: 5 },
  portrait: { width: "100%", height: 100, overflow: "hidden", alignItems: "center", justifyContent: "center", backgroundColor: colors.pinkSurface, borderTopLeftRadius: 18, borderTopRightRadius: 18 },
  portraitImage: { position: "absolute", left: 0, top: 0 },
  nameStatusRow: { width: "100%", minHeight: 24, flexDirection: "row", alignItems: "center", gap: 5 },
  namePress: { flex: 1, minWidth: 0, justifyContent: "center" },
  presenceSlot: { maxWidth: "52%", minWidth: 0, flexShrink: 1, justifyContent: "center" },
  details: { flexGrow: 1, gap: 3, paddingHorizontal: 10, paddingTop: 4, paddingBottom: 7 },
  identity: { minWidth: 0, gap: 3 },
  name: { color: colors.textPrimary, fontSize: 15, lineHeight: 20, fontWeight: "800" },
  metaRow: { minWidth: 0, flexDirection: "row", alignItems: "center", gap: 4 },
  metadataSlot: { minWidth: 0, justifyContent: "center", paddingHorizontal: 5, borderRadius: 9 },
  languages: { flex: 1, minWidth: 0, color: colors.textSecondary, fontSize: 12, lineHeight: 17, includeFontPadding: false },
  actions: { marginTop: "auto", minHeight: 44, flexDirection: "row", alignItems: "stretch", gap: 6 },
  callButton: { flex: 1, minWidth: 0, minHeight: sizes.button.minHeight, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 4, paddingHorizontal: 5, borderRadius: 14, borderWidth: 1 },
  singleAction: { width: "100%" },
  audioButton: { backgroundColor: colors.pinkSurface, borderColor: colors.callButtonAudioBorder },
  videoButton: { backgroundColor: colors.blueSurface, borderColor: colors.callButtonVideoBorder },
  callLabel: { color: colors.textPrimary, fontSize: 12, fontWeight: "800", flexShrink: 1 },
  callButtonPressed: { opacity: 0.78, transform: [{ scale: 0.98 }] },
  viewProfile: { flex: 1, minHeight: 44, flexDirection: "row", alignItems: "center", justifyContent: "center", borderRadius: 12, borderWidth: 1, borderColor: colors.secondaryPressed, backgroundColor: colors.blueSurface },
  viewProfileText: { color: colors.textPrimary, fontSize: 13, fontWeight: "800" },
  disabled: { opacity: 0.65 },
});

const referenceScreenStyles = StyleSheet.create({
  connectTopbar: { width: "100%", minHeight: 48, flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 8 },
  connectTopAction: { width: sizes.touchTarget, height: sizes.touchTarget, alignItems: "center", justifyContent: "center", borderRadius: 13, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.border },
  connectTopLogo: { flex: 1, minWidth: 58, alignItems: "center", justifyContent: "center" },
  groupPage: { flexGrow: 1, paddingHorizontal: 16, paddingTop: 8, paddingBottom: 24, gap: 12 },
  groupAddButton: { width: sizes.touchTarget, height: sizes.touchTarget, alignItems: "center", justifyContent: "center", borderRadius: 14, backgroundColor: colors.primaryButton },
  groupAddButtonDisabled: { width: sizes.touchTarget, height: sizes.touchTarget, alignItems: "center", justifyContent: "center", borderRadius: 14, backgroundColor: colors.pinkSurfaceSoft, borderWidth: 1, borderColor: colors.border },
  groupHero: { minHeight: 98, flexDirection: "row", alignItems: "center", gap: 14, padding: 16, borderRadius: 20, backgroundColor: colors.accent },
  radioHero: { backgroundColor: colors.secondary },
  groupHeroCopy: { flex: 1, gap: 5 },
  groupHeroTitle: { color: colors.white, fontSize: 18, lineHeight: 23, fontWeight: "900" },
  groupHeroSubtitle: { color: colors.white, fontSize: 11, lineHeight: 15, opacity: 0.92 },
  groupHeroMic: { width: 55, height: 55, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 1, borderRadius: 17, backgroundColor: colors.primaryButton },
  groupSectionTitle: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8, marginTop: 3 },
  groupFilters: { flexDirection: "row", gap: 7, paddingRight: 10 },
  groupCreateCard: { gap: 10 },
  groupEmpty: { alignItems: "center", gap: 9, padding: 23, borderRadius: 19, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.white },
  groupEmptyIcon: { width: 56, height: 56, alignItems: "center", justifyContent: "center", borderRadius: 18, backgroundColor: colors.pinkSurface },
  groupRoomCard: { minHeight: 124, flexDirection: "row", overflow: "hidden", borderRadius: 18, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.white, elevation: 2 },
  groupRoomArtwork: { width: 88, alignItems: "center", justifyContent: "center" },
  groupRoomArtworkIcon: { width: 48, height: 48, alignItems: "center", justifyContent: "center", borderRadius: 17, backgroundColor: colors.white },
  groupRoomContent: { flex: 1, minWidth: 0, justifyContent: "space-between", gap: 6, padding: 11 },
  groupRoomHead: { flexDirection: "row", alignItems: "flex-start", gap: 8 },
  groupRoomLanguage: { color: colors.textMuted, fontSize: 10, marginTop: 2 },
  groupLiveBadge: { overflow: "hidden", color: colors.success, backgroundColor: colors.successSurface, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 20, fontSize: 9, fontWeight: "900" },
  groupRoomMeta: { color: colors.textSecondary, fontSize: 10, lineHeight: 14 },
  groupRoomFooter: { minHeight: 30, flexDirection: "row", alignItems: "center", gap: 6 },
  groupRoomAvatars: { flexDirection: "row", alignItems: "center", gap: 3 },
  groupProvider: { flex: 1, color: colors.textMuted, fontSize: 9 },
  groupJoin: { minHeight: sizes.touchTarget, justifyContent: "center", paddingHorizontal: 9, borderRadius: 11, backgroundColor: colors.primaryButton },
  groupJoinText: { color: colors.white, fontSize: 10, fontWeight: "800" },
  profileHero: { minHeight: 126, flexDirection: "row", alignItems: "center", gap: 13, overflow: "hidden", padding: 14, borderRadius: 22, backgroundColor: colors.pinkSurface },
  profileHeroAura: { position: "absolute", right: -32, top: -60, width: 185, height: 185, borderRadius: 100, backgroundColor: colors.white, opacity: 0.45 },
  profilePhotoRing: { width: 98, height: 98, alignItems: "center", justifyContent: "center", borderRadius: 50, backgroundColor: colors.white, borderWidth: 2, borderColor: colors.primary },
  profileOnlineChip: { alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 9, paddingVertical: 5, borderRadius: 20, backgroundColor: colors.white },
  profileOnlineDot: { width: 7, height: 7, borderRadius: 4 },
  profileStatsRow: { flexDirection: "row", gap: 8 },
  profileStatsRoomy:{flexWrap:"wrap"},
  profileMetricRoomy:{flexBasis:"45%"},
  profileMetric: { flex: 1, minWidth: 0, minHeight: 91, alignItems: "center", justifyContent: "center", gap: 3, paddingHorizontal: 5, paddingVertical: 9, borderRadius: 16, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.white },
  profileMetricIcon: { width: 28, height: 28, alignItems: "center", justifyContent: "center", borderRadius: 10, backgroundColor: colors.pinkSurface },
  profileMetricValue: { color: colors.textPrimary, fontSize: 14, fontWeight: "900" },
  profileMetricLabel: { color: colors.textSecondary, fontSize: 10, fontWeight: "700" },
});

/** Decorative only: pulse while ringing, static with Reduce Motion or once connected. */
function CallStageHalos({ enabled, video }: { enabled: boolean; video: boolean }) {
  const [reducedMotion, setReducedMotion] = useState(true);
  const pulse = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    let mounted = true;
    let changed = false;
    const subscription = AccessibilityInfo.addEventListener("reduceMotionChanged", value => {
      changed = true;
      setReducedMotion(value);
    });
    void AccessibilityInfo.isReduceMotionEnabled().then(value => {
      if (mounted && !changed) setReducedMotion(value);
    }).catch(() => undefined);
    return () => { mounted = false; subscription.remove(); };
  }, []);
  useEffect(() => {
    pulse.setValue(0);
    if (!enabled || reducedMotion) return;
    const animation = Animated.loop(Animated.sequence([
      Animated.timing(pulse, { toValue: 1, duration: 1500, useNativeDriver: true, isInteraction: false }),
      Animated.timing(pulse, { toValue: 0, duration: 1500, useNativeDriver: true, isInteraction: false }),
    ]));
    animation.start();
    return () => { animation.stop(); pulse.stopAnimation(); pulse.setValue(0); };
  }, [enabled, pulse, reducedMotion]);
  const outer = { opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 0.68] }), transform: [{ scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.96, 1] }) }] };
  const inner = { opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 0.82] }), transform: [{ scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.98, 1.025] }) }] };
  return <>
    <Animated.View pointerEvents="none" accessible={false} style={[callStyles.heroHaloOuter, video && callStyles.heroHaloOuterVideo, enabled && !reducedMotion && outer]} />
    <Animated.View pointerEvents="none" accessible={false} style={[callStyles.heroHaloInner, video && callStyles.heroHaloInnerVideo, enabled && !reducedMotion && inner]} />
  </>;
}

function CallElapsed({ startedAt }: { startedAt: string }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(timer); }, [startedAt]);
  return <View style={callStyles.elapsedPill}><Ionicons name="time-outline" size={14} color={colors.textSecondary} /><Text accessibilityLabel="Call elapsed time" style={callStyles.elapsed}>{formatCallDuration(startedAt, new Date(now).toISOString())}</Text></View>;
}

const callStyles = StyleSheet.create({
  frame: { flex: 1, minHeight: 0, width: "100%", backgroundColor: colors.background },
  scroll: { flex: 1, minHeight: 0, width: "100%" },
  actionFooter: { flexShrink: 0, width: "100%", alignItems: "center", paddingHorizontal: 16, paddingTop: 12, paddingBottom: 12, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.inputBorder, backgroundColor: colors.surface },
  footerActions: { width: "100%", maxWidth: 480, gap: 10 },
  page: { flexGrow: 1, width: "100%", alignItems: "center", paddingHorizontal: 18, paddingTop: 10, paddingBottom: 16, gap: 14, backgroundColor: colors.background },
  videoPage: { paddingHorizontal: 12, paddingTop: 8, paddingBottom: 4, gap: 8 },
  stageBody: { width: "100%", flexGrow: 1, alignItems: "center", justifyContent: "center", gap: 14 },
  videoStageBody: { justifyContent: "flex-start", gap: 8 },
  header: { width: "100%", maxWidth: 720, minHeight: 48, flexDirection: "row", alignItems: "center", gap: 12, paddingBottom: 5 },
  backButton: { width: sizes.touchTarget, height: sizes.touchTarget, alignItems: "center", justifyContent: "center", borderRadius: 15, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.inputBorder },
  headerTitleBlock: { flex: 1, minWidth: 0, gap: 2 },
  headerTitle: { color: colors.textPrimary, fontSize: 19, fontWeight: "700", letterSpacing: -0.4 },
  headerSubtitle: { color: colors.textSecondary, fontSize: 12, lineHeight: 16 },
  headerSpacer: { width: sizes.touchTarget },
  secureTag: { flexShrink: 1, flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 9, paddingVertical: 6, borderRadius: 12, backgroundColor: colors.offlineSurface },
  secureTagText: { flexShrink: 1, color: colors.textSecondary, fontSize: 11, fontWeight: "600" },
  stageBadge: { maxWidth: "100%", flexDirection: "row", flexWrap: "wrap", justifyContent: "center", alignItems: "center", gap: 7, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 12, borderWidth: 1, borderColor: colors.pinkBorder, backgroundColor: colors.pinkSurfaceSoft },
  stageBadgeVideo: { borderColor: colors.blueBorder, backgroundColor: colors.blueSurface },
  stageBadgeText: { color: colors.primaryButton, fontSize: 12, fontWeight: "700" },
  stageBadgeTextVideo: { color: colors.secondaryPressed },
  hero: { width: 196, maxWidth: "100%", height: 196, alignItems: "center", justifyContent: "center", marginTop: 8 },
  waitingAudioParticipants: { width: "100%", maxWidth: 460, flexDirection: "row", alignItems: "center", justifyContent: "space-around", gap: 8, paddingVertical: 18, paddingHorizontal: 10, borderRadius: 22, borderWidth: 1, borderColor: colors.callStageBadgeBorder, backgroundColor: colors.callHeroHaloSurface },
  waitingAudioParticipantGroup: { width: "100%", maxWidth: 460, alignItems: "center", gap: 8 },
  waitingAudioPerson: { flex: 1, minWidth: 0, alignItems: "center", gap: 6 },
  waitingAudioRole: { color: colors.primaryButton, fontSize: 10, fontWeight: "800", textAlign: "center" },
  waitingAudioName: { maxWidth: "100%", color: colors.textPrimary, fontSize: 15, fontWeight: "800", textAlign: "center" },
  waitingAudioStatus: { color: colors.textSecondary, fontSize: 13, fontWeight: "700" },
  waitingAudioBilling: { width: "100%", color: colors.textSecondary, fontSize: 11, lineHeight: 15, textAlign: "center" },
  heroHaloOuter: { position: "absolute", width: 190, maxWidth: "100%", height: 190, borderRadius: 95, borderWidth: 1, borderColor: colors.pinkBorderSoft, backgroundColor: colors.pinkSurfaceSoft },
  heroHaloOuterVideo: { borderColor: colors.blueBorder, backgroundColor: colors.blueSurface },
  heroHaloInner: { position: "absolute", width: 158, height: 158, borderRadius: 79, borderWidth: 1, borderColor: colors.pinkBorder, backgroundColor: colors.white },
  heroHaloInnerVideo: { borderColor: colors.blueBorder },
  avatarFrame: { width: 132, height: 132, alignItems: "center", justifyContent: "center", borderRadius: 66, borderWidth: 5, borderColor: colors.white, backgroundColor: colors.white, shadowColor: colors.textPrimary, shadowOpacity: 0.12, shadowRadius: 12, shadowOffset: { width: 0, height: 5 }, elevation: 3 },
  modeBadge: { position: "absolute", right: 29, bottom: 28, width: 38, height: 38, alignItems: "center", justifyContent: "center", borderRadius: 19, borderWidth: 3, borderColor: colors.white, backgroundColor: colors.primaryButton },
  modeBadgeVideo: { backgroundColor: colors.secondaryPressed },
  identity: { width: "100%", maxWidth: 480, alignItems: "center", gap: 12 },
  identityCopy: { width: "100%", alignItems: "center", gap: 5 },
  name: { maxWidth: "100%", color: colors.textPrimary, fontSize: 30, fontWeight: "700", letterSpacing: -0.8, textAlign: "center" },
  statusTitle: { color: colors.textSecondary, fontSize: 15, fontWeight: "600", textAlign: "center" },
  statusCopy: { maxWidth: 340, color: colors.textSecondary, fontSize: 14, lineHeight: 20, textAlign: "center" },
  elapsedPill: { flexShrink: 0, flexDirection: "row", alignItems: "center", gap: 6, paddingVertical: 6, paddingHorizontal: 10, borderRadius: 12, backgroundColor: colors.offlineSurface },
  elapsed: { color: colors.textPrimary, fontSize: 14, fontWeight: "600", fontVariant: ["tabular-nums"] },
  videoIdentity: { maxWidth: 720, flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 12, paddingHorizontal: 10, paddingVertical: 8, borderRadius: 15, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.inputBorder, backgroundColor: colors.surface },
  videoIdentityCopy: { flex: 1, width: "auto", minWidth: 100, alignItems: "flex-start", gap: 2 },
  videoName: { fontSize: 17, letterSpacing: -0.2, textAlign: "left" },
  videoStatusTitle: { fontSize: 12, textAlign: "left" },
  videoMedia: { flexGrow: 1, minHeight: 300, maxWidth: 720, padding: 0, borderWidth: 0, backgroundColor: colors.background },
  media: { width: "100%", maxWidth: 460, padding: 14, borderRadius: 16, borderWidth: 1, borderColor: colors.inputBorder, backgroundColor: colors.white },
  reportAction: { minHeight: sizes.touchTarget, paddingHorizontal: 12, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 7 },
  reportText: { flexShrink: 1, color: colors.textSecondary, fontSize: 12, fontWeight: "600", textAlign: "center" },
  primaryAction: { width: "100%", minHeight: Math.max(54, sizes.touchTarget), paddingVertical: 8, paddingHorizontal: 12, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 9, borderRadius: 15, backgroundColor: colors.primaryButton },
  primaryVideo: { backgroundColor: colors.secondaryPressed },
  primaryActionText: { flexShrink: 1, textAlign: "center", color: colors.white, fontSize: 15, fontWeight: "700" },
  secondaryAction: { width: "100%", minHeight: Math.max(50, sizes.touchTarget), paddingVertical: 8, paddingHorizontal: 12, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, borderRadius: 15, borderWidth: 1, borderColor: colors.errorBorder, backgroundColor: colors.white },
  secondaryActionText: { flexShrink: 1, textAlign: "center", color: colors.error, fontSize: 14, fontWeight: "700" },
  cancelAction: { width: "100%", maxWidth: 480, minHeight: Math.max(52, sizes.touchTarget), paddingVertical: 8, paddingHorizontal: 12, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, borderRadius: 15, borderWidth: 1, borderColor: colors.errorBorder, backgroundColor: colors.callCancelSurface },
  cancelActionText: { flexShrink: 1, textAlign: "center", color: colors.error, fontSize: 14, fontWeight: "700" },
  activeControls: { width: "100%", flexDirection: "row", flexWrap: "wrap", alignItems: "stretch", justifyContent: "center", gap: 8 },
  mediaAction: { flex: 1, minWidth: 62, minHeight: Math.max(76, sizes.touchTarget), alignItems: "center", justifyContent: "center", paddingVertical: 4, paddingHorizontal: 2, gap: 6 },
  mediaActionRoomy: { flexBasis: "43%", flexGrow: 0 },
  controlPressed: { opacity: 0.72 },
  controlCircle: { width: 48, height: 48, borderRadius: 24, alignItems: "center", justifyContent: "center", backgroundColor: colors.offlineSurface, borderWidth: 1, borderColor: colors.inputBorder },
  controlCircleOff: { backgroundColor: colors.pinkSurface, borderColor: colors.pinkBorder },
  controlCircleSelected: { backgroundColor: colors.secondaryPressed, borderColor: colors.secondaryPressed },
  controlTextOff: { color: colors.primaryButton },
  endCircle: { width: 52, height: 52, borderRadius: 26, alignItems: "center", justifyContent: "center", backgroundColor: colors.error },
  endIcon: { transform: [{ rotate: "135deg" }] },
  mediaActionText: { color: colors.textPrimary, fontSize: 12, fontWeight: "600", textAlign: "center" },
  endCompact: { width: "auto", flex: 1, minWidth: 68, minHeight: Math.max(76, sizes.touchTarget), flexDirection: "column", gap: 5, paddingVertical: 2, paddingHorizontal: 2, backgroundColor: colors.surface },
  endCompactText: { color: colors.error, fontSize: 12, fontWeight: "700", textAlign: "center" },
  endAction: { width: "100%", minHeight: Math.max(54, sizes.touchTarget), paddingVertical: 8, paddingHorizontal: 12, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 9, borderRadius: 17, backgroundColor: colors.error },
});

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.surface }, aboutRoot: { backgroundColor: colors.background }, welcomeRoot: { backgroundColor: colors.background }, authRoot: { backgroundColor: colors.background }, wideShell: { flex: 1, flexDirection: "row" }, wideContent: { flex: 1, alignItems: "center" },
  brand: { minWidth: 62, height: 48, flexDirection: "row", alignItems: "center" },
  welcomeScroll: { flexGrow: 1, backgroundColor: colors.background, paddingHorizontal: 18, paddingTop: 12, paddingBottom: 22 }, eyebrow: { color: colors.primary, fontSize: 10, fontWeight: "800", letterSpacing: 1.25, marginBottom: 8 }, heading: { color: colors.textPrimary, fontSize: 23, fontWeight: "700" }, body: { color: colors.textMuted, fontSize: 14, lineHeight: 21 }, small: { color: colors.textMuted, fontSize: 12, lineHeight: 17 }, privacyText: { color: colors.textMuted, fontSize: 12, fontWeight: "600" },
  onboardingForm: { paddingTop: 20, paddingBottom: 36, gap: 14 }, onboardingCard: { gap: 16 }, onboardingLogout: { alignSelf: "center", paddingHorizontal: 16, paddingVertical: 10 }, profilePhotoPicker: { minHeight: 68, flexDirection: "row", alignItems: "center", gap: 12, borderWidth: 1, borderColor: colors.border, borderRadius: 16, backgroundColor: colors.white, padding: 9 }, profilePhotoPreview: { width: 52, height: 52, alignItems: "center", justifyContent: "center", overflow: "hidden", borderRadius: 26, backgroundColor: colors.pinkSurface }, profilePhotoImage: { width: 52, height: 52, borderRadius: 26 }, profilePhotoTitle: { color: colors.textPrimary, fontSize: 13, fontWeight: "800" },
  homePage: { paddingHorizontal: 18, paddingTop: 12, paddingBottom: 24, gap: 13 }, homeTopbar: { position: "relative", width: "100%", flexDirection: "row", alignItems: "center", gap: 7 }, homeIdentity: { width: 54, alignItems: "flex-start" }, homeLogoWrap: { position: "absolute", left: 0, right: 0, alignItems: "center", justifyContent: "center" },
  homeHero: { width: "100%", overflow: "hidden", borderRadius: 26, backgroundColor: colors.pinkSurface, borderWidth: 1, borderColor: colors.border, padding: 20, gap: 9 }, heroBubble: { position: "absolute", right: -40, top: 28, width: 175, height: 175, borderRadius: 90, backgroundColor: colors.pinkSurface }, homeHeroEyebrow: { color: colors.primaryPressed, fontSize: 9, fontWeight: "800", letterSpacing: 1.1 }, homeHeroTitle: { color: colors.textPrimary, fontSize: 26, lineHeight: 31, fontWeight: "800", letterSpacing: -0.45 }, homeHeroBody: { color: colors.textSecondary, fontSize: 13, lineHeight: 18 }, modeButtons: { flexDirection: "column", gap: 8, marginTop: 7 }, modeButton: { width: "100%", minHeight: 56, flexDirection: "row", justifyContent: "flex-start", alignItems: "center", gap: 11, borderRadius: 16, paddingHorizontal: 12, paddingVertical: 9 }, modeAudio: { backgroundColor: colors.white, borderWidth: 1, borderColor: colors.border }, modeVideo: { backgroundColor: colors.white, borderWidth: 1, borderColor: colors.inputBorder }, modeIconBubble: { width: 34, height: 34, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: colors.pinkSurface }, modeButtonText: { color: colors.textPrimary, fontSize: 12, fontWeight: "800" }, modeButtonHint: { color: colors.textSecondary, fontSize: 9, lineHeight: 13 },
  sectionHeading: { width: "100%", flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 }, textAction: { minHeight: sizes.touchTarget, flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 8 }, textActionLabel: { color: colors.primary, fontSize: 12, fontWeight: "800" }, randomButton: { minHeight: sizes.touchTarget, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, paddingHorizontal: 11, borderRadius: 13, borderWidth: 1, borderColor: colors.primary, backgroundColor: colors.white }, randomButtonLabel: { color: colors.primary, fontSize: 12, fontWeight: "800" }, homeEmpty: { minHeight: 62, width: "100%", flexDirection: "row", alignItems: "center", gap: 9, padding: 10, borderRadius: 15, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.border }, homeEmptyAction: { width: 34, height: 34, alignItems: "center", justifyContent: "center", borderRadius: 11, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.background }, homeCarousel: { flexGrow: 0, flexShrink: 0, alignSelf: "stretch" }, peopleCarousel: { alignItems: "flex-start", gap: 11, paddingVertical: 2, paddingRight: 4 }, personTile: { alignSelf: "flex-start", justifyContent: "flex-start", backgroundColor: colors.white, borderRadius: 18, borderWidth: 1, borderColor: colors.border, padding: 10, gap: 7 }, personTileProfile: { flexDirection: "row", alignItems: "center", gap: 8 }, homeAvatarWrap: { position: "relative", padding: 2, borderRadius: 28, backgroundColor: colors.pinkSurface }, homeStatusDot: { position: "absolute", right: 0, bottom: 1, width: 11, height: 11, borderWidth: 2, borderColor: colors.white, borderRadius: 6 }, homeStatusDotOnline: { backgroundColor: colors.success }, homeStatusDotOffline: { backgroundColor: colors.textMuted }, personTileMeta: { flex: 1, minWidth: 0, gap: 3 }, availabilityLine: { flexDirection: "row", alignItems: "center", gap: 5 }, availabilityDot: { width: 6, height: 6, borderRadius: 3 }, personLanguage: { color: colors.textSecondary, fontSize: 10, lineHeight: 14 }, offline: { color: colors.textSecondary, fontSize: 10, fontWeight: "700" }, homeCallActions: { width: "100%", flexDirection: "row", gap: 6, alignItems: "center" }, homeCallButton: { flex: 1, minWidth: 0, minHeight: sizes.button.minHeight, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 4, borderRadius: 12, paddingHorizontal: 5 }, homeCallDisabled: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border }, homeCallButtonText: { color: colors.white, fontSize: 10, fontWeight: "800" }, joinButton: { minHeight: sizes.touchTarget, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 7, borderRadius: 15, paddingHorizontal: 12 }, joinAudio: { backgroundColor: colors.primaryButton }, joinVideo: { backgroundColor: colors.secondary }, joinQuiet: { backgroundColor: colors.white }, joinButtonText: { color: colors.white, fontSize: 13, fontWeight: "800" }, joinQuietText: { color: colors.primaryPressed }, liveRoomCard: { minHeight: 108, justifyContent: "center", gap: 7, padding: 13, borderRadius: 18, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.border }, liveRoomTitleRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  roomTypesCarousel: { alignItems: "flex-start", gap: 10, paddingVertical: 2 }, roomTypeCard: { width: 108, height: 116, alignItems: "flex-start", justifyContent: "space-between", padding: 10, borderRadius: 16, borderWidth: 1, borderColor: colors.border }, roomTypeConnect: { backgroundColor: colors.pinkSurface, borderColor: colors.border }, roomTypeMaking: { backgroundColor: colors.blueSurface, borderColor: colors.blueSurface }, roomDecorOne: { position: "absolute", width: 125, height: 125, borderRadius: 70, right: -32, top: -37, backgroundColor: colors.pinkSurface }, roomDecorTwo: { position: "absolute", width: 125, height: 125, borderRadius: 70, right: -36, top: -34, backgroundColor: colors.blueSurface }, roomTypeIcon: { width: 40, height: 40, alignItems: "center", justifyContent: "center", borderRadius: 13, backgroundColor: colors.white }, roomTypeTitle: { maxWidth: 165, color: colors.textPrimary, fontSize: 15, fontWeight: "800" }, roomTypeCopy: { color: colors.textSecondary, fontSize: 10, lineHeight: 14 }, roomTypeCount: { color: colors.primary, fontSize: 10, fontWeight: "800" }, liveRoomStrip: { width: "100%", gap: 10, padding: 15, borderRadius: 20, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.border }, liveIndicator: { flexDirection: "row", alignItems: "center", gap: 5 }, liveDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: colors.success }, liveIndicatorText: { color: colors.success, fontSize: 9, fontWeight: "900", letterSpacing: 0.6 }, liveRoomRow: { minHeight: 58, flexDirection: "row", alignItems: "center", gap: 10, borderTopWidth: 1, borderColor: colors.border, paddingTop: 9 }, icebreakerCard: { width: "100%", minHeight: 76, flexDirection: "row", alignItems: "center", gap: 12, padding: 13, borderRadius: 18, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.border },
  connectFlatList: { flex: 1 }, connectListContent: { flexGrow: 1, paddingHorizontal: 17, paddingTop: 4, paddingBottom: 28 }, connectListHeader: { width: "100%", gap: 12, paddingBottom: 13 }, connectGridRow: { gap: 10 }, connectGridCard: { flex: 1, minWidth: 0, minHeight: 235, alignItems: "stretch", gap: 9, padding: 9, borderRadius: 18, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.white, elevation: 2 }, connectGridProfile: { alignItems: "stretch", gap: 7 }, connectCardPortrait: { position: "relative", width: "100%", height: 136, alignItems: "center", justifyContent: "center", overflow: "hidden", borderRadius: 14, backgroundColor: colors.pinkSurface }, connectNameStatusRow: { width: "100%", flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 5 }, connectStatusPill: { flexShrink: 1, maxWidth: "100%", minHeight: 24, flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 4 }, connectStatusDot: { width: 7, height: 7, borderRadius: 4 }, connectStatusText: { color: colors.textPrimary, fontSize: 12, lineHeight: 17, fontWeight: "700", flexShrink: 1 }, connectCardName: { flexShrink: 1, maxWidth: "100%", color: colors.textPrimary, fontSize: 15, lineHeight: 20, fontWeight: "800" }, connectLanguageRow: { minHeight: 24, flexDirection: "row", alignItems: "center", gap: 5 }, connectLanguageLabel: { flex: 1, color: colors.textSecondary, fontSize: 11, lineHeight: 15 }, connectViewProfile: { minHeight: 42, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 5, borderRadius: 12, backgroundColor: colors.offlineSurface }, connectViewProfileText: { color: colors.textPrimary, fontSize: 11, fontWeight: "800" }, discoveryModeFilters: { flexDirection: "row", gap: 8, paddingRight: 12 }, discoveryFilterChip: { minHeight: 36, alignItems: "center", justifyContent: "center", paddingHorizontal: 14, borderRadius: 20, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.white }, discoveryFilterSelected: { borderColor: colors.primary, backgroundColor: colors.primary }, discoveryFilterText: { color: colors.textSecondary, fontSize: 12, fontWeight: "700" }, discoveryFilterTextSelected: { color: colors.white }, connectEmpty: { width: "100%", alignItems: "center", gap: 12, paddingHorizontal: 20, paddingVertical: 24 }, connectFooterError: { width: "100%", gap: 8, paddingVertical: 12 }, connectPage: { flexGrow: 1, paddingHorizontal: 17, paddingTop: 12, paddingBottom: 28, gap: 13 }, connectHeader: { width: "100%", flexDirection: "row", alignItems: "center", gap: 8 }, connectSearchInput: { width: "100%", minHeight: 46, borderRadius: 13, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.white, color: colors.textPrimary, paddingHorizontal: 12, fontSize: 15 }, connectHero: { overflow: "hidden", borderRadius: 26, backgroundColor: colors.blueSurface, borderWidth: 1, borderColor: colors.blueSurface, padding: 20, gap: 9 }, connectHeroBubble: { position: "absolute", top: -34, right: -18, width: 160, height: 160, borderRadius: 90, backgroundColor: colors.blueSurface }, connectEyebrow: { color: colors.primaryPressed, fontSize: 9, fontWeight: "800", letterSpacing: 1.05 }, connectTitle: { color: colors.textPrimary, fontSize: 28, lineHeight: 34, fontWeight: "800", letterSpacing: -0.5 }, connectHeroBody: { maxWidth: 350, color: colors.textSecondary, fontSize: 13, lineHeight: 19 }, connectActions: { flexDirection: "row", gap: 7, alignItems: "center" }, connectModeAudio: { flex: 1, minHeight: 46, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 7, borderRadius: 14, backgroundColor: colors.primaryButton, paddingHorizontal: 8 }, connectModeVideo: { flex: 1, minHeight: 46, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 7, borderRadius: 14, backgroundColor: colors.secondary, paddingHorizontal: 8 }, connectModeText: { color: colors.white, fontSize: 11, fontWeight: "800" }, connectSimulation: { color: colors.textSecondary, fontSize: 9, marginTop: 1 }, filterCard: { gap: 16 }, filterActions: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", borderTopWidth: 1, borderColor: colors.border, paddingTop: 11 }, connectListRow: { width: "100%", minHeight: 84, flexDirection: "row", alignItems: "center", gap: 9, borderRadius: 17, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.white, padding: 10 }, connectListProfile: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 9 }, offlineBadge: { overflow: "hidden", color: colors.textSecondary, backgroundColor: colors.background, borderRadius: 30, paddingHorizontal: 10, paddingVertical: 6, fontSize: 10, fontWeight: "700" },
  connectPeopleGrid: { width: "100%", flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", rowGap: 11 }, connectPersonCard: { width: "31.5%", minWidth: 112, maxWidth: 190, alignItems: "center", justifyContent: "space-between", gap: 8, borderRadius: 19, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.white, padding: 12 }, connectPersonOffset: { marginTop: 9 }, connectPersonProfile: { width: "100%", alignItems: "center", gap: 5 }, connectAvatarWrap: { position: "relative", padding: 3, borderRadius: 45, borderWidth: 1, borderColor: colors.blueSurface }, statusDot: { position: "absolute", right: 2, bottom: 3, width: 11, height: 11, borderWidth: 2, borderColor: colors.white, borderRadius: 6 }, statusDotOnline: { backgroundColor: colors.success }, statusDotOffline: { backgroundColor: colors.textSecondary }, connectPersonName: { maxWidth: "100%", color: colors.textPrimary, fontSize: 12, fontWeight: "800" }, connectPersonLanguage: { maxWidth: "100%", color: colors.textSecondary, fontSize: 9, textAlign: "center" }, connectJoin: { minHeight: 34, alignSelf: "stretch", alignItems: "center", justifyContent: "center", borderRadius: 11, backgroundColor: colors.primary }, connectJoinOutline: { backgroundColor: colors.pinkSurface, borderWidth: 1, borderColor: colors.primary }, connectJoinLabel: { color: colors.white, fontSize: 11, fontWeight: "800" }, connectJoinLabelOutline: { color: colors.primaryPressed },
  form: { padding: 22, paddingTop: 14, paddingBottom: 35, gap: 14, width: "100%" }, back: { width: 40, height: 40, alignItems: "flex-start", justifyContent: "center", marginLeft: -5, marginBottom: 2 }, title: { color: colors.textPrimary, fontSize: 29, lineHeight: 35, fontWeight: "700", letterSpacing: -0.65 }, card: { backgroundColor: colors.white, borderRadius: radius.card, borderWidth: 1, borderColor: colors.border, padding: 17, gap: 14 }, field: { flex: 1, gap: 7 }, fieldLabel: { color: colors.textSecondary, fontSize: 13, fontWeight: "700" }, input: { minHeight: 50, borderRadius: 12, borderWidth: 1, borderColor: colors.border, color: colors.textPrimary, backgroundColor: colors.white, paddingHorizontal: 13, paddingVertical: 11, fontSize: 16 }, multiline: { minHeight: 88, textAlignVertical: "top" }, legalLink: { color: colors.primaryPressed, fontWeight: "700", textDecorationLine: "underline" },
  checkRow: { minHeight: 42, flexDirection: "row", alignItems: "center", gap: 10 }, checkbox: { width: 22, height: 22, borderWidth: 1.5, borderColor: colors.textMuted, borderRadius: 7, alignItems: "center", justifyContent: "center" }, checkboxOn: { borderColor: colors.primaryButton, backgroundColor: colors.primaryButton }, checkText: { flex: 1, color: colors.textSecondary, fontSize: 13, lineHeight: 18 },
  button: { minHeight: sizes.button.minHeight, borderRadius: 15, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 9, paddingHorizontal: 17, paddingVertical: 12 }, button_primary: { backgroundColor: colors.primaryButton }, buttonPrimaryPressed: { backgroundColor: colors.primaryPressed }, buttonPrimaryDisabled: { backgroundColor: colors.primaryDisabled }, button_dark: { backgroundColor: colors.textPrimary }, button_outline: { backgroundColor: colors.white, borderWidth: 1, borderColor: colors.border }, button_danger: { backgroundColor: colors.errorSurface, borderWidth: 1, borderColor: colors.errorBorder }, buttonText: { fontSize: 14, fontWeight: "700" }, buttonText_primary: { color: colors.white }, buttonText_dark: { color: colors.white }, buttonText_outline: { color: colors.primaryButton }, buttonText_danger: { color: colors.error }, pressed: { opacity: 0.78, transform: [{ scale: 0.99 }] }, disabled: { opacity: 0.5 },
  notice: { flexDirection: "row", alignItems: "flex-start", gap: 8, padding: 11, borderRadius: 13, backgroundColor: colors.pinkSurface, borderWidth: 1, borderColor: colors.border }, noticeError: { backgroundColor: colors.errorSurface, borderColor: colors.errorBorder }, noticeText: { flex: 1, color: colors.textSecondary, fontSize: 12, lineHeight: 17 },
  page: { paddingHorizontal: 21, paddingTop: 22, paddingBottom: 35, gap: 17 }, homeHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 }, iconButton: { width: 44, height: 44, borderRadius: 14, backgroundColor: colors.white, borderColor: colors.border, borderWidth: 1, alignItems: "center", justifyContent: "center" }, featureIcon: { width: 42, height: 42, borderRadius: 14, backgroundColor: colors.blueSurface, alignItems: "center", justifyContent: "center" }, featureTag: { color: colors.primaryButton, fontSize: 10, fontWeight: "800", letterSpacing: 1.25 }, featureTitle: { color: colors.textPrimary, fontSize: 20, fontWeight: "700", lineHeight: 25 }, audioCard: { backgroundColor: colors.pinkSurface, borderColor: colors.primary, padding: 19 }, videoCard: { backgroundColor: colors.blueSurface, borderColor: colors.secondary, padding: 19 }, rowBetween: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 }, sectionTitle: { color: colors.textPrimary, fontSize: 16, fontWeight: "700" },
  tabs: { minHeight: 72, backgroundColor: colors.white, borderTopWidth: 1, borderColor: colors.border, flexDirection: "row", alignItems: "center", justifyContent: "space-around", gap: 3, paddingHorizontal: 5, paddingBottom: Platform.OS === "ios" ? 5 : 1 }, rail: { width: 225, flexDirection: "column", alignItems: "stretch", justifyContent: "flex-start", borderTopWidth: 0, borderRightWidth: 1, paddingHorizontal: 13, paddingTop: 20 }, tab: { flex: 1, minWidth: 0, minHeight: sizes.button.minHeight, borderRadius: 14, alignItems: "center", justifyContent: "center", gap: 3, paddingHorizontal: 2 }, tabWide: { flex: 0, flexDirection: "row", justifyContent: "flex-start", gap: 13, paddingHorizontal: 13, marginBottom: 4 }, tabActive: { backgroundColor: colors.pinkSurface, borderRadius: 14 }, tabLabel: { color: colors.textMuted, fontSize: 10, fontWeight: "600" }, tabLabelActive: { color: colors.primaryButton, fontWeight: "800" },
  loading: { alignItems: "center", paddingVertical: 30, gap: 10 }, profileCard: { flexDirection: "row", alignItems: "center", gap: 12, borderRadius: radius.card, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.white, padding: 14 }, profileName: { color: colors.textPrimary, fontSize: 14, fontWeight: "700" }, online: { color: colors.success, fontSize: 10, fontWeight: "700" }, avatar: { backgroundColor: colors.pinkSurface, alignItems: "center", justifyContent: "center", borderWidth: 2, borderColor: colors.white }, onlineDot: { position: "absolute", right: 1, bottom: 3, width: 12, height: 12, borderRadius: 7, backgroundColor: colors.success, borderWidth: 2, borderColor: colors.white }, chips: { flexDirection: "row", flexWrap: "wrap", gap: 6 }, chip: { overflow: "hidden", borderRadius: 50, backgroundColor: colors.pinkSurface, paddingHorizontal: 8, paddingVertical: 4, color: colors.primaryButton, fontSize: 10, fontWeight: "700" }, chipViolet: { backgroundColor: colors.pinkSurface, color: colors.accent },
  profileHead: { flexDirection: "row", alignItems: "center", gap: 14 }, personHead: { alignItems: "center", gap: 5, paddingVertical: 12 }, socialCard: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 10 }, roomIcon: { width: 44, height: 44, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: colors.pinkSurface }, roomLive: { color: colors.success, backgroundColor: colors.successSurface, paddingHorizontal: 9, paddingVertical: 5, borderRadius: 30, fontSize: 10, fontWeight: "800", overflow: "hidden" }, roomPerson: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 10, borderTopWidth: 1, borderColor: colors.border, paddingTop: 12 }, roleBadge: { color: colors.primaryButton, backgroundColor: colors.pinkSurface, paddingHorizontal: 9, paddingVertical: 5, borderRadius: 30, fontSize: 10, fontWeight: "800", overflow: "hidden" }, reasonChip: { borderRadius: 40, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.background, paddingHorizontal: 11, paddingVertical: 9 }, reasonSelected: { borderColor: colors.primary, backgroundColor: colors.pinkSurface }, reasonText: { color: colors.textSecondary, fontSize: 11, fontWeight: "700" }, historyPage: { flexGrow: 1, width: "100%", paddingHorizontal: 20, paddingTop: 16, paddingBottom: 32, gap: 5 }, historyHeader: { width: "100%", flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 13 }, historyTitle: { color: colors.textPrimary, fontSize: 28, fontWeight: "800" }, historyDate: { color: colors.textSecondary, fontSize: 12, fontWeight: "800", overflow: "hidden", borderRadius: 20, backgroundColor: colors.background, paddingHorizontal: 11, paddingVertical: 5 }, recentDateSeparator: { width: "100%", flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 0, marginTop: 10, marginBottom: 4 }, recentDateRule: { flex: 1, height: 1, backgroundColor: colors.border }, recentCallRow: { width: "100%", minHeight: 84, flexDirection: "row", alignItems: "center", gap: 8, borderBottomWidth: 1, borderColor: colors.border, paddingVertical: 11 }, recentCallName: { color: colors.textPrimary, fontSize: 15, fontWeight: "600" }, recentCallMeta: { flexDirection: "row", alignItems: "center", gap: 5 }, recentCallLanguage: { maxWidth: 70, color: colors.textMuted, fontSize: 11 }, recentCallTime: { flexShrink: 1, color: colors.textMuted, fontSize: 11 }, recentFriendState: { minWidth: 47, alignItems: "center", justifyContent: "center" }, recentFriendStateText: { color: colors.textMuted, fontSize: 9, fontWeight: "700" }, recentOnlineActions: { flexDirection: "row", alignItems: "center", gap: 4 }, recentModeAction: { minWidth: 57, height: 34, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 3, paddingHorizontal: 5, borderRadius: 18, borderWidth: 1, borderColor: colors.primary, backgroundColor: colors.white }, recentModeLabel: { color: colors.primary, fontSize: 8, fontWeight: "800" }, recentCallCard: { width: "100%", gap: 10, padding: 12 }, recentCallMain: { flexDirection: "row", alignItems: "center", gap: 9 }, recentCallProfile: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 10 }, addFriendAction: { minHeight: 34, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 2, paddingHorizontal: 7, borderRadius: 12, borderWidth: 1, borderColor: colors.primary, backgroundColor: colors.white }, addFriendText: { color: colors.primary, fontSize: 10, fontWeight: "700" }, recentCallActions: { flexDirection: "row", alignItems: "center", gap: 7, borderTopWidth: 1, borderColor: colors.border, paddingTop: 8 }, recentAudioAction: { minHeight: 34, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 4, paddingHorizontal: 10, borderRadius: 11, borderWidth: 1, borderColor: colors.primary, backgroundColor: colors.white }, recentVideoAction: { minHeight: 34, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 4, paddingHorizontal: 10, borderRadius: 11, borderWidth: 1, borderColor: colors.secondary, backgroundColor: colors.white }, recentActionText: { color: colors.primary, fontSize: 11, fontWeight: "700" }, friendStateText: { color: colors.textMuted, fontSize: 10, fontWeight: "700" }, recentDirection: { marginLeft: "auto", color: colors.textMuted, fontSize: 10, fontWeight: "600" }, spinPage: { flexGrow: 1, alignItems: "center", paddingHorizontal: 22, paddingTop: 12, paddingBottom: 36, gap: 18 }, spinHeader: { width: "100%", flexDirection: "row", alignItems: "center", justifyContent: "space-between" }, spinPageTitle: { color: colors.textPrimary, fontSize: 20, fontWeight: "800" }, spinWheel: { width: 214, height: 214, alignItems: "center", justifyContent: "center", marginTop: 12, borderRadius: 108, borderWidth: 8, borderColor: colors.blueSurface, backgroundColor: colors.pinkSurface }, spinWheelRing: { width: 170, height: 170, alignItems: "center", justifyContent: "center", borderRadius: 86, borderWidth: 2, borderColor: colors.primary, backgroundColor: colors.white }, spinWheelCenter: { width: 128, height: 128, alignItems: "center", justifyContent: "center", borderRadius: 65, backgroundColor: colors.pinkSurface }, spinSparkle: { position: "absolute", right: 24, top: 21 }, spinLead: { color: colors.textPrimary, fontSize: 20, fontWeight: "800", textAlign: "center" }, spinDescription: { maxWidth: 350, color: colors.textSecondary, fontSize: 13, lineHeight: 19, textAlign: "center" }, spinRewards: { color: colors.textMuted, fontSize: 12, textAlign: "center" }, spinResult: { width: "100%", flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, padding: 12, borderRadius: 14, backgroundColor: colors.successSurface }, spinResultText: { color: colors.textPrimary, fontSize: 14, fontWeight: "700" }, spinPrimaryAction: { width: "100%", minHeight: 52, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, borderRadius: 16, backgroundColor: colors.primaryButton }, spinPrimaryText: { color: colors.white, fontSize: 15, fontWeight: "800" }, spinCooldown: { width: "100%", minHeight: 48, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, borderRadius: 15, backgroundColor: colors.background }, spinCooldownText: { color: colors.textSecondary, fontSize: 13, fontWeight: "700" }, spinDisclosure: { color: colors.textMuted, fontSize: 10, fontWeight: "800", letterSpacing: 0.8 }, callPage: { flexGrow: 1, alignItems: "center", paddingHorizontal: 21, paddingVertical: 17, gap: 15 }, callPill: { flexDirection: "row", alignItems: "center", gap: 7, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 40, backgroundColor: colors.pinkSurface }, callPillText: { color: colors.primaryButton, fontSize: 10, fontWeight: "800", letterSpacing: 0.8 }, callOrb: { width: 235, height: 235, borderRadius: 118, backgroundColor: colors.pinkSurface, borderWidth: 1, borderColor: colors.border, alignItems: "center", justifyContent: "center", marginTop: 10 }, bars: { position: "absolute", bottom: 11, flexDirection: "row", alignItems: "center", gap: 5 }, bar: { width: 5, borderRadius: 4, backgroundColor: colors.primary }, bodyCentered: { color: colors.textMuted, textAlign: "center", lineHeight: 20, maxWidth: 380 }, provider: { color: colors.accent, fontSize: 10, fontWeight: "700", marginTop: 3 }, callStatus: { color: colors.primaryButton, fontSize: 10, fontWeight: "800" }, settingRow: { minHeight: 52, borderBottomWidth: 1, borderColor: colors.border, flexDirection: "row", alignItems: "center", gap: 12 }, smallCentered: { color: colors.textMuted, fontSize: 11, textAlign: "center", marginTop: 14 },
  chatRoot: { flex: 1, alignItems: "center", backgroundColor: colors.surface }, chatHeader: { width: "100%", flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 18, paddingVertical: 10, borderBottomWidth: 1, borderColor: colors.border, backgroundColor: colors.white }, chatScroll: { flex: 1, width: "100%" }, chatMessages: { flexGrow: 1, width: "100%", padding: 16, gap: 12, alignSelf: "center", justifyContent: "flex-end" }, chatError: { width: "100%", paddingHorizontal: 16, paddingTop: 8 }, messageRow: { width: "100%", flexDirection: "row", justifyContent: "flex-start" }, messageRowMine: { justifyContent: "flex-end" }, messageBubble: { maxWidth: "84%", borderRadius: 18, paddingHorizontal: 14, paddingVertical: 10, gap: 6 }, messageMine: { backgroundColor: colors.pinkSurface, borderBottomRightRadius: 5 }, messageTheirs: { backgroundColor: colors.white, borderWidth: 1, borderColor: colors.border, borderBottomLeftRadius: 5 }, messageText: { color: colors.textPrimary, fontSize: 15, lineHeight: 21 }, messageTextMine: { color: colors.textPrimary }, messageTime: { alignSelf: "flex-end", color: colors.textMuted, fontSize: 10 }, messageTimeMine: { color: colors.textMuted }, chatComposer: { width: "100%", flexDirection: "row", alignItems: "flex-end", gap: 9, paddingHorizontal: 14, paddingVertical: 10, borderTopWidth: 1, borderColor: colors.border, backgroundColor: colors.white }, chatInput: { flex: 1, maxHeight: 112, minHeight: 48, borderRadius: 14, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, color: colors.textPrimary, paddingHorizontal: 13, paddingVertical: 12, fontSize: 15, textAlignVertical: "center" },
});

const profileStyles = StyleSheet.create({
  page: { flexGrow: 1, paddingHorizontal: 20, paddingTop: 8, paddingBottom: 36, gap: 16 },
  navigation: { minHeight: 50, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  backButton: { width: 48, height: 48, borderRadius: 24, alignItems: "center", justifyContent: "center", backgroundColor: colors.pinkSurface },
  back: { width: 40, height: 40, alignItems: "flex-start", justifyContent: "center" },
  navigationTitle: { color: colors.textPrimary, fontSize: 17, fontWeight: "800" },
  navigationSpacer: { width: 42 },
  logo: { flex: 1, height: 46, alignItems: "center", justifyContent: "center" },
  settingsButton: { width: 48, height: 48, borderRadius: 24, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, alignItems: "center", justifyContent: "center" },
  onlineStatus: { color: colors.success, fontSize: 12, fontWeight: "700" },
  identity: { flex: 1, minWidth: 0, gap: 3 },
  name: { color: colors.textPrimary, fontSize: 23, lineHeight: 29, fontWeight: "800", letterSpacing: -0.35 },
  copy: { color: colors.textSecondary, fontSize: 12, lineHeight: 17 },
  summaryGrid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  summaryCard: { flexGrow: 1, flexBasis: 230, minHeight: 82, flexDirection: "row", alignItems: "center", gap: 10, padding: 12, borderRadius: 17, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  summaryIcon: { width: 39, height: 39, alignItems: "center", justifyContent: "center", borderRadius: 14, backgroundColor: colors.pinkSurface },
  summaryTitle: { color: colors.textPrimary, fontSize: 14, fontWeight: "800" },
  summaryText: { color: colors.textSecondary, fontSize: 12, fontWeight: "600" },
  summaryDisclosure: { color: colors.textMuted, fontSize: 10 },
  detailsCard: { padding: 18, gap: 15 },
  presenceCard: { minHeight: 76, flexDirection: "row", alignItems: "center", gap: 11, padding: 12, borderRadius: 17, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.white },
  presenceIcon: { width: 38, height: 38, alignItems: "center", justifyContent: "center", borderRadius: 13 },
  presenceDot: { width: 13, height: 13, borderRadius: 7 },
  presenceCopy: { flex: 1, gap: 3 },
  presenceManage: { minHeight: 34, flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 9, borderRadius: 11, borderWidth: 1, backgroundColor: colors.white },
  presenceManageText: { fontSize: 11, fontWeight: "800" },
  sectionHeader: { gap: 4 },
  sectionTitle: { color: colors.textPrimary, fontSize: 15, fontWeight: "800" },
  sectionCopy: { color: colors.textSecondary, fontSize: 12, lineHeight: 17 },
  divider: { height: 1, backgroundColor: colors.border, marginVertical: 1 },
});
