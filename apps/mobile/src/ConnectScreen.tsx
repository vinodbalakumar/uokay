import { Ionicons } from "@expo/vector-icons";
import type { CallMode, SpinStatus, UserProfile } from "@uokay/contracts";
import React, { memo, useCallback, useMemo } from "react";
import { ActivityIndicator, FlatList, Pressable, StyleSheet, View, useWindowDimensions } from "react-native";
import { ProfileAvatar } from "./ProfileAvatar";
import { LocalizedText as Text } from "./localization";
import { UOkayLogo } from "./UOkayLogo";
import { canStartProfileCall, connectColumnCount, connectProfileLocation, connectProfilePhotoSize, prioritizeAvailableProfiles } from "./connect-profile-state";
import { colors, radius, shadows } from "./theme";

export type ConnectScreenProps = {
  profiles: UserProfile[];
  loading: boolean;
  loadingMore: boolean;
  hasMore: boolean;
  error: string;
  notice: string;
  noticeError: boolean;
  balance: number | null;
  balanceLoading: boolean;
  spinStatus: SpinStatus | null;
  matchingMode: CallMode | null;
  callBusy: boolean;
  enabledMatchModes: CallMode[];
  favouriteIds?: ReadonlySet<string>;
  onRefresh: () => void;
  onLoadMore: () => void;
  onOpenWallet: () => void;
  onOpenSpin: () => void;
  onOpenProfile: (profile: UserProfile) => void;
  onCall: (profile: UserProfile, mode: CallMode) => void;
  onMatch: (mode: CallMode) => void;
  onCancelMatch: () => void;
  onToggleFavourite?: (profile: UserProfile) => void;
};

const online = (profile: UserProfile) => profile.presence === "AVAILABLE" && profile.online;
const busy = (profile: UserProfile) => profile.presence === "BUSY";

const ProfileCard = memo(function ProfileCard({
  profile,
  favourite,
  disabled,
  onOpen,
  onCall,
  onFavourite,
}: {
  profile: UserProfile;
  favourite: boolean;
  disabled: boolean;
  onOpen: () => void;
  onCall: (mode: CallMode) => void;
  onFavourite?: () => void;
}) {
  const { width: screenWidth, height: screenHeight } = useWindowDimensions();
  const portrait = connectProfilePhotoSize(screenWidth, screenHeight);
  const locationName = connectProfileLocation(profile.showLocation, profile.locationName);
  const isOnline = online(profile);
  const isBusy = busy(profile);
  const callEnabled = isOnline && profile.presence === "AVAILABLE";
  const callButton = (mode: CallMode) => {
    const enabled = callEnabled && canStartProfileCall(profile, mode);
    return <Pressable
      key={mode}
      accessibilityRole="button"
      accessibilityLabel={`${mode === "AUDIO" ? "Audio" : "Video"} call ${enabled ? "available" : "unavailable"} for ${profile.nickname}`}
      accessibilityState={{ disabled: !enabled || disabled }}
      disabled={!enabled || disabled}
      onPress={() => onCall(mode)}
      style={({ pressed }) => [styles.callButton, mode === "AUDIO" ? styles.audioButton : styles.videoButton, (!enabled || disabled) && styles.callDisabled, pressed && styles.pressed]}
    >
      <Ionicons name={mode === "AUDIO" ? "call-outline" : "videocam-outline"} size={18} color={enabled ? colors.white : colors.textMuted} />
      <Text style={[styles.callLabel, enabled && styles.enabledCallLabel]}>{mode === "AUDIO" ? "Audio" : "Video"}</Text>
    </Pressable>;
  };

  return <View style={styles.card}>
    <View style={[styles.photoFrame, { width: portrait.width, height: portrait.height }]}>
      <Pressable accessibilityRole="button" accessibilityLabel={`View ${profile.nickname}'s profile`} onPress={onOpen} style={StyleSheet.absoluteFill}>
        <ProfileAvatar imageUri={profile.avatarUrl} fallbackImageUri={profile.defaultAvatar?.assetKey} displayName={profile.nickname} gender={profile.gender} variant="portrait" width={portrait.width} height={portrait.height} borderRadius={0} />
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={onFavourite ? `${favourite ? "Remove" : "Add"} ${profile.nickname} ${favourite ? "from" : "to"} favourites` : "Favourites unavailable"}
        accessibilityState={{ disabled: !onFavourite }}
        disabled={!onFavourite}
        onPress={onFavourite}
        style={styles.favouriteButton}
      >
        <Ionicons name={favourite ? "heart" : "heart-outline"} size={21} color={colors.primary} />
      </Pressable>
    </View>
    <View style={styles.cardBody}>
      <Pressable accessibilityRole="button" accessibilityLabel={`Open ${profile.nickname}'s profile`} onPress={onOpen} style={styles.identity}>
        <View style={styles.nameLine}>
          <Text numberOfLines={1} style={styles.name}>{profile.nickname}</Text>
          {isOnline ? <View accessibilityRole="text" accessibilityLabel="Online" style={styles.onlineStatus}><View style={styles.onlineDot} /><Text style={styles.onlineText}>Online</Text></View> : null}
        </View>
        {locationName ? <View style={styles.metaLine}><Ionicons name="location-outline" size={15} color={colors.textMuted} /><Text numberOfLines={1} style={styles.meta}>{locationName}</Text></View> : null}
      </Pressable>
      {profile.languages.length ? <View style={styles.metaLine}><Ionicons name="globe-outline" size={15} color={colors.textMuted} /><Text numberOfLines={1} style={styles.meta}>{profile.languages.join(" · ")}</Text></View> : null}
      {profile.interests.length ? <View style={styles.interests}>{profile.interests.slice(0, 2).map(interest => <View key={interest} style={styles.interestChip}><Text numberOfLines={1} style={styles.interestText}>{interest}</Text></View>)}</View> : null}
      {!isOnline ? <View style={[styles.availability, isBusy ? styles.busySurface : styles.offlineSurface]}>
        <View style={[styles.availabilityDot, { backgroundColor: isBusy ? colors.warning : colors.offlineStatus }]} />
        <Text style={[styles.availabilityText, isBusy && styles.busyText]}>{isBusy ? "Currently on a call" : "Offline"}</Text>
      </View> : null}
      <View style={styles.callRow}>{callButton("AUDIO")}{callButton("VIDEO")}</View>
    </View>
  </View>;
});

export function ConnectScreen(props: ConnectScreenProps) {
  const { width, height } = useWindowDimensions();
  const columns = connectColumnCount(width, height);
  const data = useMemo(() => {
    return prioritizeAvailableProfiles(props.profiles);
  }, [props.profiles]);
  const renderItem = useCallback(({ item }: { item: UserProfile }) => <ProfileCard
    profile={item}
    favourite={props.favouriteIds?.has(item.id) ?? false}
    disabled={props.callBusy || props.matchingMode !== null}
    onOpen={() => props.onOpenProfile(item)}
    onCall={mode => props.onCall(item, mode)}
    onFavourite={props.onToggleFavourite ? () => props.onToggleFavourite?.(item) : undefined}
  />, [props.callBusy, props.favouriteIds, props.matchingMode, props.onCall, props.onOpenProfile, props.onToggleFavourite]);

  const header = <View style={styles.header}>
    <View style={styles.topbar}>
      <UOkayLogo width={90} height={42} />
      <View style={styles.topbarActions}>
        <View accessibilityLabel={`Demo UCoin balance: ${props.balance === null ? "not available" : props.balance.toLocaleString()}`} accessibilityRole="text" style={styles.balancePill}>
          <Ionicons name="ellipse" size={17} color={colors.coins} />
          <Text style={styles.balanceText}>{props.balanceLoading ? "…" : props.balance === null ? "—" : props.balance.toLocaleString()}</Text>
          <Text style={styles.balanceUnit}>Demo UCoins</Text>
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel="Open UCoin options" onPress={props.onOpenWallet} style={styles.addCoins}>
          <Ionicons name="add" size={21} color={colors.white} />
        </Pressable>
      </View>
    </View>
    <View style={styles.heading}><Text style={styles.title}>Connect</Text><Text style={styles.subtitle}>Find someone to talk with</Text></View>
    <Pressable accessibilityRole="button" accessibilityLabel={`Open Spin and Win. ${props.spinStatus?.eligible ? "A free spin is available." : "Daily rewards are waiting."}`} onPress={props.onOpenSpin} style={styles.spinBanner}>
      <View style={styles.spinIcon}><Ionicons name="sparkles" size={22} color={colors.primary} /></View>
      <View style={styles.spinCopy}><Text style={styles.spinTitle}>Spin the Wheel. Win Big Rewards!</Text><Text style={styles.spinSubtitle}>{props.spinStatus?.eligible ? "A free spin is ready for you" : "Daily rewards are waiting"}</Text></View>
      <Ionicons name="chevron-forward" size={19} color={colors.white} />
    </Pressable>
    <View style={styles.feedHeading}><View><Text style={styles.feedTitle}>People to meet</Text><Text style={styles.feedSubtitle}>Profiles and availability from UOkay</Text></View><Pressable accessibilityRole="button" accessibilityLabel="Refresh profiles" disabled={props.loading} onPress={props.onRefresh} style={styles.refresh}><Ionicons name="refresh-outline" size={20} color={colors.primary} /></Pressable></View>
    {props.error ? <View accessibilityRole="alert" style={styles.errorBox}><Text style={styles.errorText}>{props.error}</Text><Pressable accessibilityRole="button" onPress={props.onRefresh}><Text style={styles.retryText}>Retry</Text></Pressable></View> : null}
    {props.notice ? <View accessibilityRole={props.noticeError ? "alert" : "text"} style={[styles.noticeBox, props.noticeError && styles.errorBox]}><Text style={[styles.noticeText, props.noticeError && styles.errorText]}>{props.notice}</Text></View> : null}
  </View>;

  const empty = props.loading && data.length === 0
    ? <View style={styles.empty}><ActivityIndicator color={colors.primary} /><Text style={styles.emptyTitle}>Finding people to meet…</Text></View>
    : <View style={styles.empty}><Ionicons name={props.error ? "cloud-offline-outline" : "people-outline"} size={30} color={colors.primary} /><Text style={styles.emptyTitle}>{props.error ? "Connect is unavailable" : "No profiles available right now"}</Text><Text style={styles.emptyCopy}>{props.error ? "Check your connection and try again." : "People appear here when eligible profiles are available."}</Text><Pressable accessibilityRole="button" onPress={props.onRefresh} style={styles.emptyRetry}><Text style={styles.emptyRetryText}>Refresh</Text></Pressable></View>;

  return <View style={styles.screen}>
    <FlatList
      key={`connect-${columns}`}
      data={data}
      numColumns={columns}
      keyExtractor={profile => profile.id}
      renderItem={renderItem}
      ListHeaderComponent={header}
      ListEmptyComponent={empty}
      ItemSeparatorComponent={() => <View style={{ height: 14 }} />}
      columnWrapperStyle={columns === 2 ? styles.column : undefined}
      contentContainerStyle={styles.listContent}
      refreshing={props.loading && data.length > 0}
      onRefresh={props.onRefresh}
      onEndReached={props.onLoadMore}
      onEndReachedThreshold={0.5}
      ListFooterComponent={props.loadingMore ? <ActivityIndicator color={colors.primary} style={{ marginVertical: 20 }} /> : props.hasMore && data.length ? <Text style={styles.moreHint}>More people appear as you scroll</Text> : undefined}
      initialNumToRender={4}
      maxToRenderPerBatch={6}
      windowSize={7}
      removeClippedSubviews
      showsVerticalScrollIndicator={false}
    />
    <View style={styles.matchDock}>
      {props.matchingMode ? <View accessibilityLiveRegion="polite" style={styles.matchingRow}><ActivityIndicator size="small" color={colors.white} /><Text style={styles.matchingText}>Finding an available {props.matchingMode.toLowerCase()} match…</Text><Pressable accessibilityRole="button" accessibilityLabel="Cancel matching" onPress={props.onCancelMatch} style={styles.cancelMatch}><Text style={styles.cancelText}>Cancel</Text></Pressable></View> : <>
        <View style={styles.matchIntro}><Ionicons name="sparkles" size={18} color={colors.white} /><Text style={styles.matchIntroText}>Find my UOkay match</Text></View>
        <View style={styles.matchActions}>
          {props.enabledMatchModes.includes("AUDIO") ? <Pressable accessibilityRole="button" accessibilityLabel="Find an audio match" disabled={props.callBusy} onPress={() => props.onMatch("AUDIO")} style={[styles.matchButton, styles.matchAudio, props.callBusy && styles.matchDisabled]}><Ionicons name="call" size={21} color={colors.white} /></Pressable> : null}
          {props.enabledMatchModes.includes("VIDEO") ? <Pressable accessibilityRole="button" accessibilityLabel="Find a video match" disabled={props.callBusy} onPress={() => props.onMatch("VIDEO")} style={[styles.matchButton, styles.matchVideo, props.callBusy && styles.matchDisabled]}><Ionicons name="videocam" size={21} color={colors.white} /></Pressable> : null}
          {!props.enabledMatchModes.length ? <Text style={styles.matchUnavailable}>Calls are off in your preferences</Text> : null}
        </View>
      </>}
    </View>
  </View>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  listContent: { flexGrow: 1, width: "100%", maxWidth: 980, alignSelf: "center", paddingHorizontal: 16, paddingTop: 4, paddingBottom: 128, gap: 14 },
  header: { gap: 15, paddingBottom: 1 },
  topbar: { minHeight: 48, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 },
  topbarActions: { flexDirection: "row", alignItems: "center", gap: 7 },
  balancePill: { minHeight: 38, flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 9, borderRadius: radius.pill, backgroundColor: colors.pinkSurface, borderWidth: 1, borderColor: colors.border },
  balanceText: { maxWidth: 72, color: colors.textPrimary, fontSize: 13, fontWeight: "800" },
  balanceUnit: { color: colors.textSecondary, fontSize: 10, fontWeight: "700" },
  addCoins: { width: 38, height: 38, alignItems: "center", justifyContent: "center", borderRadius: radius.pill, backgroundColor: colors.primary },
  heading: { gap: 1 },
  title: { color: colors.textPrimary, fontSize: 26, lineHeight: 32, fontWeight: "900" },
  subtitle: { color: colors.textSecondary, fontSize: 13 },
  spinBanner: { minHeight: 74, flexDirection: "row", alignItems: "center", gap: 11, paddingHorizontal: 13, paddingVertical: 10, borderRadius: 19, backgroundColor: colors.primaryButton },
  spinIcon: { width: 44, height: 44, alignItems: "center", justifyContent: "center", borderRadius: 15, backgroundColor: colors.white },
  spinCopy: { flex: 1, gap: 3 },
  spinTitle: { color: colors.white, fontSize: 14, fontWeight: "900" },
  spinSubtitle: { color: colors.white, opacity: 0.88, fontSize: 11 },
  feedHeading: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  feedTitle: { color: colors.textPrimary, fontSize: 20, fontWeight: "800" },
  feedSubtitle: { color: colors.textMuted, fontSize: 11, marginTop: 2 },
  refresh: { width: 40, height: 40, alignItems: "center", justifyContent: "center", borderRadius: 14, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.white },
  card: { flex: 1, minWidth: 0, overflow: "hidden", flexDirection: "row", alignItems: "stretch", borderRadius: radius.card, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.white, ...shadows.card },
  photoFrame: { flexShrink: 0, overflow: "hidden", backgroundColor: colors.pinkSurface },
  favouriteButton: { position: "absolute", top: 7, right: 7, width: 44, height: 44, alignItems: "center", justifyContent: "center", borderRadius: 22, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.white },
  cardBody: { flex: 1, minWidth: 0, justifyContent: "center", gap: 5, paddingHorizontal: 10, paddingVertical: 8 },
  identity: { minWidth: 0, gap: 3 },
  nameLine: { minHeight: 26, flexDirection: "row", alignItems: "center", gap: 6 },
  name: { flexShrink: 1, color: colors.textPrimary, fontSize: 17, fontWeight: "800" },
  onlineStatus: { flexDirection: "row", alignItems: "center", gap: 5 },
  onlineDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: colors.success },
  onlineText: { color: colors.success, fontSize: 11, fontWeight: "700" },
  metaLine: { minWidth: 0, flexDirection: "row", alignItems: "center", gap: 5 },
  meta: { flex: 1, color: colors.textSecondary, fontSize: 11, lineHeight: 15 },
  interests: { minWidth: 0, flexDirection: "row", flexWrap: "nowrap", gap: 4, overflow: "hidden" },
  interestChip: { maxWidth: "50%", minWidth: 0, paddingHorizontal: 7, paddingVertical: 3, borderRadius: radius.pill, backgroundColor: colors.pinkSurface },
  interestText: { color: colors.textPrimary, fontSize: 9, fontWeight: "700" },
  availability: { minHeight: 22, flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 7, borderRadius: 9 },
  busySurface: { backgroundColor: colors.busySurface },
  offlineSurface: { backgroundColor: colors.offlineSurface },
  availabilityDot: { width: 7, height: 7, borderRadius: 4 },
  availabilityText: { color: colors.textSecondary, fontSize: 10, fontWeight: "700" },
  busyText: { color: colors.textPrimary },
  callRow: { flexDirection: "row", gap: 6, paddingTop: 1 },
  callButton: { flex: 1, minWidth: 0, minHeight: 44, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 5, borderRadius: 12 },
  audioButton: { backgroundColor: colors.primaryButton },
  videoButton: { backgroundColor: colors.secondary },
  callDisabled: { backgroundColor: colors.offlineSurface },
  callLabel: { color: colors.textMuted, fontSize: 11, fontWeight: "800" },
  enabledCallLabel: { color: colors.white },
  pressed: { opacity: 0.8 },
  column: { gap: 14 },
  matchDock: { position: "absolute", left: 16, right: 16, bottom: 8, maxWidth: 948, alignSelf: "center", minHeight: 66, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8, paddingVertical: 9, paddingHorizontal: 13, borderRadius: 20, backgroundColor: colors.primaryButton, ...shadows.card, elevation: 5 },
  matchIntro: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 8 },
  matchIntroText: { flexShrink: 1, color: colors.white, fontSize: 14, fontWeight: "900" },
  matchActions: { flexDirection: "row", gap: 7 },
  matchButton: { width: 44, height: 44, alignItems: "center", justifyContent: "center", borderRadius: 14 },
  matchAudio: { backgroundColor: colors.primary },
  matchVideo: { backgroundColor: colors.secondary },
  matchDisabled: { opacity: 0.6 },
  matchUnavailable: { maxWidth: 130, color: colors.white, fontSize: 10, fontWeight: "700", textAlign: "right" },
  matchingRow: { flex: 1, flexDirection: "row", alignItems: "center", gap: 10 },
  matchingText: { flex: 1, color: colors.white, fontSize: 13, fontWeight: "800" },
  cancelMatch: { minHeight: 40, alignItems: "center", justifyContent: "center", paddingHorizontal: 13, borderRadius: 13, backgroundColor: colors.white },
  cancelText: { color: colors.primaryButton, fontSize: 12, fontWeight: "900" },
  moreHint: { color: colors.textMuted, fontSize: 11, textAlign: "center", marginVertical: 16 },
  errorBox: { flexDirection: "row", alignItems: "center", gap: 8, padding: 10, borderRadius: 12, backgroundColor: colors.errorSurface },
  noticeBox: { padding: 10, borderRadius: 12, backgroundColor: colors.pinkSurface },
  noticeText: { color: colors.textPrimary, fontSize: 12 },
  errorText: { flex: 1, color: colors.error, fontSize: 12 },
  retryText: { color: colors.primaryButton, fontSize: 12, fontWeight: "800" },
  empty: { minHeight: 180, alignItems: "center", justifyContent: "center", gap: 8, padding: 24 },
  emptyTitle: { color: colors.textPrimary, fontSize: 16, fontWeight: "800", textAlign: "center" },
  emptyCopy: { color: colors.textSecondary, fontSize: 12, textAlign: "center" },
  emptyRetry: { minHeight: 40, justifyContent: "center", paddingHorizontal: 17, marginTop: 3, borderRadius: 13, backgroundColor: colors.pinkSurface },
  emptyRetryText: { color: colors.primaryButton, fontSize: 12, fontWeight: "800" },
});
