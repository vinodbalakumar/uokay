import { Ionicons } from "@expo/vector-icons";
import type { CallMode, UserProfile } from "@uokay/contracts";
import React from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from "react-native";
import { LocalizedText as Text } from "./localization";
import { ProfileAvatar } from "./ProfileAvatar";
import { UOkayLogo } from "./UOkayLogo";
import { canStartProfileCall, connectProfileStatus } from "./connect-profile-state";
import type { NearbyDiscoveryResponse } from "./nearby-discovery";
import { colors, radius, sizes, spacing } from "./theme";

type Props = {
  response: NearbyDiscoveryResponse | null;
  loading: boolean;
  error: string;
  balance: number | null;
  balanceLoading: boolean;
  onRefresh: () => void;
  onLocationSettings: () => void;
  onWallet: () => void;
  onProfile: (profile: UserProfile) => void;
  onCall: (profile: UserProfile, mode: CallMode) => void;
};

export function NearbyFriendsScreen(props: Props) {
  const { width } = useWindowDimensions();
  const cardWidth = width >= 720 ? Math.min(width - 52, 780) : width - 32;
  const matches = props.response?.matches ?? [];
  const fallback = props.response?.languageFallback ?? [];

  return <View testID="nearby-friends-screen" style={styles.root}>
    <View style={[styles.content, { width: cardWidth }]}>
      <View style={styles.topbar}>
        <UOkayLogo width={92} height={44} />
        <View style={styles.topbarActions}>
          <View accessibilityLabel={`Demo UCoin balance: ${props.balance === null ? "not available" : props.balance.toLocaleString()}`} accessibilityRole="text" style={styles.balancePill}>
            <Ionicons name="ellipse" size={16} color={colors.coins} />
            <Text numberOfLines={1} style={styles.balanceText}>{props.balanceLoading ? "Loading" : props.balance === null ? "Unavailable" : props.balance.toLocaleString()}</Text>
            <Text style={styles.balanceUnit}>Demo UCoins</Text>
          </View>
          <Pressable testID="nearby-open-wallet" accessibilityRole="button" accessibilityLabel="Open UCoin options" onPress={props.onWallet} style={styles.walletAction}>
            <Ionicons name="add" size={20} color={colors.white} />
          </Pressable>
        </View>
      </View>
      <View style={styles.titleRow}>
        <View style={styles.titleCopy}>
          <Text style={styles.eyebrow}>UOKAY COMMUNITY</Text>
          <Text style={styles.title}>Nearby Friends</Text>
          <Text style={styles.subtitle}>People who chose to share an approximate city or state.</Text>
        </View>
        <Pressable testID="nearby-refresh" accessibilityRole="button" accessibilityLabel="Refresh nearby friends" disabled={props.loading} onPress={props.onRefresh} style={styles.refresh}>
          {props.loading ? <ActivityIndicator size="small" color={colors.primaryButton} /> : <Ionicons name="refresh-outline" size={20} color={colors.primaryButton} />}
        </Pressable>
      </View>
      <View accessibilityRole="tablist" accessibilityLabel="UOkay sections" style={styles.sectionSwitch}>
        <Pressable testID="uokay-nearby-section" accessibilityRole="tab" accessibilityState={{ selected: true }} onPress={props.onRefresh} style={[styles.sectionTab, styles.sectionTabActive]}>
          <Ionicons name="location-outline" size={16} color={colors.white} /><Text style={styles.sectionTabActiveText}>Nearby</Text>
        </Pressable>
        <Pressable testID="uokay-moments-section" accessibilityRole="tab" accessibilityLabel="Moments, coming soon" accessibilityState={{ selected: false, disabled: true }} disabled style={styles.sectionTab}>
          <Ionicons name="sparkles-outline" size={16} color={colors.textMuted} /><Text style={styles.sectionTabText}>Moments · soon</Text>
        </Pressable>
      </View>

      {props.error ? <View testID="nearby-error-state" accessibilityRole="alert" style={styles.notice}>
        <Ionicons name="cloud-offline-outline" size={20} color={colors.error} />
        <View style={styles.noticeCopy}><Text style={styles.noticeTitle}>Nearby friends unavailable</Text><Text style={styles.noticeBody}>{props.error}</Text></View>
        <Pressable accessibilityRole="button" accessibilityLabel="Retry nearby friends" onPress={props.onRefresh} style={styles.retry}><Text style={styles.retryText}>Retry</Text></Pressable>
      </View> : null}

      {!props.error && props.loading && !props.response ? <View testID="nearby-loading" style={styles.loading}><ActivityIndicator color={colors.primaryButton} /><Text style={styles.noticeBody}>Checking for nearby friends.</Text></View> : null}

      {!props.error && !props.loading && props.response?.status === "LOCATION_SHARING_DISABLED" ? <LocationNotice
        testID="nearby-location-sharing-disabled"
        icon="location-outline"
        title="Choose whether to share an approximate location"
        body="Nearby discovery uses your location only when automatic location and profile sharing are both enabled. Your exact location is never shown."
        onOpenSettings={props.onLocationSettings}
      /> : null}
      {!props.error && !props.loading && props.response?.status === "GPS_LOCATION_UNAVAILABLE" ? <LocationNotice
        testID="nearby-location-unavailable"
        icon="navigate-outline"
        title="Approximate location unavailable"
        body="Check your location settings while UOkay is open, or come back when an approximate city or state is available."
        onOpenSettings={props.onLocationSettings}
      /> : null}

      {matches.length > 0 ? <>
        <View testID="nearby-avatar-row" style={styles.sectionHeader}>
          <View style={styles.sectionTitleCopy}><Text style={styles.sectionTitle}>Nearby now</Text><Text style={styles.sectionSubtitle}>Approximate city or state match</Text></View>
          <View style={styles.countPill}><Text style={styles.countText}>{matches.length}</Text></View>
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.avatarRail} accessibilityLabel="Nearby friends">
          {matches.map(({ profile, matchScope }) => <Pressable key={profile.id} testID={`nearby-avatar-${profile.id}`} accessibilityRole="button" accessibilityLabel={`Open ${profile.nickname}'s profile, ${scopeText(matchScope)}, ${connectProfileStatus(profile)}`} onPress={() => props.onProfile(profile)} style={styles.avatarItem}>
            <View style={styles.avatarRing}><ProfileAvatar imageUri={profile.avatarUrl} fallbackImageUri={profile.defaultAvatar?.assetKey} displayName={profile.nickname} gender={profile.gender} size={54} online={profile.online && profile.presence === "AVAILABLE"} /></View>
            <Text numberOfLines={1} style={styles.avatarName}>{profile.nickname}</Text>
            <Text numberOfLines={1} style={styles.avatarStatus}>{profile.online && profile.presence === "AVAILABLE" ? "Available" : connectProfileStatus(profile)}</Text>
          </Pressable>)}
        </ScrollView>
        <View style={styles.matches}>
          {matches.map(({ profile, matchScope }) => <NearbyCard key={profile.id} profile={profile} scope={scopeText(matchScope)} onProfile={() => props.onProfile(profile)} onCall={props.onCall} />)}
        </View>
      </> : !props.error && !props.loading && props.response?.status === "NO_MATCHES" ? <View testID="nearby-no-matches" style={styles.emptyState}>
        <View style={styles.emptyIcon}><Ionicons name="people-outline" size={25} color={colors.primaryButton} /></View>
        <Text style={styles.emptyTitle}>No nearby friends yet</Text>
        <Text style={styles.emptyBody}>We couldn’t find an eligible city or state match right now. You can try again later.</Text>
        <Pressable accessibilityRole="button" onPress={props.onRefresh} style={styles.emptyRefresh}><Ionicons name="refresh-outline" size={17} color={colors.primaryButton} /><Text style={styles.emptyRefreshText}>Refresh</Text></Pressable>
      </View> : null}

      {fallback.length > 0 ? <View testID="nearby-language-fallback" style={styles.fallbackSection}>
        <View style={styles.sectionHeader}>
          <View style={styles.sectionTitleCopy}><Text style={styles.sectionTitle}>People with shared languages</Text><Text style={styles.sectionSubtitle}>Shown separately from nearby matches</Text></View>
          <Ionicons name="language-outline" size={20} color={colors.primaryButton} />
        </View>
        <View style={styles.matches}>{fallback.map(profile => <NearbyCard key={`language-${profile.id}`} profile={profile} scope="Language match" onProfile={() => props.onProfile(profile)} onCall={props.onCall} />)}</View>
      </View> : null}

      {props.response?.status === "READY" && matches.length === 0 ? <View testID="nearby-empty-ready" style={styles.emptyState}><Text style={styles.emptyTitle}>Nearby friends will appear here</Text><Text style={styles.emptyBody}>Pull to refresh to check again.</Text></View> : null}
    </View>
  </View>;
}

function scopeText(scope: "CITY" | "STATE") { return scope === "CITY" ? "Same city" : "Same state"; }

function LocationNotice({ testID, icon, title, body, onOpenSettings }: { testID: string; icon: keyof typeof Ionicons.glyphMap; title: string; body: string; onOpenSettings: () => void }) {
  return <View testID={testID} style={styles.locationNotice}>
    <View style={styles.locationIcon}><Ionicons name={icon} size={22} color={colors.primaryButton} /></View>
    <Text style={styles.locationTitle}>{title}</Text>
    <Text style={styles.locationBody}>{body}</Text>
    <Pressable testID="nearby-open-location-settings" accessibilityRole="button" onPress={onOpenSettings} style={styles.locationAction}><Text style={styles.locationActionText}>Review location settings</Text><Ionicons name="chevron-forward" size={16} color={colors.primaryButton} /></Pressable>
  </View>;
}

function NearbyCard({ profile, scope, onProfile, onCall }: { profile: UserProfile; scope: string; onProfile: () => void; onCall: (profile: UserProfile, mode: CallMode) => void }) {
  const audio = canStartProfileCall(profile, "AUDIO");
  const video = canStartProfileCall(profile, "VIDEO");
  const status = connectProfileStatus(profile);
  return <View testID={`nearby-card-${profile.id}`} style={styles.card}>
    <Pressable accessibilityRole="button" accessibilityLabel={`Open ${profile.nickname}'s profile`} onPress={onProfile} style={styles.profileButton}>
      <ProfileAvatar imageUri={profile.avatarUrl} fallbackImageUri={profile.defaultAvatar?.assetKey} displayName={profile.nickname} gender={profile.gender} size={52} online={profile.online && profile.presence === "AVAILABLE"} />
      <View style={styles.profileCopy}>
        <Text numberOfLines={1} style={styles.profileName}>{profile.nickname}</Text>
        <Text numberOfLines={1} style={styles.profileStatus}>{status}</Text>
        <View style={styles.scopePill}><Ionicons name="location-outline" size={12} color={colors.primaryButton} /><Text numberOfLines={1} style={styles.scopeText}>{scope}</Text></View>
      </View>
    </Pressable>
    <View style={styles.actions}>
      <ModeButton testID={`nearby-audio-${profile.id}`} enabled={audio} mode="AUDIO" onPress={() => onCall(profile, "AUDIO")} />
      <ModeButton testID={`nearby-video-${profile.id}`} enabled={video} mode="VIDEO" onPress={() => onCall(profile, "VIDEO")} />
    </View>
  </View>;
}

function ModeButton({ testID, mode, enabled, onPress }: { testID: string; mode: CallMode; enabled: boolean; onPress: () => void }) {
  const audio = mode === "AUDIO";
  const label = audio ? "Audio" : "Video";
  return <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={`${label} call ${enabled ? "available" : "unavailable"}`} accessibilityState={{ disabled: !enabled }} disabled={!enabled} onPress={onPress} style={[styles.modeButton, audio ? styles.audioButton : styles.videoButton, !enabled && styles.disabledButton]}>
    <Ionicons name={audio ? "call-outline" : "videocam-outline"} size={15} color={enabled ? audio ? colors.primaryButton : colors.secondaryPressed : colors.textMuted} />
    <Text style={[styles.modeLabel, enabled && (audio ? styles.audioLabel : styles.videoLabel)]}>{label}</Text>
  </Pressable>;
}

const styles = StyleSheet.create({
  root: { width: "100%", alignItems: "center" },
  content: { maxWidth: 840, gap: spacing.medium, paddingBottom: spacing.large },
  topbar: { minHeight: 50, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: spacing.small },
  topbarActions: { flexDirection: "row", alignItems: "center", gap: spacing.xsmall },
  balancePill: { minHeight: sizes.touchTarget, maxWidth: 200, flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 9, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.white },
  balanceText: { maxWidth: 60, color: colors.textPrimary, fontSize: 12, fontWeight: "800", flexShrink: 1 },
  balanceUnit: { color: colors.textSecondary, fontSize: 9, fontWeight: "700" },
  walletAction: { width: sizes.touchTarget, height: sizes.touchTarget, alignItems: "center", justifyContent: "center", borderRadius: radius.pill, backgroundColor: colors.primaryButton },
  titleRow: { flexDirection: "row", alignItems: "center", gap: spacing.small },
  titleCopy: { flex: 1, minWidth: 0, gap: 3 },
  eyebrow: { color: colors.primaryButton, fontSize: 10, fontWeight: "800", letterSpacing: 1.1 },
  title: { color: colors.textPrimary, fontSize: 24, lineHeight: 30, fontWeight: "800" },
  subtitle: { color: colors.textSecondary, fontSize: 12, lineHeight: 18 },
  refresh: { width: sizes.touchTarget, height: sizes.touchTarget, alignItems: "center", justifyContent: "center", borderRadius: 14, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.white },
  sectionSwitch: { flexDirection: "row", gap: spacing.xsmall, padding: spacing.xsmall, borderRadius: radius.pill, backgroundColor: colors.pinkSurfaceSoft },
  sectionTab: { flex: 1, minHeight: sizes.touchTarget, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, paddingHorizontal: spacing.small, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.white },
  sectionTabActive: { borderColor: colors.primaryButton, backgroundColor: colors.primaryButton },
  sectionTabText: { color: colors.textMuted, fontSize: 12, fontWeight: "700" },
  sectionTabActiveText: { color: colors.white, fontSize: 12, fontWeight: "800" },
  loading: { minHeight: 92, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 10, borderRadius: radius.card, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.white },
  notice: { minHeight: 68, flexDirection: "row", alignItems: "center", gap: spacing.small, padding: spacing.medium, borderRadius: 16, borderWidth: 1, borderColor: colors.errorBorder, backgroundColor: colors.errorSurface },
  noticeCopy: { flex: 1, minWidth: 0, gap: 2 },
  noticeTitle: { color: colors.textPrimary, fontSize: 13, fontWeight: "800" },
  noticeBody: { color: colors.textSecondary, fontSize: 12, lineHeight: 17 },
  retry: { minHeight: sizes.touchTarget, justifyContent: "center", paddingHorizontal: 4 },
  retryText: { color: colors.primaryButton, fontSize: 12, fontWeight: "800" },
  locationNotice: { alignItems: "center", gap: spacing.small, padding: spacing.large, borderRadius: radius.card, borderWidth: 1, borderColor: colors.pinkBorderSoft, backgroundColor: colors.pinkSurfaceSoft },
  locationIcon: { width: 44, height: 44, alignItems: "center", justifyContent: "center", borderRadius: 15, backgroundColor: colors.pinkSurface },
  locationTitle: { color: colors.textPrimary, fontSize: 16, lineHeight: 22, fontWeight: "800", textAlign: "center" },
  locationBody: { color: colors.textSecondary, fontSize: 12, lineHeight: 18, textAlign: "center" },
  locationAction: { minHeight: sizes.button.minHeight, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 5, paddingHorizontal: spacing.medium, borderRadius: 13, backgroundColor: colors.white },
  locationActionText: { color: colors.primaryButton, fontSize: 12, fontWeight: "800" },
  sectionHeader: { flexDirection: "row", alignItems: "center", gap: spacing.small, paddingTop: spacing.xsmall },
  sectionTitleCopy: { flex: 1, minWidth: 0, gap: 1 },
  sectionTitle: { color: colors.textPrimary, fontSize: 16, fontWeight: "800" },
  sectionSubtitle: { color: colors.textMuted, fontSize: 11, lineHeight: 16 },
  countPill: { minWidth: 30, height: 30, alignItems: "center", justifyContent: "center", paddingHorizontal: 8, borderRadius: radius.pill, backgroundColor: colors.pinkSurface },
  countText: { color: colors.primaryButton, fontSize: 12, fontWeight: "800" },
  avatarRail: { gap: spacing.small, paddingVertical: 2, paddingRight: spacing.small },
  avatarItem: { width: 82, alignItems: "center", gap: 2 },
  avatarRing: { padding: 3, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.pinkBorder, backgroundColor: colors.white },
  avatarName: { maxWidth: 82, color: colors.textPrimary, fontSize: 11, fontWeight: "700" },
  avatarStatus: { maxWidth: 82, color: colors.textMuted, fontSize: 9 },
  matches: { gap: spacing.small },
  card: { minHeight: 80, flexDirection: "row", alignItems: "center", gap: spacing.small, padding: spacing.small, borderRadius: 18, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.white },
  profileButton: { flex: 1, minWidth: 0, minHeight: sizes.touchTarget, flexDirection: "row", alignItems: "center", gap: spacing.small },
  profileCopy: { flex: 1, minWidth: 0, gap: 2 },
  profileName: { color: colors.textPrimary, fontSize: 14, fontWeight: "800" },
  profileStatus: { color: colors.textSecondary, fontSize: 10 },
  scopePill: { alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: 3, paddingHorizontal: 6, paddingVertical: 3, borderRadius: radius.pill, backgroundColor: colors.pinkSurfaceSoft },
  scopeText: { color: colors.primaryButton, fontSize: 9, fontWeight: "700" },
  actions: { flexDirection: "row", gap: spacing.xsmall },
  modeButton: { width: sizes.touchTarget, minHeight: sizes.touchTarget, alignItems: "center", justifyContent: "center", gap: 1, borderRadius: 13, borderWidth: 1 },
  audioButton: { borderColor: colors.pinkBorder, backgroundColor: colors.pinkSurface },
  videoButton: { borderColor: colors.blueBorder, backgroundColor: colors.blueSurface },
  disabledButton: { borderColor: colors.border, backgroundColor: colors.offlineSurface },
  modeLabel: { color: colors.textMuted, fontSize: 9, fontWeight: "700" },
  audioLabel: { color: colors.primaryButton },
  videoLabel: { color: colors.secondaryPressed },
  fallbackSection: { gap: spacing.small, paddingTop: spacing.small, borderTopWidth: 1, borderColor: colors.border },
  emptyState: { alignItems: "center", gap: spacing.small, padding: spacing.large, borderRadius: radius.card, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.white },
  emptyIcon: { width: 46, height: 46, alignItems: "center", justifyContent: "center", borderRadius: 16, backgroundColor: colors.pinkSurface },
  emptyTitle: { color: colors.textPrimary, fontSize: 15, fontWeight: "800", textAlign: "center" },
  emptyBody: { color: colors.textSecondary, fontSize: 12, lineHeight: 18, textAlign: "center" },
  emptyRefresh: { minHeight: sizes.touchTarget, flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 10 },
  emptyRefreshText: { color: colors.primaryButton, fontSize: 12, fontWeight: "800" },
});
