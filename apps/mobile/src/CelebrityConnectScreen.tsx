import { callerAllowsCallMode, callerCallModeDisabledHint } from "./caller-call-mode";
import { Ionicons } from "@expo/vector-icons";
import type { AuthSession, CallMode, CreatorDiscoveryProfile } from "@uokay/contracts";
import React, { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, FlatList, Pressable, StyleSheet, View } from "react-native";
import { ApiRequestError, followCreator, getCreatorDiscovery, unfollowCreator } from "./services/api";
import { ProfileAvatar } from "./ProfileAvatar";
import { colors, shadows } from "./theme";
import { LocalizedText as Text } from "./localization";
import { UOkayLogo } from "./UOkayLogo";
import { presenceColor, presenceLabel } from "./presence";

export type CelebrityConnectProps = {
  session: AuthSession;
  onBack: () => void;
  onJoinRoom?: (roomId: string, mediaMode: CallMode) => void;
  onCall?: (creator: CreatorDiscoveryProfile, mode: CallMode) => void;
};

/** Displays only API-approved creator profiles and server-reported room presence. */
export function CelebrityConnectScreen({ session, onBack, onJoinRoom, onCall }: CelebrityConnectProps) {
  const [creators, setCreators] = useState<CreatorDiscoveryProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busyCreatorId, setBusyCreatorId] = useState<string | null>(null);
  const [filter, setFilter] = useState<"ALL" | "LIVE" | "FOLLOWING">("ALL");
  const [error, setError] = useState("");

  const refresh = useCallback(async (pull = false) => {
    if (pull) setRefreshing(true); else setLoading(true);
    try {
      setCreators(await getCreatorDiscovery(session));
      setError("");
    } catch (cause) {
      setError(cause instanceof ApiRequestError ? cause.message : "Creator discovery is unavailable right now.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [session]);

  useEffect(() => { void refresh(); }, [refresh]);

  const toggleFollow = async (creator: CreatorDiscoveryProfile) => {
    setBusyCreatorId(creator.id);
    setError("");
    try {
      const result = creator.isFollowing
        ? await unfollowCreator(session, creator.id)
        : await followCreator(session, creator.id);
      setCreators(current => current.map(item => item.id === result.creatorId ? { ...item, isFollowing: result.isFollowing } : item));
    } catch (cause) {
      setError(cause instanceof ApiRequestError ? cause.message : "Could not update this follow right now.");
    } finally {
      setBusyCreatorId(null);
    }
  };

  const renderCreator = ({ item }: { item: CreatorDiscoveryProfile }) => {
    const statusText = item.liveRoom ? "Live now" : presenceLabel(item.presence);
    const statusColor = item.liveRoom ? colors.success : presenceColor(item.presence);
    const modes: CallMode[] = item.presence === "AVAILABLE" ? [
      ...(item.audioCallsEnabled ? ["AUDIO" as const] : []),
      ...(item.videoCallsEnabled ? ["VIDEO" as const] : []),
    ] : [];
    const followBusy = busyCreatorId === item.id;
    return <View style={styles.card}>
      <ProfileAvatar imageUri={item.avatarUrl} fallbackImageUri={item.defaultAvatar?.assetKey} displayName={item.displayName} gender={item.gender} variant="portrait" width={94} height={118} borderRadius={15} online={false} style={styles.portrait} />
      <View style={styles.creatorDetails}>
        <View style={styles.nameRow}><View style={styles.identity}><Text numberOfLines={1} style={styles.name}>{item.displayName}{item.age !== undefined ? <Text>, {item.age}</Text> : null}</Text><Text style={styles.creatorLabel}>Application approved · not identity verified</Text></View><Pressable accessibilityRole="button" accessibilityLabel={item.isFollowing ? `Unfollow ${item.displayName}` : `Follow ${item.displayName}`} accessibilityState={{ disabled: followBusy }} disabled={followBusy} onPress={() => void toggleFollow(item)} style={[styles.followIcon, item.isFollowing && styles.followingIcon, followBusy && styles.disabled]}>
          {followBusy ? <ActivityIndicator size="small" color={colors.primary} /> : <Ionicons name={item.isFollowing ? "heart" : "heart-outline"} size={18} color={colors.primary} />}
        </Pressable></View>
        <View style={styles.presenceRow}><View style={[styles.dot, { backgroundColor: statusColor }]} /><Text style={[styles.presence, { color: statusColor }]}>{statusText}</Text></View>
        {item.languages.length ? <View style={styles.metaRow}><Ionicons name="globe-outline" size={15} color={colors.textMuted} /><Text numberOfLines={2} style={styles.meta}>{item.languages.join(" · ")}</Text></View> : null}
        {item.liveRoom ? <View style={styles.roomRow}><Text numberOfLines={1} style={styles.roomTitle}>{item.liveRoom.title}</Text><Text style={styles.meta}>LIVE {item.liveRoom.mediaMode}</Text><Text style={styles.meta}>{item.liveRoom.viewerCount} watching · local LiveKit</Text></View> : null}
        {!item.liveRoom && item.bio?.trim() ? <Text numberOfLines={2} style={styles.bio}>{item.bio.trim()}</Text> : null}
        <View style={styles.actions}>
          {item.liveRoom && onJoinRoom ? <Pressable accessibilityRole="button" accessibilityLabel={`Join live ${item.liveRoom.mediaMode.toLowerCase()} broadcast ${item.liveRoom.title}`} onPress={() => onJoinRoom(item.liveRoom!.id, item.liveRoom!.mediaMode)} style={styles.join}><Ionicons name="radio" size={15} color={colors.white} /><Text style={styles.joinText}>Join Live</Text></Pressable> : null}
          {modes.length && onCall ? modes.map(mode => <Pressable key={mode} accessibilityRole="button" accessibilityHint={callerAllowsCallMode(session.user, mode) ? undefined : callerCallModeDisabledHint(mode)} accessibilityState={{ disabled: !callerAllowsCallMode(session.user, mode) }} disabled={!callerAllowsCallMode(session.user, mode)} onPress={() => onCall(item, mode)} style={[styles.call, mode === "AUDIO" ? styles.audio : styles.video, !callerAllowsCallMode(session.user, mode) && styles.disabled]}><Ionicons name={mode === "AUDIO" ? "call" : "videocam"} size={15} color={colors.white} /><Text style={styles.callText}>{mode === "AUDIO" ? "Audio Call" : "Video Call"}</Text></Pressable>) : null}
        </View>
      </View>
    </View>;
  };

  const visibleCreators = creators.filter(item => filter === "LIVE" ? Boolean(item.liveRoom) : filter === "FOLLOWING" ? item.isFollowing : true);
  const header = <>
    <View style={styles.header}>
      <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={onBack} style={styles.back}><Ionicons name="chevron-back" size={22} color={colors.textPrimary} /></Pressable>
      <View style={styles.logo}><UOkayLogo width={94} height={42} /></View>
      <Pressable accessibilityRole="button" accessibilityLabel="Refresh creator profiles" onPress={() => void refresh(true)} style={styles.back}><Ionicons name="refresh-outline" size={19} color={colors.primary} /></Pressable>
    </View>
    <View style={styles.hero}><View style={styles.heroIcon}><Ionicons name="trophy" size={25} color={colors.coins} /></View><View style={styles.heroCopy}><Text style={styles.heroTitle}>Celebrity Connect</Text><Text style={styles.heroSubtitle}>Talk to creators who are here on UOkay</Text></View><Ionicons name="mic" size={37} color={colors.white} /></View>
    <View style={styles.sectionHeading}><View><Text style={styles.title}>Creator Connect</Text><Text style={styles.meta}>Approved creator profiles · live rooms update from the service</Text></View></View>
    <View style={styles.filters}>{(["ALL", "LIVE", "FOLLOWING"] as const).map(value => <Pressable key={value} accessibilityRole="radio" accessibilityState={{ checked: filter === value }} onPress={() => setFilter(value)} style={[styles.filter, filter === value && styles.filterSelected]}><Text style={[styles.filterText, filter === value && styles.filterTextSelected]}>{value === "ALL" ? "All" : value === "LIVE" ? `Live Now${creators.some(item => item.liveRoom) ? ` (${creators.filter(item => item.liveRoom).length})` : ""}` : "Following"}</Text></Pressable>)}</View>
  </>;

  return <View style={styles.screen}>
    {error ? <View accessibilityRole="alert" style={styles.errorCard}><Text style={styles.error}>{error}</Text><Pressable accessibilityRole="button" onPress={() => void refresh()}><Text style={styles.retry}>Retry</Text></Pressable></View> : null}
    {loading && creators.length === 0 ? <View style={styles.loading}><ActivityIndicator color={colors.primary} /><Text style={styles.meta}>Loading approved creators…</Text></View> : null}
    {!loading && !error && visibleCreators.length === 0 ? <View style={styles.empty}><Ionicons name={filter === "LIVE" ? "radio-outline" : "people-outline"} size={28} color={colors.primary} /><Text style={styles.emptyTitle}>{filter === "LIVE" ? "No creators are live right now" : filter === "FOLLOWING" ? "You are not following creators yet" : "No approved creators yet"}</Text><Text style={styles.meta}>{filter === "LIVE" ? "Live broadcasts appear here only while the creator is connected." : "Creator profiles appear here after review. Demo previews are not shown as real creators."}</Text></View> : null}
    <FlatList data={visibleCreators} keyExtractor={item => item.id} renderItem={renderCreator} ListHeaderComponent={header} contentContainerStyle={styles.list} refreshing={refreshing} onRefresh={() => void refresh(true)} showsVerticalScrollIndicator={false} />
  </View>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background, paddingHorizontal: 18, paddingTop: 10 },
  header: { minHeight: 50, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10, marginBottom: 10 },
  back: { width: 42, height: 42, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: colors.white, borderWidth: 1, borderColor: colors.border },
  logo: { flex: 1, alignItems: "center", justifyContent: "center" },
  list: { gap: 11, paddingBottom: 26 },
  hero: { minHeight: 92, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 15, paddingVertical: 13, borderRadius: 20, backgroundColor: colors.primaryButton, marginBottom: 14 },
  heroIcon: { width: 48, height: 48, alignItems: "center", justifyContent: "center", borderRadius: 16, backgroundColor: colors.white },
  heroCopy: { flex: 1, gap: 4 },
  heroTitle: { color: colors.white, fontSize: 18, fontWeight: "900" },
  heroSubtitle: { color: colors.white, opacity: 0.92, fontSize: 11, lineHeight: 15 },
  sectionHeading: { marginBottom: 10 },
  title: { color: colors.textPrimary, fontSize: 21, lineHeight: 26, fontWeight: "800" },
  filters: { flexDirection: "row", gap: 8, marginBottom: 12 },
  filter: { minHeight: 36, alignItems: "center", justifyContent: "center", paddingHorizontal: 15, borderRadius: 20, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.white },
  filterSelected: { borderColor: colors.primary, backgroundColor: colors.primary },
  filterText: { color: colors.textSecondary, fontSize: 12, fontWeight: "700" },
  filterTextSelected: { color: colors.white },
  card: { minHeight: 142, flexDirection: "row", gap: 11, padding: 10, borderRadius: 19, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.border, ...shadows.card },
  portrait: { alignSelf: "stretch" },
  creatorDetails: { flex: 1, justifyContent: "center", gap: 7, minWidth: 0 },
  nameRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  identity: { flex: 1, minWidth: 0, gap: 3 },
  name: { color: colors.textPrimary, fontSize: 15, fontWeight: "800" },
  creatorLabel: { color: colors.textMuted, fontSize: 10, fontWeight: "600" },
  meta: { color: colors.textMuted, fontSize: 11, lineHeight: 15 },
  liveSummary: { gap: 2, paddingHorizontal: 8, paddingVertical: 6, borderRadius: 11, backgroundColor: colors.pinkSurface },
  presenceRow: { flexDirection: "row", alignItems: "center", gap: 5 },
  dot: { width: 7, height: 7, borderRadius: 4 },
  presence: { fontSize: 11, fontWeight: "700" },
  followIcon: { width: 34, height: 34, alignItems: "center", justifyContent: "center", borderRadius: 12, backgroundColor: colors.pinkSurface },
  followingIcon: { backgroundColor: colors.white, borderWidth: 1, borderColor: colors.primary },
  disabled: { opacity: 0.6 },
  metaRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  bio: { color: colors.textSecondary, fontSize: 13, lineHeight: 18 },
  roomRow: { minHeight: 62, flexDirection: "column", alignItems: "flex-start", justifyContent: "center", gap: 3, padding: 10, borderRadius: 14, backgroundColor: colors.pinkSurface },
  roomCopy: { flex: 1, minWidth: 0, gap: 2 },
  roomTitle: { color: colors.textPrimary, fontSize: 13, fontWeight: "800" },
  join: { minHeight: 34, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 5, paddingHorizontal: 10, borderRadius: 12, backgroundColor: colors.primary },
  joinText: { color: colors.white, fontWeight: "800", fontSize: 12 },
  actions: { flexDirection: "row", gap: 6, flexWrap: "wrap" },
  call: { flex: 1, minHeight: 42, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, borderRadius: 13 },
  audio: { backgroundColor: colors.primaryButton },
  video: { backgroundColor: colors.secondary },
  callText: { color: colors.white, fontSize: 12, fontWeight: "800" },
  availabilityNote: { color: colors.textMuted, fontSize: 11, lineHeight: 16 },
  loading: { paddingVertical: 30, alignItems: "center", gap: 10 },
  empty: { paddingVertical: 34, paddingHorizontal: 18, alignItems: "center", gap: 8 },
  emptyTitle: { color: colors.textPrimary, fontSize: 16, fontWeight: "800" },
  errorCard: { flexDirection: "row", alignItems: "center", gap: 10, padding: 10, borderRadius: 13, backgroundColor: colors.errorSurface },
  error: { flex: 1, color: colors.error, fontSize: 12 },
  retry: { color: colors.primary, fontWeight: "800", fontSize: 12 },
});
