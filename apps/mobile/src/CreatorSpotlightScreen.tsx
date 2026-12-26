import { callerAllowsCallMode, callerCallModeDisabledHint } from "./caller-call-mode";
import { Ionicons } from "@expo/vector-icons";
import type { AuthSession, CallMode, CreatorDiscoveryProfile } from "@uokay/contracts";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, FlatList, StyleSheet, View, useWindowDimensions } from "react-native";
import { ApiRequestError, getCreatorDiscovery } from "./services/api";
import { ProfileAvatar } from "./ProfileAvatar";
import { LocalizedPressable as Pressable, LocalizedText as Text, LocalizedTextInput as TextInput } from "./localization";
import { UOkayLogo } from "./UOkayLogo";
import { colors, radius, shadows, sizes, typography } from "./theme";
import { presenceColor, presenceLabel } from "./presence";
import { RoomFeatureArtwork } from "./RoomFeatureArtwork";
import { filterCreatorDirectory } from "./creator-discovery-view";

export type CreatorSpotlightScreenProps = {
  session: AuthSession;
  onBack: () => void;
  onRequestIntro: (creator: CreatorDiscoveryProfile, mode: CallMode) => Promise<void>;
  onReport: (creator: CreatorDiscoveryProfile) => void;
  onBlock: (creator: CreatorDiscoveryProfile) => void;
};

/** Independent creator introductions. A card's portrait and description come from the authenticated creator directory. */
export function CreatorSpotlightScreen({ session, onBack, onRequestIntro, onReport, onBlock }: CreatorSpotlightScreenProps) {
  const { width } = useWindowDimensions();
  const [measuredWidth, setMeasuredWidth] = useState(0);
  const [creators, setCreators] = useState<CreatorDiscoveryProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [requestError, setRequestError] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const requestLock = useRef(false);
  const [query, setQuery] = useState("");
  const [availableOnly, setAvailableOnly] = useState(false);
  const columns = (measuredWidth || width) >= 760 ? 2 : 1;

  const refresh = useCallback(async (pull = false) => {
    if (pull) setRefreshing(true); else setLoading(true);
    try { setCreators(await getCreatorDiscovery(session, 50)); setError(""); }
    catch (cause) { setError(cause instanceof ApiRequestError ? cause.message : "Spotlight creator discovery is unavailable right now."); }
    finally { setLoading(false); setRefreshing(false); }
  }, [session]);
  useEffect(() => { void refresh(); }, [refresh]);

  const requestIntro = async (creator: CreatorDiscoveryProfile, mode: CallMode) => {
    if (requestLock.current) return;
    requestLock.current = true;
    setBusyId(creator.id);
    setRequestError("");
    try { await onRequestIntro(creator, mode); }
    catch { setRequestError("Could not send an introduction request. Please try again."); }
    finally { requestLock.current = false; setBusyId(null); }
  };

  const featured = useMemo(() => filterCreatorDirectory(creators, availableOnly ? "AVAILABLE" : "ALL", query).sort((a, b) => {
    const online = Number(b.presence === "AVAILABLE") - Number(a.presence === "AVAILABLE");
    return online || a.displayName.localeCompare(b.displayName);
  }), [creators, availableOnly, query]);

  const renderCreator = ({ item }: { item: CreatorDiscoveryProfile }) => {
    const eligible = !error && item.presence === "AVAILABLE";
    const audio = eligible && item.audioCallsEnabled && callerAllowsCallMode(session.user, "AUDIO");
    const video = eligible && item.videoCallsEnabled && callerAllowsCallMode(session.user, "VIDEO");
    const isQaOnly = item.qaTemporary === true || (item.featuredCelebrity === true && item.celebrityApproved !== true);
    return <View style={[styles.card, columns === 2 && styles.cardWide]}>
      <View style={styles.identity}>
        <ProfileAvatar imageUri={item.avatarUrl} fallbackImageUri={item.defaultAvatar?.assetKey} displayName={item.displayName} gender={item.gender} variant="portrait" width={94} height={116} borderRadius={14} online={false} />
        <View style={styles.identityCopy}>
          <Text translateContent={false} numberOfLines={2} style={styles.name}>{item.displayName}</Text>
          {item.celebrityApproved === true ? <View accessibilityLabel="Administrator-approved celebrity, not identity verification" style={styles.badge}><Ionicons name="star" size={13} color={colors.secondaryPressed} /><Text style={styles.badgeText}>Celebrity</Text></View> : null}
          <Text style={styles.applicationLabel}>{isQaOnly ? "Temporary QA creator access" : "Creator application approved · not identity verified"}</Text>
          <View style={styles.presenceLine}><View style={[styles.dot, { backgroundColor: !error ? presenceColor(item.presence) : colors.offlineStatus }]} /><Text style={styles.status}>{!error ? presenceLabel(item.presence) : "Status unavailable"}</Text></View>
          {item.languages.length > 0 ? <View style={styles.metaRow}><Ionicons name="globe-outline" size={15} color={colors.textSecondary} /><Text translateContent={false} numberOfLines={2} style={styles.meta}>{item.languages.join(" · ")}</Text></View> : null}
          {item.showLocation && item.locationName ? <View style={styles.metaRow}><Ionicons name="location-outline" size={15} color={colors.textSecondary} /><Text translateContent={false} numberOfLines={1} style={styles.meta}>{item.locationName}</Text></View> : null}
        </View>
      </View>
      <View style={styles.preview}>
        <View style={styles.previewLabel}><Ionicons name="chatbubble-outline" size={17} color={colors.secondaryPressed} /><Text style={styles.previewTitle}>Creator introduction</Text></View>
        {item.bio?.trim() ? <Text translateContent={false} numberOfLines={4} style={styles.bio}>{item.bio.trim()}</Text> : <Text style={styles.meta}>No creator introduction provided.</Text>}
      </View>
      <View style={styles.actions}>
        <Pressable accessibilityRole="button" accessibilityLabel={`Request audio intro with ${item.displayName}; they must accept the incoming call`} accessibilityHint={callerAllowsCallMode(session.user, "AUDIO") ? undefined : callerCallModeDisabledHint("AUDIO")} accessibilityState={{ disabled: !audio || busyId !== null }} disabled={!audio || busyId !== null} onPress={() => void requestIntro(item, "AUDIO")} style={[styles.action, styles.audioAction, !audio && styles.disabled]}>
          {busyId === item.id ? <ActivityIndicator size="small" color={colors.primaryButton} /> : <Ionicons name="call-outline" size={19} color={audio ? colors.primaryButton : colors.textMuted} />}<Text style={[styles.actionText, styles.audioText, !audio && styles.disabledText]}>{audio ? "Audio intro" : "Audio unavailable"}</Text>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={`Request video intro with ${item.displayName}; they must accept the incoming call`} accessibilityHint={callerAllowsCallMode(session.user, "VIDEO") ? undefined : callerCallModeDisabledHint("VIDEO")} accessibilityState={{ disabled: !video || busyId !== null }} disabled={!video || busyId !== null} onPress={() => void requestIntro(item, "VIDEO")} style={[styles.action, styles.videoAction, !video && styles.disabled]}>
          {busyId === item.id ? <ActivityIndicator size="small" color={colors.secondaryPressed} /> : <Ionicons name="videocam-outline" size={19} color={video ? colors.secondaryPressed : colors.textMuted} />}<Text style={[styles.actionText, styles.videoText, !video && styles.disabledText]}>{video ? "Video intro" : "Video unavailable"}</Text>
        </Pressable>
      </View>
      <View style={styles.safetyActions}>
        <Text style={styles.callNote}>Request only · creator accepts first.</Text>
        <Pressable accessibilityRole="button" accessibilityLabel={`Report ${item.displayName}`} onPress={() => onReport(item)} style={styles.safetyButton}><Ionicons name="flag-outline" size={16} color={colors.textSecondary} /><Text style={styles.safetyText}>Report</Text></Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={`Block ${item.displayName}`} onPress={() => onBlock(item)} style={styles.safetyButton}><Ionicons name="ban-outline" size={16} color={colors.textSecondary} /><Text style={styles.safetyText}>Block</Text></Pressable>
      </View>
    </View>;
  };

  const header = <>
    <View style={styles.header}>
      <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={onBack} style={styles.iconButton}><Ionicons name="chevron-back" size={22} color={colors.textPrimary} /></Pressable>
      <View style={styles.logo}><UOkayLogo width={94} height={42} /></View>
      <Pressable accessibilityRole="button" accessibilityLabel="Refresh Spotlight" disabled={refreshing} onPress={() => void refresh(true)} style={styles.iconButton}>{refreshing ? <ActivityIndicator size="small" color={colors.primaryButton} /> : <Ionicons name="refresh-outline" size={20} color={colors.primaryButton} />}</Pressable>
    </View>
    <View style={styles.hero}>
      <View style={styles.heroCopy}>
        <View style={styles.heroLabel}><Ionicons name="sparkles-outline" size={15} color={colors.roomFeature.goldHighlight} /><Text style={styles.heroLabelText}>CREATOR INTRODUCTIONS</Text></View>
        <Text accessibilityRole="header" style={styles.heroTitle}>Spotlight</Text>
        <Text style={styles.heroSubtitle}>Discover creators. Request a personal introduction.</Text>
      </View>
      <RoomFeatureArtwork kind="spotlight" style={styles.heroArtwork} />
    </View>
    <View style={styles.disclosure}><Ionicons name="information-circle-outline" size={22} color={colors.secondaryPressed} /><View style={styles.disclosureCopy}><Text style={styles.disclosureTitle}>An introduction starts with consent</Text><Text style={styles.meta}>Creator supplied content. Ask permission before reposting. Spotlight does not offer investments, returns, or payouts.</Text></View></View>
    <View style={styles.search}><Ionicons name="search-outline" size={20} color={colors.textSecondary} /><TextInput testID="spotlight-search" value={query} onChangeText={setQuery} accessibilityLabel="Search creator name or language" placeholder="Search creator or language" placeholderTextColor={colors.textMuted} autoCorrect={false} maxLength={80} style={styles.searchInput} />{query.length > 0 ? <Pressable accessibilityRole="button" accessibilityLabel="Clear search" onPress={() => setQuery("")} style={styles.iconButton}><Ionicons name="close" size={19} color={colors.textSecondary} /></Pressable> : null}</View>
    <View style={styles.filters}>{[false, true].map(only => <Pressable key={String(only)} accessibilityRole="radio" accessibilityState={{ checked: availableOnly === only }} onPress={() => setAvailableOnly(only)} style={[styles.filter, availableOnly === only && styles.filterSelected]}><Text style={[styles.filterText, availableOnly === only && styles.filterTextSelected]}>{only ? "Available" : "All creators"}</Text></Pressable>)}</View>
    <View style={styles.section}><Text style={styles.sectionTitle}>Discover creators</Text>{!loading && !error ? <Text style={styles.count}>{featured.length}</Text> : null}</View>
    {error ? <View accessibilityRole="alert" style={styles.errorCard}><Text style={styles.error}>{error}</Text><Pressable accessibilityRole="button" onPress={() => void refresh()} style={styles.retryButton}><Text style={styles.retry}>Try again</Text></Pressable></View> : null}
    {requestError ? <View accessibilityRole="alert" style={styles.errorCard}><Text style={styles.error}>{requestError}</Text><Pressable accessibilityRole="button" accessibilityLabel="Dismiss introduction error" onPress={() => setRequestError("")} style={styles.retryButton}><Ionicons name="close" size={19} color={colors.error} /></Pressable></View> : null}
  </>;

  const empty = loading ? <View style={styles.empty}><ActivityIndicator color={colors.primaryButton} /><Text style={styles.emptyTitle}>Loading creator profiles.</Text></View>
    : error ? undefined : <View style={styles.empty}><RoomFeatureArtwork kind="spotlight" style={styles.emptyArtwork} /><Text style={styles.emptyTitle}>{query.trim() ? "No matching creators" : availableOnly ? "No creators are available right now" : "Spotlight is quiet right now"}</Text><Text style={styles.emptyCopy}>{query.trim() ? "Try a different name or language." : "Approved creator profiles appear here when available."}</Text><Pressable accessibilityRole="button" onPress={query.trim() ? () => setQuery("") : () => void refresh(true)} style={styles.retryButton}><Text style={styles.retry}>{query.trim() ? "Clear search" : "Refresh"}</Text></Pressable></View>;

  return <View testID="spotlight-directory" style={styles.screen} onLayout={event => setMeasuredWidth(event.nativeEvent.layout.width)}><FlatList data={featured} key={columns} numColumns={columns} keyExtractor={item => item.id} renderItem={renderCreator} ListHeaderComponent={header} ListEmptyComponent={empty} contentContainerStyle={styles.list} columnWrapperStyle={columns === 2 ? styles.columns : undefined} refreshing={refreshing} onRefresh={() => void refresh(true)} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" style={styles.directory} /></View>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, alignItems: "center", backgroundColor: colors.background },
  directory: { flex: 1, width: "100%", maxWidth: 1040 },
  list: { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 24, gap: 13 },
  columns: { gap: 12, alignItems: "flex-start" },
  header: { minHeight: 52, flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 12 },
  iconButton: { width: sizes.touchTarget, height: sizes.touchTarget, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: colors.white, borderWidth: 1, borderColor: colors.border },
  logo: { flex: 1, alignItems: "center" },
  hero: { flexDirection: "row", alignItems: "center", minHeight: 130, padding: 16, gap: 12, overflow: "hidden", borderRadius: radius.card, backgroundColor: colors.textPrimary, marginBottom: 12 },
  heroCopy: { flex: 1, minWidth: 0, gap: 6 },
  heroLabel: { flexDirection: "row", alignItems: "center", gap: 4 },
  heroLabelText: { ...typography.sectionLabel, fontSize: 10, lineHeight: 16, color: colors.roomFeature.goldHighlight },
  heroTitle: { color: colors.white, fontSize: 26, lineHeight: 32, fontWeight: "800" },
  heroSubtitle: { color: colors.blueSurface, fontSize: 13, lineHeight: 19 },
  heroArtwork: { width: 102, height: 106, borderRadius: 15, overflow: "hidden" },
  disclosure: { flexDirection: "row", alignItems: "flex-start", gap: 10, padding: 13, borderRadius: 14, backgroundColor: colors.blueSurface, borderWidth: 1, borderColor: colors.blueBorder, marginBottom: 13 },
  disclosureCopy: { flex: 1, minWidth: 0, gap: 4 },
  disclosureTitle: { color: colors.textPrimary, fontSize: 14, lineHeight: 19, fontWeight: "700" },
  search: { flexDirection: "row", alignItems: "center", minHeight: 50, gap: 8, paddingLeft: 13, borderRadius: 14, borderWidth: 1, borderColor: colors.inputBorder, backgroundColor: colors.white, marginBottom: 12 },
  searchInput: { flex: 1, minWidth: 0, minHeight: 50, paddingVertical: 10, paddingRight: 8, color: colors.textPrimary, fontSize: 15 },
  filters: { flexDirection: "row", gap: 8, flexWrap: "wrap", marginBottom: 14 },
  filter: { minHeight: sizes.touchTarget, paddingHorizontal: 14, justifyContent: "center", borderRadius: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.white },
  filterSelected: { borderColor: colors.textPrimary, backgroundColor: colors.textPrimary },
  filterText: { color: colors.textSecondary, fontSize: 13, fontWeight: "600" },
  filterTextSelected: { color: colors.white },
  section: { flexDirection: "row", alignItems: "center", gap: 8 },
  sectionTitle: { ...typography.sectionTitle, flex: 1, color: colors.textPrimary, fontSize: 20 },
  count: { color: colors.textSecondary, fontSize: 13, fontWeight: "700" },
  card: { gap: 12, padding: 14, borderRadius: radius.card, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.border, ...shadows.card },
  cardWide: { flex: 1, minWidth: 0 },
  identity: { flexDirection: "row", alignItems: "flex-start", gap: 12 },
  identityCopy: { flex: 1, minWidth: 0, gap: 5 },
  name: { color: colors.textPrimary, fontSize: 18, lineHeight: 23, fontWeight: "700" },
  applicationLabel: { color: colors.textSecondary, fontSize: 11, lineHeight: 16, fontWeight: "500" },
  badge: { flexDirection: "row", alignItems: "center", alignSelf: "flex-start", gap: 4, paddingHorizontal: 7, paddingVertical: 4, borderRadius: 7, backgroundColor: colors.blueSurface },
  badgeText: { color: colors.secondaryPressed, fontSize: 11, fontWeight: "700" },
  presenceLine: { flexDirection: "row", alignItems: "center", gap: 5, alignSelf: "flex-start", backgroundColor: colors.offlineSurface, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 7 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  status: { color: colors.textPrimary, fontSize: 12, fontWeight: "700" },
  metaRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  meta: { flexShrink: 1, color: colors.textSecondary, fontSize: 13, lineHeight: 19 },
  preview: { gap: 7, padding: 12, borderRadius: 12, borderWidth: 1, borderColor: colors.blueBorder, backgroundColor: colors.blueSurface },
  previewLabel: { flexDirection: "row", alignItems: "center", gap: 7 },
  previewTitle: { color: colors.secondaryPressed, fontSize: 13, fontWeight: "700" },
  bio: { color: colors.textPrimary, fontSize: 14, lineHeight: 20 },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  action: { minHeight: sizes.touchTarget, flexGrow: 1, flexBasis: 122, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, paddingHorizontal: 10, borderRadius: 12, borderWidth: 1 },
  audioAction: { backgroundColor: colors.pinkSurface, borderColor: colors.callButtonAudioBorder },
  videoAction: { backgroundColor: colors.blueSurface, borderColor: colors.callButtonVideoBorder },
  actionText: { fontSize: 13, fontWeight: "700", textAlign: "center" },
  audioText: { color: colors.primaryButton },
  videoText: { color: colors.secondaryPressed },
  disabled: { backgroundColor: colors.offlineSurface, borderColor: colors.inputBorder },
  disabledText: { color: colors.textMuted },
  safetyActions: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 6, paddingTop: 3, borderTopWidth: 1, borderColor: colors.divider },
  callNote: { flex: 1, minWidth: 100, color: colors.textSecondary, fontSize: 11, lineHeight: 16 },
  safetyButton: { minHeight: sizes.touchTarget, flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 5 },
  safetyText: { color: colors.textSecondary, fontSize: 12, fontWeight: "600" },
  empty: { alignItems: "center", gap: 10, padding: 22, borderRadius: radius.card, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.border },
  emptyArtwork: { width: 88, height: 74, borderRadius: 12, overflow: "hidden" },
  emptyTitle: { color: colors.textPrimary, fontSize: 17, lineHeight: 23, fontWeight: "700", textAlign: "center" },
  emptyCopy: { color: colors.textSecondary, fontSize: 13, lineHeight: 19, textAlign: "center" },
  errorCard: { flexDirection: "row", alignItems: "center", gap: 10, padding: 12, borderRadius: 14, marginTop: 10, backgroundColor: colors.errorSurface, borderWidth: 1, borderColor: colors.errorBorder },
  error: { flex: 1, color: colors.error, fontSize: 13, lineHeight: 19 },
  retryButton: { minHeight: sizes.touchTarget, minWidth: sizes.touchTarget, justifyContent: "center", alignItems: "center", paddingHorizontal: 12 },
  retry: { color: colors.primaryButton, fontSize: 13, fontWeight: "700" },
});
