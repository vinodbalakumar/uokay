import { callerAllowsCallMode, callerCallModeDisabledHint } from "./caller-call-mode";
import { Ionicons } from "@expo/vector-icons";
import type { AuthSession, CallMode, CreatorDiscoveryProfile } from "@uokay/contracts";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, FlatList, Pressable, StyleSheet, View, useWindowDimensions } from "react-native";
import { ApiRequestError, getCreatorDiscovery } from "./services/api";
import { ProfileAvatar } from "./ProfileAvatar";
import { LocalizedText as Text } from "./localization";
import { UOkayLogo } from "./UOkayLogo";
import { colors, radius, shadows, sizes } from "./theme";
import { presenceColor, presenceLabel } from "./presence";

export type CreatorSpotlightScreenProps = {
  session: AuthSession;
  onBack: () => void;
  onRequestIntro: (creator: CreatorDiscoveryProfile, mode: CallMode) => Promise<void>;
  onReport: (creator: CreatorDiscoveryProfile) => void;
  onBlock: (creator: CreatorDiscoveryProfile) => void;
};

/** Independent Spotlight discovery. Every card is sourced from the approved creator API. */
export function CreatorSpotlightScreen({ session, onBack, onRequestIntro, onReport, onBlock }: CreatorSpotlightScreenProps) {
  const { width } = useWindowDimensions();
  const [creators, setCreators] = useState<CreatorDiscoveryProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const columns = width >= 720 ? 2 : 1;

  const refresh = useCallback(async (pull = false) => {
    if (pull) setRefreshing(true); else setLoading(true);
    try { setCreators(await getCreatorDiscovery(session, 50)); setError(""); }
    catch (cause) { setError(cause instanceof ApiRequestError ? cause.message : "Spotlight creator discovery is unavailable right now."); }
    finally { setLoading(false); setRefreshing(false); }
  }, [session]);
  useEffect(() => { void refresh(); }, [refresh]);

  const requestIntro = async (creator: CreatorDiscoveryProfile, mode: CallMode) => {
    setBusyId(creator.id);
    try { await onRequestIntro(creator, mode); }
    finally { setBusyId(null); }
  };

  const featured = useMemo(() => [...creators].sort((a, b) => {
    const online = Number(b.presence === "AVAILABLE") - Number(a.presence === "AVAILABLE");
    return online || a.displayName.localeCompare(b.displayName);
  }), [creators]);

  const renderCreator = ({ item }: { item: CreatorDiscoveryProfile }) => {
    const eligible = item.presence === "AVAILABLE";
    const audio = eligible && item.audioCallsEnabled && callerAllowsCallMode(session.user, "AUDIO");
    const video = eligible && item.videoCallsEnabled && callerAllowsCallMode(session.user, "VIDEO");
    return <View style={[styles.card, columns === 2 && styles.cardWide]}>
      <View style={styles.identity}>
        <ProfileAvatar imageUri={item.avatarUrl} fallbackImageUri={item.defaultAvatar?.assetKey} displayName={item.displayName} gender={item.gender} variant="portrait" width={86} height={108} borderRadius={14} online={false} />
        <View style={styles.identityCopy}>
          <Text translateContent={false} numberOfLines={2} style={styles.name}>{item.displayName}</Text>
          <Text style={styles.applicationLabel}>{item.qaTemporary ? "Temporary QA creator access" : "Creator application approved · not identity verified"}</Text>
          <View style={styles.presenceLine}><View style={[styles.dot, { backgroundColor: presenceColor(item.presence) }]} /><Text style={[styles.status, { color: presenceColor(item.presence) }]}>{presenceLabel(item.presence)}</Text></View>
          {item.languages.length ? <Text numberOfLines={2} style={styles.meta}>{item.languages.join(" · ")}</Text> : null}
        </View>
      </View>
      {item.bio?.trim() ? <Text translateContent={false} numberOfLines={3} style={styles.bio}>{item.bio.trim()}</Text> : <Text style={styles.meta}>No creator introduction provided.</Text>}
      <Text style={styles.rights}>Creator supplied content. Ask permission before reposting. Spotlight does not offer investments, returns, or payouts.</Text>
      <View style={styles.actions}>
        <Pressable accessibilityRole="button" accessibilityLabel={`Request audio intro with ${item.displayName}; they must accept the incoming call`} accessibilityHint={callerAllowsCallMode(session.user, "AUDIO") ? undefined : callerCallModeDisabledHint("AUDIO")} accessibilityState={{ disabled: !audio || busyId === item.id }} disabled={!audio || busyId === item.id} onPress={() => void requestIntro(item, "AUDIO")} style={[styles.action, styles.audioAction, !audio && styles.disabled]}>
          <Ionicons name="call-outline" size={16} color={audio ? colors.white : colors.textMuted} /><Text style={[styles.actionText, !audio && styles.disabledText]}>{audio ? "Request audio intro" : "Audio unavailable"}</Text>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={`Request video intro with ${item.displayName}; they must accept the incoming call`} accessibilityHint={callerAllowsCallMode(session.user, "VIDEO") ? undefined : callerCallModeDisabledHint("VIDEO")} accessibilityState={{ disabled: !video || busyId === item.id }} disabled={!video || busyId === item.id} onPress={() => void requestIntro(item, "VIDEO")} style={[styles.action, styles.videoAction, !video && styles.disabled]}>
          <Ionicons name="videocam-outline" size={16} color={video ? colors.white : colors.textMuted} /><Text style={[styles.actionText, !video && styles.disabledText]}>{video ? "Request video intro" : "Video unavailable"}</Text>
        </Pressable>
      </View>
      <View style={styles.safetyActions}>
        <Pressable accessibilityRole="button" accessibilityLabel={`Report ${item.displayName}`} onPress={() => onReport(item)} style={styles.safetyButton}><Ionicons name="flag-outline" size={15} color={colors.primaryButton} /><Text style={styles.safetyText}>Report</Text></Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={`Block ${item.displayName}`} onPress={() => onBlock(item)} style={styles.safetyButton}><Ionicons name="ban-outline" size={15} color={colors.error} /><Text style={styles.safetyText}>Block</Text></Pressable>
      </View>
    </View>;
  };

  const header = <>
    <View style={styles.header}><Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={onBack} style={styles.iconButton}><Ionicons name="chevron-back" size={22} color={colors.primaryButton} /></Pressable><View style={styles.logo}><UOkayLogo width={94} height={42} /></View><Pressable accessibilityRole="button" accessibilityLabel="Refresh Spotlight" onPress={() => void refresh(true)} style={styles.iconButton}><Ionicons name="refresh-outline" size={19} color={colors.primaryButton} /></Pressable></View>
    <View style={styles.hero}><View style={styles.heroIcon}><Ionicons name="sparkles" size={25} color={colors.primaryButton} /></View><View style={styles.heroCopy}><Text style={styles.heroTitle}>Spotlight</Text><Text style={styles.heroSubtitle}>Creator profiles from the approved discovery service</Text></View></View>
    <Text style={styles.disclosure}>An intro sends an incoming direct call request. The creator must accept before a conversation begins. Live media may be unavailable until public RTC readiness is verified.</Text>
    {error ? <View accessibilityRole="alert" style={styles.errorCard}><Text style={styles.error}>{error}</Text><Pressable accessibilityRole="button" onPress={() => void refresh()}><Text style={styles.retry}>Try again</Text></Pressable></View> : null}
    {loading && creators.length === 0 ? <View style={styles.state}><ActivityIndicator color={colors.primary} /><Text style={styles.meta}>Loading creator profiles…</Text></View> : null}
    {!loading && !error && featured.length === 0 ? <View style={styles.empty}><Ionicons name="sparkles-outline" size={28} color={colors.primaryButton} /><Text style={styles.emptyTitle}>Spotlight is quiet right now</Text><Text style={styles.meta}>No approved creator profiles are available yet.</Text></View> : null}
  </>;

  return <FlatList data={featured} key={columns} numColumns={columns} keyExtractor={item => item.id} renderItem={renderCreator} ListHeaderComponent={header} contentContainerStyle={styles.list} columnWrapperStyle={columns === 2 ? styles.columns : undefined} refreshing={refreshing} onRefresh={() => void refresh(true)} showsVerticalScrollIndicator={false} />;
}

const styles = StyleSheet.create({
  list: { flexGrow: 1, gap: 12, paddingHorizontal: 16, paddingTop: 10, paddingBottom: 28, backgroundColor: colors.background },
  columns: { gap: 12 },
  header: { minHeight: 48, flexDirection: "row", alignItems: "center", gap: 10 },
  iconButton: { width: sizes.touchTarget, height: sizes.touchTarget, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: colors.white, borderWidth: 1, borderColor: colors.border },
  logo: { flex: 1, alignItems: "center" },
  hero: { minHeight: 90, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 15, paddingVertical: 13, borderRadius: 20, backgroundColor: colors.lavenderSurface },
  heroIcon: { width: 48, height: 48, alignItems: "center", justifyContent: "center", borderRadius: 16, backgroundColor: colors.white },
  heroCopy: { flex: 1, gap: 4 },
  heroTitle: { color: colors.textPrimary, fontSize: 19, fontWeight: "900" },
  heroSubtitle: { color: colors.textSecondary, fontSize: 11, lineHeight: 16 },
  disclosure: { color: colors.textMuted, fontSize: 10, lineHeight: 15, paddingHorizontal: 3 },
  card: { flex: 1, gap: 10, padding: 12, borderRadius: radius.card, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.white, ...shadows.card },
  cardWide: { minWidth: 0 },
  identity: { flexDirection: "row", alignItems: "center", gap: 10 },
  identityCopy: { flex: 1, minWidth: 0, gap: 5 },
  name: { color: colors.textPrimary, fontSize: 16, fontWeight: "900" },
  applicationLabel: { color: colors.textMuted, fontSize: 9, lineHeight: 12, fontWeight: "700" },
  presenceLine: { flexDirection: "row", alignItems: "center", gap: 5 },
  dot: { width: 7, height: 7, borderRadius: 4 },
  status: { fontSize: 10, fontWeight: "800" },
  meta: { color: colors.textSecondary, fontSize: 10, lineHeight: 15 },
  bio: { color: colors.textPrimary, fontSize: 11, lineHeight: 16 },
  rights: { color: colors.textMuted, fontSize: 9, lineHeight: 14 },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 7 },
  action: { minHeight: sizes.button.minHeight, flexGrow: 1, flexBasis: 118, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, paddingHorizontal: 8, borderRadius: 12 },
  audioAction: { backgroundColor: colors.primaryButton },
  videoAction: { backgroundColor: colors.secondary },
  actionText: { color: colors.white, fontSize: 10, fontWeight: "800" },
  disabled: { backgroundColor: colors.pinkSurface, borderWidth: 1, borderColor: colors.border },
  disabledText: { color: colors.textMuted },
  safetyActions: { flexDirection: "row", gap: 8 },
  safetyButton: { minHeight: 40, flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 9 },
  safetyText: { color: colors.textSecondary, fontSize: 10, fontWeight: "700" },
  state: { minHeight: 140, alignItems: "center", justifyContent: "center", gap: 8 },
  empty: { alignItems: "center", gap: 8, padding: 20, borderRadius: 18, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.border },
  emptyTitle: { color: colors.textPrimary, fontSize: 15, fontWeight: "800", textAlign: "center" },
  errorCard: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10, padding: 12, borderRadius: 14, backgroundColor: colors.errorSurface },
  error: { flex: 1, color: colors.error, fontSize: 11 },
  retry: { color: colors.primaryButton, fontSize: 11, fontWeight: "800" },
});
