import React, { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Image, ScrollView, StyleSheet, View, useWindowDimensions } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import type { AuthSession, LiveRoomSummary } from "@uokay/contracts";
import { LocalizedPressable as Pressable, LocalizedText as Text } from "./localization";
import { ProfileAvatar } from "./ProfileAvatar";
import { getLiveRooms,type CurrentHostedRoom } from "./services/api";
import { colors, sizes } from "./theme";
import { GROUP_LIVE_ROOM_CATEGORY, liveRadioColumnCount, liveRadioLanguages, liveRadioRooms } from "./group-live-room";

/** Browsing the radio directory never joins a room or opens a microphone. */
export function GroupLiveRoom({ session, onOpen, ownedRoom, onEdit }: { session: AuthSession; onOpen: (room: LiveRoomSummary) => void; ownedRoom:CurrentHostedRoom|null;onEdit:()=>void }) {
  const sessionRef = useRef(session);
  sessionRef.current = session;
  const { width, fontScale } = useWindowDimensions();
  const compact = width < 375 || fontScale > 1.25;
  const [contentWidth, setContentWidth] = useState(0);
  const twoColumns = liveRadioColumnCount(contentWidth, fontScale) === 2;
  const [language, setLanguage] = useState("all");
  const [languages, setLanguages] = useState<string[]>([]);
  const [refresh, setRefresh] = useState(0);
  const [result, setResult] = useState<{ key: string; rooms: LiveRoomSummary[]; failed: boolean } | null>(null);
  const key = `${session.user.id}:${language}:${refresh}`;
  useEffect(() => {
    let active = true;
    void getLiveRooms(sessionRef.current, language === "all" ? undefined : language, GROUP_LIVE_ROOM_CATEGORY).then(rooms => {
      if (!active) return;
      setLanguages(previous => liveRadioLanguages(rooms, [...previous, ...sessionRef.current.user.languages], language));
      setResult({ key, rooms: liveRadioRooms(rooms, language), failed: false });
    }).catch(() => { if (active) setResult({ key, rooms: [], failed: true }); });
    return () => { active = false; };
  }, [key, language]);
  const ready = result?.key === key;
  const failed = ready && result.failed;
  const allRooms = ready ? result.rooms : [];
  const own = ownedRoom??allRooms.find(room=>room.host.id===session.user.id)??null;
  const rooms=allRooms.filter(room=>room.host.id!==session.user.id);
  const options = liveRadioLanguages([], [...languages, ...session.user.languages], language);

  return <View style={styles.discovery} onLayout={event => setContentWidth(event.nativeEvent.layout.width)}>
    <View testID="group-live-room-banner" style={[styles.hero, compact && styles.heroCompact]}>
      <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.heroRim} />
      <View style={styles.heroCopy}>
        <View style={styles.heroBrand}><Ionicons name="radio-outline" size={15} color={colors.primaryPressed} /><Text style={styles.kicker}>UOkay Radio</Text></View>
        <Text accessibilityRole="header" style={[styles.heroTitle, compact && styles.heroTitleCompact]}>Live Rooms</Text>
        <Text style={styles.heroSubtitle}>Free audio · no gifts</Text>
      </View>
      <Image accessible={false} accessibilityIgnoresInvertColors source={require("../assets/rooms/live-radio.jpg")} style={[styles.artwork, compact && styles.artworkCompact]} />
    </View>
    {own?<View testID="group-your-room" style={styles.roomCard}><Text accessibilityRole="header" style={styles.emptyTitle}>Your Room</Text><Text translateContent={false} style={styles.roomTitle}>{own.title}</Text><Text style={styles.subtitle}>{own.language}</Text><Pressable accessibilityRole="button" onPress={onEdit} style={styles.secondaryAction}><Ionicons name="create-outline" size={17} color={colors.primaryButton}/><Text style={styles.secondaryText}>{own.category==="RADIO"?"Edit room":"Manage active room"}</Text></Pressable></View>:null}
    <View style={styles.filterBlock}>
      <View style={styles.filterHeading}>
        <Text style={styles.filterLabel}>Language</Text>
        {ready && !failed ? <View style={styles.statusLine}><View style={[styles.dot, rooms.length ? styles.availableDot : styles.inactiveDot]} /><Text style={styles.subtitle}>{rooms.length} live room{rooms.length === 1 ? "" : "s"}</Text></View> : null}
      </View>
      <View style={styles.filterToolbar}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.filterScroll} contentContainerStyle={styles.filters}>
          {options.map(option => {
            const selected = option.toLowerCase() === language.toLowerCase();
            return <Pressable key={option} testID={option === "all" ? "group-radio-language-all" : undefined} accessibilityRole="radio" accessibilityLabel={option === "all" ? "All languages" : option} accessibilityState={{ checked: selected }} onPress={() => setLanguage(option)} style={({ pressed }) => [styles.chip, selected && styles.selected, pressed && styles.pressed]}>
              <Text style={[styles.chipText, selected && styles.selectedText]}>{option === "all" ? "All" : option}</Text>
            </Pressable>;
          })}
        </ScrollView>
        <Pressable testID="group-radio-refresh" accessibilityRole="button" accessibilityLabel="Refresh live rooms" accessibilityState={{ busy: !ready, disabled: !ready }} disabled={!ready} onPress={() => setRefresh(value => value + 1)} style={({ pressed }) => [styles.refresh, pressed && styles.pressed]}>
          {!ready ? <ActivityIndicator size="small" color={colors.primaryButton} /> : <Ionicons name="refresh-outline" size={21} color={colors.primaryPressed} />}
        </Pressable>
      </View>
    </View>
    {!ready ? <RadioState icon="radio-outline" title="Finding live rooms…" loading /> : failed ? <RadioState icon="cloud-offline-outline" title="Rooms unavailable" body="Check your connection and try again." action="Try again" onAction={() => setRefresh(value => value + 1)} /> : rooms.length === 0 ? <RadioState icon="radio-outline" title="No live rooms right now" body="Check back later." action={language !== "all" ? "All languages" : "Refresh"} onAction={() => { if (language !== "all") setLanguage("all"); else setRefresh(value => value + 1); }} /> : null}
    {rooms.length > 0 ? <View style={[styles.roomList, twoColumns && styles.roomGrid]}>
      {rooms.map(room => <View key={room.id} style={twoColumns ? { width: (contentWidth - 12) / 2 } : styles.roomFullWidth}>
        <LiveRoomCard room={room} compact={compact} onOpen={() => onOpen(room)} />
      </View>)}
    </View> : null}
  </View>;
}

function RadioState({ icon, title, body, action, onAction, loading }: { icon: keyof typeof Ionicons.glyphMap; title: string; body?: string; action?: string; onAction?: () => void; loading?: boolean }) {
  return <View testID={loading ? "group-radio-loading" : "group-radio-state"} accessibilityLiveRegion="polite" style={styles.empty}>
    <View style={styles.stateIcon}>{loading ? <ActivityIndicator size="small" color={colors.primaryButton} /> : <Ionicons name={icon} size={26} color={colors.primaryButton} />}</View>
    <Text style={styles.emptyTitle}>{title}</Text>
    {body ? <Text style={styles.emptyCopy}>{body}</Text> : null}
    {action && onAction ? <Pressable accessibilityRole="button" onPress={onAction} style={({ pressed }) => [styles.secondaryAction, pressed && styles.pressed]}><Text style={styles.secondaryText}>{action}</Text></Pressable> : null}
  </View>;
}

function LiveRoomCard({ room, compact, onOpen }: { room: LiveRoomSummary; compact: boolean; onOpen: () => void }) {
  const speakers = [...new Map(room.speakers.filter(speaker => speaker.user.id !== room.host.id).map(speaker => [speaker.user.id, speaker.user])).values()].slice(0, 3);
  const avatarSize = compact ? 46 : 52;
  return <View testID="group-radio-room-card" style={styles.roomCard}>
    <View style={styles.roomTop}>
      <View style={styles.hostFrame}>
        <ProfileAvatar imageUri={room.host.avatarUrl} fallbackImageUri={room.host.defaultAvatar?.assetKey} displayName={room.host.nickname} gender={room.host.gender} size={avatarSize} />
      </View>
      <View style={styles.roomText}>
        <Text accessibilityRole="header" translateContent={false} numberOfLines={2} style={styles.roomTitle}>{room.title}</Text>
        <Text numberOfLines={1} style={styles.host}>Hosted by <Text translateContent={false} style={styles.hostName}>{room.host.nickname}</Text></Text>
        <View style={styles.badges}>
          <View style={styles.liveTag}><View style={[styles.dot, styles.liveDot]} /><Text style={styles.liveText}>LIVE</Text></View>
          <View style={styles.languageTag}><Ionicons name="globe-outline" size={13} color={colors.textSecondary} /><Text translateContent={false} numberOfLines={1} style={styles.tagText}>{room.language}</Text></View>
        </View>
      </View>
    </View>
    <View style={styles.actions}>
      {speakers.length > 0 ? <View style={styles.roomMeta}><View style={styles.speakers}>{speakers.map(person => <View key={person.id} style={styles.speakerFrame}><ProfileAvatar imageUri={person.avatarUrl} fallbackImageUri={person.defaultAvatar?.assetKey} displayName={person.nickname} gender={person.gender} size={27} /></View>)}</View></View> : null}
      <Pressable testID="group-radio-join" accessibilityRole="button" accessibilityLabel={`Join Room: ${room.title}, hosted by ${room.host.nickname}`} onPress={onOpen} style={({ pressed }) => [styles.join, pressed && styles.joinPressed]}>
        <Text style={styles.joinText}>Join Room</Text><Ionicons name="arrow-forward" size={16} color={colors.white} />
      </Pressable>
    </View>
    <View style={styles.listeners}>
      <Ionicons name="headset-outline" size={16} color={colors.secondaryPressed} />
      <Text style={styles.listenerText}><Text style={styles.count}>{room.listenerCount}</Text> connected listener{room.listenerCount === 1 ? "" : "s"}</Text>
    </View>
  </View>;
}

const styles = StyleSheet.create({
  discovery: { gap: 12 },
  hero: { minHeight: 92, flexDirection: "row", alignItems: "center", gap: 12, padding: 12, paddingLeft: 16, overflow: "hidden", borderRadius: 18, backgroundColor: colors.pinkSurfaceSoft, borderColor: colors.pinkBorderSoft, borderWidth: 1 },
  heroCompact: { padding: 10, paddingLeft: 12, gap: 8 },
  heroRim: { position: "absolute", width: 152, height: 152, borderRadius: 76, right: -20, top: -24, backgroundColor: colors.lavenderSurface },
  heroCopy: { flex: 1, minWidth: 0, gap: 4 },
  heroBrand: { flexDirection: "row", alignItems: "center", gap: 5, flexWrap: "wrap" },
  kicker: { color: colors.primaryPressed, fontWeight: "700", fontSize: 12, letterSpacing: 0.2 },
  heroTitle: { color: colors.textPrimary, fontSize: 25, lineHeight: 31, fontWeight: "800", letterSpacing: -0.5 },
  heroTitleCompact: { fontSize: 22, lineHeight: 28 },
  heroSubtitle: { color: colors.textSecondary, fontSize: 12, lineHeight: 17 },
  artwork: { width: 86, height: 86, borderRadius: 13, resizeMode: "cover" },
  artworkCompact: { width: 68, height: 68, borderRadius: 11 },
  subtitle: { color: colors.textSecondary, fontSize: 12, lineHeight: 17, fontWeight: "600" },
  statusLine: { flexDirection: "row", alignItems: "center", gap: 5 },
  availableDot: { backgroundColor: colors.success },
  inactiveDot: { backgroundColor: colors.offlineStatus },
  filterBlock: { gap: 4 },
  filterHeading: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 6 },
  filterLabel: { color: colors.textPrimary, fontSize: 13, fontWeight: "700" },
  filterToolbar: { flexDirection: "row", alignItems: "center", gap: 8 },
  filterScroll: { flex: 1, minWidth: 0 },
  filters: { gap: 7, alignItems: "center", paddingVertical: 1, paddingRight: 2 },
  refresh: { width: sizes.touchTarget, height: sizes.touchTarget, alignItems: "center", justifyContent: "center", borderRadius: 13, borderWidth: 1, borderColor: colors.pinkBorder, backgroundColor: colors.white },
  chip: { minHeight: sizes.touchTarget, justifyContent: "center", alignItems: "center", paddingHorizontal: 16, borderRadius: 14, borderWidth: 1, borderColor: colors.inputBorder, backgroundColor: colors.white },
  selected: { backgroundColor: colors.primaryButton, borderColor: colors.primaryButton },
  chipText: { color: colors.textSecondary, fontSize: 13, lineHeight: 18, fontWeight: "600" },
  selectedText: { color: colors.white, fontWeight: "700" },
  pressed: { opacity: 0.72 },
  empty: { alignItems: "center", gap: 7, paddingVertical: 16, paddingHorizontal: 14, borderRadius: 16, borderWidth: 1, borderColor: colors.inputBorder, backgroundColor: colors.white },
  stateIcon: { alignItems: "center", justifyContent: "center", width: 46, height: 46, borderRadius: 13, backgroundColor: colors.pinkSurfaceSoft },
  emptyTitle: { color: colors.textPrimary, fontSize: 16, lineHeight: 21, fontWeight: "700", textAlign: "center" },
  emptyCopy: { maxWidth: 310, color: colors.textSecondary, fontSize: 13, lineHeight: 18, textAlign: "center" },
  secondaryAction: { justifyContent: "center", alignItems: "center", minHeight: sizes.touchTarget, paddingHorizontal: 18, borderRadius: 12, backgroundColor: colors.pinkSurfaceSoft, borderWidth: 1, borderColor: colors.pinkBorder, marginTop: 1 },
  secondaryText: { color: colors.primaryPressed, fontSize: 13, fontWeight: "700" },
  roomList: { gap: 12 },
  roomGrid: { flexDirection: "row", flexWrap: "wrap", alignItems: "stretch" },
  roomFullWidth: { width: "100%" },
  roomCard: { flexGrow: 1, overflow: "hidden", borderRadius: 16, borderWidth: 1, borderColor: colors.inputBorder, backgroundColor: colors.white },
  roomTop: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 12, paddingVertical: 10, backgroundColor: colors.pinkSurfaceSoft },
  hostFrame: { borderRadius: 40, padding: 2, borderWidth: 1, borderColor: colors.pinkBorder, backgroundColor: colors.white },
  roomText: { flex: 1, minWidth: 0, gap: 4 },
  roomTitle: { fontSize: 16, lineHeight: 21, fontWeight: "800", color: colors.textPrimary, letterSpacing: -0.2 },
  host: { color: colors.textSecondary, fontSize: 12, lineHeight: 16 },
  hostName: { color: colors.textPrimary, fontWeight: "600" },
  badges: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 6 },
  languageTag: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 7, paddingVertical: 4, borderRadius: 8, backgroundColor: colors.white, maxWidth: "100%" },
  tagText: { fontSize: 11, fontWeight: "600", color: colors.textSecondary, flexShrink: 1 },
  liveTag: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 7, paddingVertical: 4, borderRadius: 8, backgroundColor: colors.primaryPressed },
  dot: { width: 7, height: 7, borderRadius: 4 },
  liveDot: { backgroundColor: colors.white },
  liveText: { color: colors.white, fontSize: 10, fontWeight: "800", letterSpacing: 0.3 },
  actions: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8, paddingHorizontal: 12, paddingVertical: 8 },
  roomMeta: { flexGrow: 1, flexBasis: 74 },
  speakers: { flexDirection: "row", alignItems: "center", paddingLeft: 5 },
  speakerFrame: { marginLeft: -5, borderRadius: 18, borderWidth: 1.5, borderColor: colors.white },
  join: { marginLeft: "auto", minWidth: 126, maxWidth: "100%", minHeight: sizes.touchTarget, paddingHorizontal: 13, borderRadius: 12, backgroundColor: colors.primaryButton, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 7 },
  joinPressed: { backgroundColor: colors.primaryPressed },
  joinText: { color: colors.white, fontWeight: "700", fontSize: 14, lineHeight: 19, flexShrink: 1, textAlign: "center" },
  listeners: { flexDirection: "row", alignItems: "center", gap: 7, minHeight: 32, paddingHorizontal: 12, paddingVertical: 7, backgroundColor: colors.offlineSurface, borderTopWidth: 1, borderTopColor: colors.border },
  listenerText: { flex: 1, color: colors.textSecondary, fontSize: 12, lineHeight: 17, fontWeight: "500" },
  count: { color: colors.textPrimary, fontWeight: "800" },
});
