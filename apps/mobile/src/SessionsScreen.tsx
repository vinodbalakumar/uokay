import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Alert, BackHandler, Modal, SectionList, StyleSheet, View, useWindowDimensions, type GestureResponderEvent } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import type { AuthSession, CallHistoryItem, CallMode, UserProfile } from "@uokay/contracts";
import { LocalizedPressable as Pressable, LocalizedText as Text } from "./localization";
import { ProfileAvatar } from "./ProfileAvatar";
import { UOkayLogo } from "./UOkayLogo";
import { UCoinIcon } from "./UCoinHeaderBadge";
import { colors, radius, sizes, spacing } from "./theme";
import { getCallHistoryPage } from "./services/api";
import { favouritesStore, useFavouritesStore } from "./favourites-store";
import { withCanonicalPeerPresence, peerPresenceAt } from "./favourites-store-core";
import { disableFavouriteOnlinePush, enableFavouriteOnlinePush } from "./NativePushRegistration";
import { callerAllowsCallMode, callerCallModeDisabledHint, type CallerCallPreferences } from "./caller-call-mode";
import { callStatusLabel, contextMenuPosition, formatConnectedDuration, groupCallHistoryByDate, favouriteReadyToTalk, freshCallPresence, sessionCallEnabled, dispatchSessionCall } from "./sessions-model";

import { FavouriteReadyBadge, useReducedMotion } from "./FavouriteReadyBadge";
import { CardPresenceLabel } from "./CardPresenceLabel";

type Tab = "recents" | "favourites";
type MenuTarget = { profile: UserProfile; x: number; y: number };

export function SessionsScreen({ session, balance, balanceLoading, onWallet, onCall, onProfile, onReport, onBlock, active, callBusy, callStartError, onDismissCallError, initialTab = "recents", onTabChange }: {
  session: AuthSession;
  balance: number | null;
  balanceLoading: boolean;
  onWallet: () => void;
  onCall: (profile: UserProfile, mode: CallMode) => void;
  onProfile: (profile: UserProfile) => void;
  onReport: (profile: UserProfile) => void;
  onBlock: (profile: UserProfile) => Promise<boolean>;
  active: boolean;
  callBusy: boolean;
  callStartError?: string;
  onDismissCallError?: () => void;
  initialTab?: "recents" | "favourites";
  onTabChange?: (tab: "recents" | "favourites") => void;
}) {
  const [tab, setTab] = useState<Tab>(initialTab);
  const [history, setHistory] = useState<CallHistoryItem[]>([]);
  const [historyPage, setHistoryPage] = useState(0);
  const [historyHasMore, setHistoryHasMore] = useState(true);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyRefreshing, setHistoryRefreshing] = useState(false);
  const [historyError, setHistoryError] = useState("");
  const favouritesState = useFavouritesStore(session);
  const favourites = favouritesState.error ? [] : favouritesState.items.map(profile => withCanonicalPeerPresence(profile, favouritesState));
  const [blockedUserIds, setBlockedUserIds] = useState<Set<string>>(new Set());
  const notifyWhenOnline = favouritesState.notifyWhenOnline;
  const favouritesLoading = favouritesState.loading;
  const [favouritesPullRefreshing, setFavouritesPullRefreshing] = useState(false);
  const reducedMotion = useReducedMotion(active && tab === "favourites");
  const [historyPresenceAt, setHistoryPresenceAt] = useState<Record<string, number>>({});
  const [presenceClock, setPresenceClock] = useState(() => Date.now());
  const favouritesError = favouritesState.error ? "Favourites are unavailable. Check your connection and retry." : "";
  const [savingPreference, setSavingPreference] = useState(false);
  const [changingFavourite, setChangingFavourite] = useState<string | null>(null);
  const [historyOffline, setHistoryOffline] = useState(false);
  const [menu, setMenu] = useState<MenuTarget | null>(null);
  const [learnMore, setLearnMore] = useState(false);
  const mountedRef = useRef(true);
  const inFlightHistoryRef = useRef(false);
  const { width, height } = useWindowDimensions();

  useEffect(() => () => { mountedRef.current = false; }, []);

  const loadHistory = useCallback(async (reset = false, silent = false) => {
    if (inFlightHistoryRef.current || (!reset && !historyHasMore)) return;
    inFlightHistoryRef.current = true;
    const presenceTicket = favouritesStore.beginPresence(session, "history");
    const nextPage = reset ? 1 : historyPage + 1;
    if (!silent) setHistoryLoading(history.length === 0);
    if (reset && !silent) setHistoryRefreshing(history.length > 0);
    setHistoryError("");
    try {
      const result = await getCallHistoryPage(session, nextPage, 30);
      if (!mountedRef.current) return;
      setHistoryOffline(Boolean(result.offline));
      if (result.offline) favouritesStore.failPresence(presenceTicket);
      else favouritesStore.recordPresence(presenceTicket, result.items.flatMap(item => item.participant && item.interactionAllowed !== false ? [item.participant] : []));
      const fetchedAt = Date.now();
      setHistoryPresenceAt(previous => result.offline ? {} : {
        ...(reset ? {} : previous),
        ...Object.fromEntries(result.items.map(item => [item.id, fetchedAt])),
      });
      const merged = reset ? result.items : [...history, ...result.items];
      const unique = new Map<string, CallHistoryItem>();
      for (const item of merged) unique.set(item.id, item);
      setHistory([...unique.values()].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt) || b.id.localeCompare(a.id)));
      setHistoryPage(result.page);
      setHistoryHasMore(result.page * result.pageSize < result.total);
    } catch {
      if (mountedRef.current) { favouritesStore.failPresence(presenceTicket); setHistoryError("Call history is unavailable. Check your connection and retry."); }
    } finally {
      inFlightHistoryRef.current = false;
      if (mountedRef.current) { setHistoryLoading(false); setHistoryRefreshing(false); }
    }
  }, [history, historyHasMore, historyPage, session]);

  const loadFavourites = useCallback(async () => {
    await favouritesStore.load(session);
  }, [session]);

  const pullRefreshFavourites = async () => {
    setFavouritesPullRefreshing(true);
    try { await loadFavourites(); }
    finally { if (mountedRef.current) setFavouritesPullRefreshing(false); }
  };

  useEffect(() => {
    if (!active) return;
    setPresenceClock(Date.now());
    const stamps = [...new Set([favouritesState.loadedAt, ...Object.values(historyPresenceAt)])].filter((stamp): stamp is number => stamp !== null && freshCallPresence(stamp));
    if (!stamps.length) return;
    const timers = stamps.map(stamp => setTimeout(() => setPresenceClock(Date.now()), Math.max(0, stamp + 45_001 - Date.now())));
    return () => timers.forEach(clearTimeout);
  }, [active, tab, favouritesState.loadedAt, historyPresenceAt]);

  const loadFavouritesRef = useRef(loadFavourites);
  loadFavouritesRef.current = loadFavourites;
  const loadHistoryRef = useRef(loadHistory);
  loadHistoryRef.current = loadHistory;
  useEffect(() => {
    if (!active) return;
    if (tab === "recents") void loadHistoryRef.current(true);
    void loadFavouritesRef.current();
  }, [active, tab, session.user.id]);

  useEffect(() => {
    if (!active || tab !== "recents") return;
    const timer = setInterval(() => { if (historyPage <= 1) void loadHistoryRef.current(true, true); }, 20_000);
    return () => clearInterval(timer);
  }, [active, tab, historyPage]);

  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => void loadFavouritesRef.current(), 20_000);
    return () => clearInterval(timer);
  }, [active, tab]);

  useEffect(() => {
    if (!menu) return;
    const listener = BackHandler.addEventListener("hardwareBackPress", () => { setMenu(null); return true; });
    return () => listener.remove();
  }, [menu]);

  const sections = useMemo(() => groupCallHistoryByDate(history), [history]);
  const changeFavourite = async (profile: UserProfile, shouldAdd: boolean) => {
    if (changingFavourite) return;
    setChangingFavourite(profile.id);
    try {
      if (shouldAdd) {
        const result = await favouritesStore.add(session, profile.id);
        if (mountedRef.current) {
          Alert.alert(result.alreadyAdded ? "Already a favourite" : "Added to favourites", result.alreadyAdded ? `${profile.nickname} is already in your favourites.` : `Added ${profile.nickname} to favourites!`);
        }
      } else {
        await favouritesStore.remove(session, profile.id);
        if (mountedRef.current) {
          Alert.alert("Removed from favourites", `Removed ${profile.nickname} from favourites!`);
        }
      }
    } catch {
      Alert.alert("Couldn't update favourites", "Please check your connection and try again.");
    } finally { if (mountedRef.current) setChangingFavourite(null); }
  };

  const toggleNotifications = async () => {
    if (savingPreference) return;
    const next = !notifyWhenOnline;
    await savePreference(next);
  };
  const savePreference = async (enabled: boolean) => {
    setSavingPreference(true);
    try {
      await favouritesStore.setNotifyWhenOnline(session, enabled);
      if (enabled) {
        const result = await enableFavouriteOnlinePush(session);
        if (result === "permission-denied") Alert.alert("Notification permission is off", "Your favourite alert preference is saved in UOkay. Allow notifications in device Settings to receive alerts while UOkay is closed.");
        if (result === "native-unavailable") Alert.alert("Push notifications unavailable", "Your favourite alert preference is saved in UOkay. This build could not register native push notifications.");
      } else {
        await disableFavouriteOnlinePush(session);
      }
    } catch { Alert.alert("Couldn't save preference", "Please try again."); }
    finally { setSavingPreference(false); }
  };

  const showMenu = (profile: UserProfile, event: GestureResponderEvent) => {
    const { pageX, pageY } = event.nativeEvent;
    setMenu({ profile, x: pageX, y: pageY });
  };
  const closeMenu = () => setMenu(null);
  const pickMenuAction = (action: "favourite" | "report" | "block") => {
    const target = menu?.profile;
    closeMenu();
    if (!target) return;
    if (action === "favourite") void changeFavourite(target, !favourites.some(item => item.id === target.id));
    if (action === "report") onReport(target);
    if (action === "block") void onBlock(target).then(blocked => {
      if (!blocked || !mountedRef.current) return;
      setBlockedUserIds(current => new Set([...current, target.id]));
      setHistory(current => current.map(item => item.participant?.id === target.id ? { ...item, interactionAllowed: false } : item));
      void loadFavourites();
    });
  };

  const renderHistory = ({ item }: { item: CallHistoryItem }) => <HistoryRow
    item={{ ...item, participant: item.participant ? withCanonicalPeerPresence(item.participant, favouritesState, Math.max(presenceClock, Date.now()), !historyOffline && !historyError && item.interactionAllowed !== false && !blockedUserIds.has(item.participant.id)) : null }}
    caller={session.user}
    callsEnabled={active && !callBusy && !historyOffline && !historyError && freshCallPresence(historyPresenceAt[item.id], Math.max(presenceClock, Date.now())) && session.user.presence === "AVAILABLE" && session.user.online}
    isBlocked={historyOffline || item.interactionAllowed === false || Boolean(item.participant && blockedUserIds.has(item.participant.id))}
    changing={changingFavourite === item.participant?.id}
    onCall={onCall}
    onProfile={onProfile}
    onMenu={showMenu}
  />;

  const contentWidth = Math.min(width - 24, 900);
  return <View style={styles.root}>
    <View style={[styles.content, { maxWidth: 900, width: contentWidth, minHeight: Math.min(height, 780) }]}>
      <View style={styles.topbar}>
        <UOkayLogo width={92} height={44} />
        <Pressable accessibilityRole="button" accessibilityLabel={balance === null ? "Retry UCoin balance" : `UCoin balance ${balance}`} onPress={onWallet} style={styles.balance}>
          <UCoinIcon size={16} />
          <Text numberOfLines={1} style={styles.balanceText}>{balance === null ? (balanceLoading ? "Loading" : "Retry") : balance.toLocaleString()}</Text>
          <Ionicons name="add-circle" size={19} color={colors.primaryButton} />
        </Pressable>
      </View>
      <Text style={styles.heading}>Sessions</Text>
      <View style={styles.tabCards} accessibilityRole="tablist" accessibilityLabel="Session lists">
        <SessionTab testID="history-tab-recents" active={tab === "recents"} label="Recents" icon="time-outline" onPress={() => { setMenu(null); setTab("recents"); onTabChange?.("recents"); }} />
        <SessionTab testID="history-tab-favourites" active={tab === "favourites"} label="Favourites" icon="heart-outline" onPress={() => { setMenu(null); setTab("favourites"); onTabChange?.("favourites"); }} />
      </View>
      {callStartError ? <View testID="sessions-call-error" style={styles.error} accessibilityRole="alert" accessibilityLiveRegion="polite"><Text style={styles.errorText}>{callStartError}</Text><Pressable accessibilityRole="button" accessibilityLabel="Dismiss call message" onPress={onDismissCallError} style={styles.retry}><Ionicons name="close" size={18} color={colors.textSecondary} /></Pressable></View> : null}
      {tab === "recents" ? <SectionList
        style={styles.list}
        contentContainerStyle={styles.listContent}
        sections={sections}
        keyExtractor={item => item.id}
        renderItem={renderHistory}
        renderSectionHeader={({ section }) => <Text style={styles.dateHeader}>{section.title}</Text>}
        refreshing={historyRefreshing}
        onRefresh={() => void loadHistory(true)}
        onEndReached={() => { if (!historyLoading && historyHasMore) void loadHistory(false); }}
        onEndReachedThreshold={0.35}
        stickySectionHeadersEnabled={false}
        initialNumToRender={12}
        maxToRenderPerBatch={10}
        windowSize={9}
        ListHeaderComponent={historyOffline ? <Text style={styles.offlineNotice}>Saved call history (offline). Calls and profiles are unavailable until you reconnect.</Text> : historyError ? <RetryNotice text={historyError} onRetry={() => void loadHistory(true)} /> : undefined}
        ListEmptyComponent={historyLoading ? <LoadingState /> : <EmptyState icon="time-outline" title="No calls yet" body="Your call history will appear here after you connect." />}
        ListFooterComponent={historyLoading && history.length ? <LoadingState compact /> : undefined}
      /> : <SectionList
        style={styles.list}
        contentContainerStyle={styles.listContent}
        sections={[{ title: "", data: favourites }]}
        keyExtractor={profile => profile.id}
        renderSectionHeader={() => <NotificationPreference enabled={notifyWhenOnline} saving={savingPreference} onToggle={() => void toggleNotifications()} onLearnMore={() => setLearnMore(true)} />}
        renderItem={({ item }) => <FavouriteRow profile={item} caller={session.user} changing={changingFavourite === item.id} callsEnabled={active && !callBusy && !favouritesError && freshCallPresence(favouritesState.loadedAt, Math.max(presenceClock, Date.now())) && peerPresenceAt(favouritesState, item.id) !== null && !blockedUserIds.has(item.id) && session.user.presence === "AVAILABLE" && session.user.online} presenceLoadedAt={peerPresenceAt(favouritesState, item.id, Math.max(presenceClock, Date.now()))} presenceClock={presenceClock} active={active} reducedMotion={reducedMotion} onCall={onCall} onProfile={onProfile} onMenu={showMenu} />}
        refreshing={favouritesPullRefreshing}
        onRefresh={() => void pullRefreshFavourites()}
        stickySectionHeadersEnabled={false}
        initialNumToRender={12}
        maxToRenderPerBatch={10}
        windowSize={9}
        ListHeaderComponent={favouritesError ? <RetryNotice text={favouritesError} onRetry={() => void loadFavourites()} /> : undefined}
        ListEmptyComponent={favouritesLoading ? <LoadingState /> : favouritesError ? undefined : <EmptyState icon="heart-outline" title="No favourites yet" body="Add people from your Recents list to keep them close." />}
      />}
    </View>
    <Modal transparent visible={menu !== null} animationType="fade" onRequestClose={closeMenu}>
      <View style={styles.menuRoot}>
        <Pressable accessibilityRole="button" accessibilityLabel="Close menu" onPress={closeMenu} style={StyleSheet.absoluteFill} />
        {menu ? <View style={[styles.menu, contextMenuPosition(menu.x, menu.y, width, height)]}>
          <MenuItem icon={favourites.some(item => item.id === menu.profile.id) ? "heart-dislike-outline" : "heart-outline"} label={favourites.some(item => item.id === menu.profile.id) ? "Remove from Favourites" : "Add to Favourite"} onPress={() => pickMenuAction("favourite")} />
          <MenuItem icon="flag-outline" label="Report User" onPress={() => pickMenuAction("report")} />
          <MenuItem icon="ban-outline" label="Block User" danger onPress={() => pickMenuAction("block")} />
        </View> : null}
      </View>
    </Modal>
    <Modal transparent visible={learnMore} animationType="fade" onRequestClose={() => setLearnMore(false)}>
      <View style={styles.learnOverlay}><Pressable accessibilityRole="button" accessibilityLabel="Close explanation" onPress={() => setLearnMore(false)} style={StyleSheet.absoluteFill} /><View style={styles.learnCard}><Text style={styles.learnTitle}>Favourite online notifications</Text><Text style={styles.learnBody}>You can choose to receive an alert when a favourite becomes available. Alerts follow each person’s visibility settings. Native push delivery is not configured in this build.</Text><Pressable accessibilityRole="button" onPress={() => setLearnMore(false)} style={styles.learnClose}><Text style={styles.learnCloseText}>Got it</Text></Pressable></View></View>
    </Modal>
  </View>;
}

function HistoryRow({ item, caller, changing, callsEnabled, isBlocked, onCall, onProfile, onMenu }: { item: CallHistoryItem; caller: CallerCallPreferences; changing: boolean; callsEnabled: boolean; isBlocked: boolean; onCall: (profile: UserProfile, mode: CallMode) => void; onProfile: (profile: UserProfile) => void; onMenu: (profile: UserProfile, event: GestureResponderEvent) => void }) {
  const profile = item.participant;
  const canCallAudio = sessionCallEnabled(profile, caller, "AUDIO", callsEnabled && !isBlocked && !changing);
  const canCallVideo = sessionCallEnabled(profile, caller, "VIDEO", callsEnabled && !isBlocked && !changing);
  const at = Date.parse(item.createdAt);
  const time = Number.isNaN(at) ? "Time unavailable" : new Date(at).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  const duration = (item as CallHistoryItem & { connectedDurationSeconds?: number | null }).connectedDurationSeconds;
  return <View style={styles.row}>
    {profile ? <Pressable accessibilityRole="button" accessibilityLabel={`Open ${profile.nickname} profile`} disabled={isBlocked} onPress={() => onProfile(profile)} style={styles.identity}>
      <ProfileAvatar imageUri={profile.avatarUrl} fallbackImageUri={profile.defaultAvatar?.assetKey} displayName={profile.nickname} gender={profile.gender} size={48} />
      <View style={styles.identityCopy}><View style={styles.nameLine}><Text numberOfLines={1} style={styles.name}>{profile.nickname}</Text>{profile.presence === "AVAILABLE" && profile.online ? <View accessibilityLabel="Online" style={styles.onlineDot} /> : null}</View><Text style={styles.detail}>{item.direction === "INCOMING" ? "Incoming" : "Outgoing"} · {time}</Text><View style={styles.callTypeLine}><Ionicons name={item.mode === "AUDIO" ? "call-outline" : "videocam-outline"} size={12} color={colors.textMuted} /><Text style={styles.detail}>{callStatusLabel(item.status)}{duration !== null && duration !== undefined ? ` · ${formatConnectedDuration(duration)}` : ""}</Text></View></View>
    </Pressable> : <View style={styles.identity}><ProfileAvatar displayName="Unavailable participant" size={48} /><View style={styles.identityCopy}><Text style={styles.name}>Unavailable participant</Text><Text style={styles.detail}>{time} · {callStatusLabel(item.status)}</Text>{duration !== null && duration !== undefined ? <Text style={styles.detail}>{formatConnectedDuration(duration)}</Text> : null}</View></View>}
    <View style={styles.actions}>
      <Pressable accessibilityRole="button" accessibilityLabel={`Audio call ${profile?.nickname ?? "participant"}`} accessibilityHint={callerAllowsCallMode(caller, "AUDIO") ? undefined : callerCallModeDisabledHint("AUDIO")} accessibilityState={{ disabled: !profile || !canCallAudio || changing }} disabled={!profile || !canCallAudio || changing} onPress={() => dispatchSessionCall(profile, caller, "AUDIO", callsEnabled && !isBlocked && !changing, onCall)} style={[styles.callButton, canCallAudio ? styles.audioEnabled : styles.disabledCall]}><Ionicons name="call-outline" size={17} color={canCallAudio ? colors.primaryButton : colors.textMuted} /></Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel={`Video call ${profile?.nickname ?? "participant"}`} accessibilityHint={callerAllowsCallMode(caller, "VIDEO") ? undefined : callerCallModeDisabledHint("VIDEO")} accessibilityState={{ disabled: !profile || !canCallVideo || changing }} disabled={!profile || !canCallVideo || changing} onPress={() => dispatchSessionCall(profile, caller, "VIDEO", callsEnabled && !isBlocked && !changing, onCall)} style={[styles.callButton, canCallVideo ? styles.videoEnabled : styles.disabledCall]}><Ionicons name="videocam-outline" size={17} color={canCallVideo ? colors.secondaryPressed : colors.textMuted} /></Pressable>
      {profile && !isBlocked ? <Pressable accessibilityRole="button" accessibilityLabel={`More options for ${profile.nickname}`} onPress={event => onMenu(profile, event)} style={styles.more}><Ionicons name="ellipsis-vertical" size={19} color={colors.textSecondary} /></Pressable> : null}
    </View>
  </View>;
}

function FavouriteRow({ profile, caller, changing, callsEnabled, presenceLoadedAt, presenceClock, active, reducedMotion, onCall, onProfile, onMenu }: { profile: UserProfile; caller: CallerCallPreferences; changing: boolean; callsEnabled: boolean; presenceLoadedAt: number | null; presenceClock: number; active: boolean; reducedMotion: boolean; onCall: (profile: UserProfile, mode: CallMode) => void; onProfile: (profile: UserProfile) => void; onMenu: (profile: UserProfile, event: GestureResponderEvent) => void }) {
  const audio = sessionCallEnabled(profile, caller, "AUDIO", callsEnabled && !changing);
  const video = sessionCallEnabled(profile, caller, "VIDEO", callsEnabled && !changing);
  const ready = favouriteReadyToTalk(profile, audio || video, changing, active, presenceLoadedAt, Math.max(presenceClock, Date.now()));
  return <View style={styles.favouriteRow}>
    <Pressable accessibilityRole="button" accessibilityLabel={`Open ${profile.nickname} profile${ready ? ", ready to talk" : ""}`} onPress={() => onProfile(profile)} style={[styles.identity, { alignItems: "flex-start" }]}>
      <ProfileAvatar imageUri={profile.avatarUrl} fallbackImageUri={profile.defaultAvatar?.assetKey} displayName={profile.nickname} gender={profile.gender} size={48} />
      <View style={styles.identityCopy}><View style={styles.nameLine}><Text numberOfLines={1} style={styles.name}>{profile.nickname}</Text></View><CardPresenceLabel presence={!freshCallPresence(presenceLoadedAt, Math.max(presenceClock, Date.now())) ? "UNKNOWN" : profile.presence === "AVAILABLE" && !profile.online ? "OFFLINE" : profile.presence} />{ready ? <FavouriteReadyBadge reducedMotion={reducedMotion} /> : null}</View>
    </Pressable>
    <View style={styles.actions}>
      <Pressable accessibilityRole="button" accessibilityLabel={`Audio call ${profile.nickname}`} accessibilityHint={callerAllowsCallMode(caller, "AUDIO") ? undefined : callerCallModeDisabledHint("AUDIO")} accessibilityState={{ disabled: !audio || changing }} disabled={!audio || changing} onPress={() => dispatchSessionCall(profile, caller, "AUDIO", callsEnabled && !changing, onCall)} style={[styles.callButton, audio ? styles.audioEnabled : styles.disabledCall]}><Ionicons name="call-outline" size={17} color={audio ? colors.primaryButton : colors.textMuted} /></Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel={`Video call ${profile.nickname}`} accessibilityHint={callerAllowsCallMode(caller, "VIDEO") ? undefined : callerCallModeDisabledHint("VIDEO")} accessibilityState={{ disabled: !video || changing }} disabled={!video || changing} onPress={() => dispatchSessionCall(profile, caller, "VIDEO", callsEnabled && !changing, onCall)} style={[styles.callButton, video ? styles.videoEnabled : styles.disabledCall]}><Ionicons name="videocam-outline" size={17} color={video ? colors.secondaryPressed : colors.textMuted} /></Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel={`More options for ${profile.nickname}`} onPress={event => onMenu(profile, event)} style={styles.more}><Ionicons name="ellipsis-vertical" size={19} color={colors.textSecondary} /></Pressable>
    </View>
  </View>;
}

function SessionTab({ active, label, icon, onPress, testID }: { active: boolean; label: string; icon: keyof typeof Ionicons.glyphMap; onPress: () => void; testID: string }) {
  return <Pressable testID={testID} accessibilityRole="tab" accessibilityLabel={label} accessibilityState={{ selected: active }} onPress={onPress} style={[styles.tabCard, active && styles.tabCardActive]}><Ionicons name={icon} size={sizes.icon.medium} color={active ? colors.white : colors.primaryButton} /><Text style={[styles.tabLabel, active && styles.tabLabelActive]}>{label}</Text></Pressable>;
}
function NotificationPreference({ enabled, saving, onToggle, onLearnMore }: { enabled: boolean; saving: boolean; onToggle: () => void; onLearnMore: () => void }) {
  return <View style={styles.preference}><View style={styles.preferenceTop}><View style={styles.preferenceCopy}><Text style={styles.preferenceTitle}>Receive alerts when your favourite people are back online?</Text><Pressable accessibilityRole="link" onPress={onLearnMore}><Text style={styles.learnLink}>Learn more</Text></Pressable></View><Pressable accessibilityRole="switch" accessibilityLabel="Favourite online notifications" accessibilityState={{ checked: enabled, disabled: saving }} disabled={saving} onPress={onToggle} style={[styles.switchTrack, enabled && styles.switchOn]}><View style={[styles.switchKnob, enabled && styles.switchKnobOn]} /></Pressable></View><Text style={styles.preferenceExplain}>Get notified when a favourite becomes available, subject to their privacy settings.</Text></View>;
}
function MenuItem({ icon, label, onPress, danger = false }: { icon: keyof typeof Ionicons.glyphMap; label: string; onPress: () => void; danger?: boolean }) { return <Pressable accessibilityRole="button" onPress={onPress} style={styles.menuItem}><Ionicons name={icon} size={18} color={danger ? colors.error : colors.textSecondary} /><Text style={[styles.menuLabel, danger && { color: colors.error }]}>{label}</Text></Pressable>; }
function RetryNotice({ text, onRetry }: { text: string; onRetry: () => void }) { return <View style={styles.error}><Text style={styles.errorText}>{text}</Text><Pressable accessibilityRole="button" onPress={onRetry} style={styles.retry}><Text style={styles.retryText}>Retry</Text></Pressable></View>; }
function LoadingState({ compact = false }: { compact?: boolean }) { return <View style={[styles.loading, compact && { paddingVertical: 12 }]}><Text style={styles.detail}>Loading…</Text></View>; }
function EmptyState({ icon, title, body }: { icon: keyof typeof Ionicons.glyphMap; title: string; body: string }) { return <View style={styles.empty}><Ionicons name={icon} size={30} color={colors.primaryButton} /><Text style={styles.emptyTitle}>{title}</Text><Text style={styles.emptyBody}>{body}</Text></View>; }


const styles = StyleSheet.create({
  root: { flex: 1, alignItems: "center", backgroundColor: colors.background }, content: { flex: 1, paddingHorizontal: 14, paddingTop: 8, paddingBottom: 8, alignSelf: "center" },
  topbar: { minHeight: 54, flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 10 }, balance: { minHeight: 40, maxWidth: 170, flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 10, borderRadius: 22, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.white }, balanceText: { color: colors.textPrimary, fontSize: 13, fontWeight: "700", flexShrink: 1 },
  heading: { color: colors.textPrimary, fontSize: 25, fontWeight: "800", marginBottom: 12 }, tabCards: { flexDirection: "row", gap: spacing.xsmall, padding: spacing.xsmall, marginBottom: 8, borderRadius: radius.pill, backgroundColor: colors.pinkSurfaceSoft }, tabCard: { flex: 1, minHeight: sizes.button.minHeight, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: spacing.small, paddingHorizontal: spacing.small, borderWidth: 1, borderColor: colors.border, borderRadius: radius.pill, backgroundColor: colors.white }, tabCardActive: { borderColor: colors.primaryButton, backgroundColor: colors.primaryButton }, tabLabel: { color: colors.textPrimary, fontSize: 15, fontWeight: "700" }, tabLabelActive: { color: colors.white },
  list: { flex: 1 }, listContent: { paddingBottom: 18, flexGrow: 1 }, dateHeader: { color: colors.textSecondary, fontSize: 12, fontWeight: "800", letterSpacing: 0.5, paddingTop: 12, paddingBottom: 5 }, row: { minHeight: 80, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8, paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.border }, favouriteRow: { minHeight: 76, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8, paddingVertical: 9, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  identity: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 10 }, identityCopy: { flex: 1, minWidth: 0, gap: 3 }, nameLine: { flexDirection: "row", alignItems: "center", gap: 5 }, name: { color: colors.textPrimary, fontSize: 15, fontWeight: "700", flexShrink: 1 }, detail: { color: colors.textMuted, fontSize: 11 }, callTypeLine: { flexDirection: "row", alignItems: "center", gap: 4 }, onlineDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: colors.success }, actions: { flexDirection: "row", alignItems: "center", gap: 6 }, callButton: { width: sizes.touchTarget, height: sizes.touchTarget, alignItems: "center", justifyContent: "center", borderRadius: 14, borderWidth: 1 }, audioEnabled: { borderColor: colors.pinkBorder, backgroundColor: colors.pinkSurface }, videoEnabled: { borderColor: colors.blueBorder, backgroundColor: colors.blueSurface }, disabledCall: { borderColor: colors.border, backgroundColor: colors.offlineSurface }, more: { width: sizes.touchTarget, height: sizes.touchTarget, alignItems: "center", justifyContent: "center" },
  preference: { gap: 7, padding: 13, marginTop: 10, marginBottom: 8, borderRadius: 16, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.white }, preferenceTop: { flexDirection: "row", alignItems: "center", gap: 10 }, preferenceCopy: { flex: 1, gap: 2 }, preferenceTitle: { color: colors.textPrimary, fontSize: 13, lineHeight: 18, fontWeight: "700" }, preferenceExplain: { color: colors.textMuted, fontSize: 11, lineHeight: 16 }, learnLink: { color: colors.primaryButton, fontSize: 12, fontWeight: "700" }, switchTrack: { width: 48, height: 29, padding: 3, justifyContent: "center", borderRadius: 20, backgroundColor: colors.border }, switchOn: { backgroundColor: colors.primaryButton }, switchKnob: { width: 23, height: 23, borderRadius: 12, backgroundColor: colors.white }, switchKnobOn: { alignSelf: "flex-end" },
  offlineNotice: { color: colors.textSecondary, fontSize: 12, lineHeight: 18, padding: 10, marginTop: 8, borderRadius: 12, backgroundColor: colors.offlineSurface }, error: { flexDirection: "row", alignItems: "center", gap: 8, padding: 10, marginVertical: 8, borderRadius: 12, backgroundColor: colors.errorSurface }, errorText: { flex: 1, color: colors.error, fontSize: 12 }, retry: { paddingHorizontal: 9, paddingVertical: 6 }, retryText: { color: colors.primaryButton, fontWeight: "800" }, loading: { paddingVertical: 24, alignItems: "center" }, empty: { alignItems: "center", gap: 8, paddingHorizontal: 20, paddingVertical: 36 }, emptyTitle: { color: colors.textPrimary, fontWeight: "800", fontSize: 16 }, emptyBody: { color: colors.textSecondary, fontSize: 13, textAlign: "center" },
  menuRoot: { flex: 1, backgroundColor: "transparent" }, menu: { position: "absolute", width: 218, paddingVertical: 5, borderRadius: 14, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.border, elevation: 12, shadowColor: colors.textPrimary, shadowOpacity: 0.18, shadowRadius: 16, shadowOffset: { width: 0, height: 6 } }, menuItem: { minHeight: 47, flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 14 }, menuLabel: { color: colors.textPrimary, fontSize: 13, fontWeight: "600" },
  learnOverlay: { flex: 1, justifyContent: "center", alignItems: "center", padding: 24, backgroundColor: colors.scrim }, learnCard: { width: "100%", maxWidth: 390, gap: 12, padding: 20, borderRadius: radius.card, backgroundColor: colors.white }, learnTitle: { color: colors.textPrimary, fontSize: 17, fontWeight: "800" }, learnBody: { color: colors.textSecondary, fontSize: 14, lineHeight: 21 }, learnClose: { alignSelf: "flex-end", paddingHorizontal: 14, paddingVertical: 9, borderRadius: 12, backgroundColor: colors.pinkSurface }, learnCloseText: { color: colors.primaryButton, fontWeight: "800" },
});
