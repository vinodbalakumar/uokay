import React, { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Image, ScrollView, StyleSheet, View, useWindowDimensions } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import type { AuthSession, LiveRoomSummary } from "@uokay/contracts";
import { LocalizedPressable as Pressable, LocalizedText as Text } from "./localization";
import { ProfileAvatar } from "./ProfileAvatar";
import { getLiveRooms } from "./services/api";
import { colors, sizes } from "./theme";
import { GROUP_LIVE_ROOM_CATEGORY, liveRadioColumnCount, liveRadioLanguages, liveRadioRooms } from "./group-live-room";

/** Browsing the radio directory never joins a room or opens a microphone. */
export function GroupLiveRoom({ session, onOpen }: { session: AuthSession; onOpen: (room: LiveRoomSummary) => void }) {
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
  const rooms = ready ? result.rooms : [];
  const options = liveRadioLanguages([], [...languages, ...session.user.languages], language);

  return <View style={styles.discovery} onLayout={event => setContentWidth(event.nativeEvent.layout.width)}>
    <View testID="group-live-room-banner" style={[styles.hero, compact && styles.heroCompact]}>
      <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.heroRim} />
      <View style={styles.heroCopy}>
        <View style={styles.heroBrand}><Ionicons name="radio-outline" size={16} color={colors.white} /><Text style={styles.kicker}>UOkay Radio</Text></View>
        <Text accessibilityRole="header" style={[styles.heroTitle, compact && styles.heroTitleCompact]}>Live Room</Text>
        <Text style={styles.heroSubtitle}>Listen, connect and enjoy free audio with approved hosts.</Text>
        <View style={styles.freeBadge}><Ionicons name="headset-outline" size={14} color={colors.white} /><Text style={styles.freeText}>Free audio · no gifts</Text></View>
      </View>
      <Image accessible={false} accessibilityIgnoresInvertColors source={require("../assets/rooms/live-radio.jpg")} style={[styles.artwork, compact && styles.artworkCompact]} />
    </View>
    <View style={styles.section}>
      <View style={styles.sectionCopy}>
        <Text accessibilityRole="header" style={styles.title}>Live audio rooms</Text>
        {ready && !failed ? <View style={styles.statusLine}><View style={[styles.dot, rooms.length ? styles.availableDot : styles.inactiveDot]} /><Text style={styles.subtitle}>{rooms.length} live room{rooms.length === 1 ? "" : "s"}</Text></View> : <Text style={styles.subtitle}>Discover live conversations</Text>}
      </View>
      <Pressable testID="group-radio-refresh" accessibilityRole="button" accessibilityLabel="Refresh live rooms" accessibilityState={{ busy: !ready, disabled: !ready }} disabled={!ready} onPress={() => setRefresh(value => value + 1)} style={({ pressed }) => [styles.refresh, pressed && styles.pressed]}>
        {!ready ? <ActivityIndicator size="small" color={colors.primaryButton} /> : <Ionicons name="refresh-outline" size={21} color={colors.textPrimary} />}
      </Pressable>
    </View>
    <View style={styles.filterBlock}>
      <Text style={styles.filterLabel}>Language</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filters}>
        {options.map(option => {
          const selected = option.toLowerCase() === language.toLowerCase();
          return <Pressable key={option} testID={option === "all" ? "group-radio-language-all" : undefined} accessibilityRole="radio" accessibilityLabel={option === "all" ? "All languages" : option} accessibilityState={{ checked: selected }} onPress={() => setLanguage(option)} style={({ pressed }) => [styles.chip, selected && styles.selected, pressed && styles.pressed]}>
            {selected ? <Ionicons name="checkmark" size={15} color={colors.primaryPressed} /> : null}
            <Text translateContent={option === "all"} style={[styles.chipText, selected && styles.selectedText]}>{option === "all" ? "All" : option}</Text>
          </Pressable>;
        })}
      </ScrollView>
    </View>
    {!ready ? <RadioState icon="radio-outline" title="Finding live rooms…" loading /> : failed ? <RadioState icon="cloud-offline-outline" title="Rooms unavailable" body="Check your connection and try again." action="Try again" onAction={() => setRefresh(value => value + 1)} /> : rooms.length === 0 ? <RadioState icon="radio-outline" title="No live rooms right now" body="Approved hosts appear here when their audio is connected. Check back later." action={language !== "all" ? "All languages" : undefined} onAction={() => setLanguage("all")} /> : null}
    <View style={[styles.roomList, twoColumns && styles.roomGrid]}>
      {rooms.map(room => <View key={room.id} style={twoColumns ? { width: (contentWidth - 12) / 2 } : styles.roomFullWidth}>
        <LiveRoomCard room={room} compact={compact} onOpen={() => onOpen(room)} />
      </View>)}
    </View>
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
  const avatarSize = compact ? 48 : 56;
  return <View testID="group-radio-room-card" style={styles.roomCard}>
    <View style={styles.roomTop}>
      <View style={styles.hostFrame}>
        <ProfileAvatar imageUri={room.host.avatarUrl} fallbackImageUri={room.host.defaultAvatar?.assetKey} displayName={room.host.nickname} gender={room.host.gender} size={avatarSize} />
      </View>
      <View style={styles.roomText}>
        <View style={styles.badges}>
          <View style={styles.liveTag}><View style={[styles.dot, styles.liveDot]} /><Text style={styles.liveText}>LIVE</Text></View>
          <View style={styles.languageTag}><Ionicons name="globe-outline" size={13} color={colors.textSecondary} /><Text translateContent={false} numberOfLines={1} style={styles.tagText}>{room.language}</Text></View>
        </View>
        <Text accessibilityRole="header" translateContent={false} numberOfLines={2} style={styles.roomTitle}>{room.title}</Text>
        <Text numberOfLines={1} style={styles.host}>Hosted by <Text translateContent={false} style={styles.hostName}>{room.host.nickname}</Text></Text>
      </View>
    </View>
    <View style={styles.actions}>
      <View style={styles.roomMeta}>
        {speakers.length ? <View style={styles.speakers}>{speakers.map(person => <View key={person.id} style={styles.speakerFrame}><ProfileAvatar imageUri={person.avatarUrl} fallbackImageUri={person.defaultAvatar?.assetKey} displayName={person.nickname} gender={person.gender} size={27} /></View>)}</View> : <Ionicons name="mic-outline" size={22} color={colors.secondaryPressed} />}
        <Text style={styles.smallCopy}>Free audio · no gifts</Text>
      </View>
      <Pressable testID="group-radio-join" accessibilityRole="button" accessibilityLabel={`Join Room: ${room.title}, hosted by ${room.host.nickname}`} onPress={onOpen} style={({ pressed }) => [styles.join, pressed && styles.joinPressed]}>
        <Ionicons name="headset-outline" size={17} color={colors.white} /><Text style={styles.joinText}>Join Room</Text><Ionicons name="arrow-forward" size={15} color={colors.white} />
      </Pressable>
    </View>
    <View style={styles.listeners}>
      <Ionicons name="headset-outline" size={16} color={colors.secondaryPressed} />
      <Text style={styles.listenerText}><Text style={styles.count}>{room.listenerCount}</Text> connected listener{room.listenerCount === 1 ? "" : "s"}</Text>
    </View>
  </View>;
}

const styles = StyleSheet.create({
  discovery: { gap: 18 },
  hero: { minHeight: 166, flexDirection: "row", alignItems: "center", gap: 14, padding: 17, overflow: "hidden", borderRadius: 20, backgroundColor: colors.textPrimary },
  heroCompact: { padding: 13, gap: 9 },
  heroRim: { position: "absolute", width: 196, height: 196, borderRadius: 98, right: -39, top: -48, backgroundColor: colors.secondary, opacity: 0.14 },
  heroCopy: { flex: 1, minWidth: 0, gap: 6 },
  heroBrand: { flexDirection: "row", alignItems: "center", gap: 6, flexWrap: "wrap" },
  kicker: { color: colors.white, fontWeight: "600", fontSize: 12, letterSpacing: 0.4 },
  heroTitle: { color: colors.white, fontSize: 27, lineHeight: 33, fontWeight: "800", letterSpacing: -0.5 },
  heroTitleCompact: { fontSize: 24, lineHeight: 29 },
  heroSubtitle: { color: colors.radioStage.secondaryText, fontSize: 12, lineHeight: 18 },
  freeBadge: { alignSelf: "flex-start", flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 5, paddingVertical: 5, paddingHorizontal: 9, borderRadius: 9, backgroundColor: colors.radioStage.badgeSurface, marginTop: 3 },
  freeText: { color: colors.white, fontSize: 11, lineHeight: 15, fontWeight: "600" },
  artwork: { width: 108, height: 108, borderRadius: 16, resizeMode: "cover" },
  artworkCompact: { width: 74, height: 74, borderRadius: 12 },
  section: { flexDirection: "row", alignItems: "center", gap: 12 },
  sectionCopy: { flex: 1, minWidth: 0, gap: 5 },
  title: { color: colors.textPrimary, fontSize: 21, lineHeight: 27, fontWeight: "800", letterSpacing: -0.4 },
  subtitle: { color: colors.textSecondary, fontSize: 13, lineHeight: 18 },
  statusLine: { flexDirection: "row", alignItems: "center", gap: 6 },
  availableDot: { backgroundColor: colors.success },
  inactiveDot: { backgroundColor: colors.offlineStatus },
  refresh: { width: sizes.touchTarget, height: sizes.touchTarget, alignItems: "center", justifyContent: "center", borderRadius: 13, borderWidth: 1, borderColor: colors.inputBorder, backgroundColor: colors.white },
  filterBlock: { gap: 6, marginTop: -4 },
  filterLabel: { color: colors.textSecondary, fontSize: 12, fontWeight: "600" },
  filters: { gap: 8, alignItems: "center", paddingVertical: 2, paddingRight: 4 },
  chip: { minHeight: sizes.touchTarget, justifyContent: "center", alignItems: "center", flexDirection: "row", gap: 5, paddingHorizontal: 14, borderRadius: 13, borderWidth: 1, borderColor: colors.inputBorder, backgroundColor: colors.white },
  selected: { backgroundColor: colors.pinkSurfaceSoft, borderColor: colors.primaryButton },
  chipText: { color: colors.textSecondary, fontSize: 14, lineHeight: 19, fontWeight: "600" },
  selectedText: { color: colors.primaryPressed, fontWeight: "700" },
  pressed: { opacity: 0.72 },
  empty: { alignItems: "center", gap: 9, paddingVertical: 26, paddingHorizontal: 20, borderRadius: 18, borderWidth: 1, borderColor: colors.inputBorder, backgroundColor: colors.white },
  stateIcon: { alignItems: "center", justifyContent: "center", width: 58, height: 58, borderRadius: 17, backgroundColor: colors.pinkSurfaceSoft, marginBottom: 2 },
  emptyTitle: { color: colors.textPrimary, fontSize: 17, lineHeight: 22, fontWeight: "700", textAlign: "center" },
  emptyCopy: { maxWidth: 310, color: colors.textSecondary, fontSize: 14, lineHeight: 20, textAlign: "center" },
  secondaryAction: { justifyContent: "center", alignItems: "center", minHeight: sizes.touchTarget, paddingHorizontal: 18, borderRadius: 11, backgroundColor: colors.pinkSurfaceSoft, borderWidth: 1, borderColor: colors.pinkBorder, marginTop: 4 },
  secondaryText: { color: colors.primaryPressed, fontSize: 13, fontWeight: "700" },
  roomList: { gap: 12 },
  roomGrid: { flexDirection: "row", flexWrap: "wrap", alignItems: "stretch" },
  roomFullWidth: { width: "100%" },
  roomCard: { flexGrow: 1, overflow: "hidden", borderRadius: 18, borderWidth: 1, borderColor: colors.inputBorder, backgroundColor: colors.white },
  roomTop: { flexDirection: "row", alignItems: "center", gap: 12, padding: 14, backgroundColor: colors.blueSurface },
  hostFrame: { borderRadius: 40, padding: 2, borderWidth: 1, borderColor: colors.white, backgroundColor: colors.white },
  roomText: { flex: 1, minWidth: 0, gap: 5 },
  roomTitle: { fontSize: 17, lineHeight: 22, fontWeight: "800", color: colors.textPrimary, letterSpacing: -0.2 },
  host: { color: colors.textSecondary, fontSize: 12, lineHeight: 17 },
  hostName: { color: colors.textPrimary, fontWeight: "600" },
  badges: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 6 },
  languageTag: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 8, paddingVertical: 5, borderRadius: 8, backgroundColor: colors.white, maxWidth: "100%" },
  tagText: { fontSize: 11, fontWeight: "600", color: colors.textSecondary, flexShrink: 1 },
  liveTag: { flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 8, paddingVertical: 5, borderRadius: 8, backgroundColor: colors.primaryPressed },
  dot: { width: 7, height: 7, borderRadius: 4 },
  liveDot: { backgroundColor: colors.white },
  liveText: { color: colors.white, fontSize: 10, fontWeight: "800", letterSpacing: 0.4 },
  actions: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 10, padding: 13, marginTop: 1 },
  roomMeta: { flexGrow: 1, flexBasis: 100, gap: 5 },
  smallCopy: { color: colors.textSecondary, fontSize: 12, lineHeight: 17 },
  speakers: { flexDirection: "row", alignItems: "center", paddingLeft: 5 },
  speakerFrame: { marginLeft: -5, borderRadius: 18, borderWidth: 1.5, borderColor: colors.white },
  join: { flexGrow: 1, minHeight: sizes.touchTarget, paddingHorizontal: 12, borderRadius: 12, backgroundColor: colors.primaryButton, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 7 },
  joinPressed: { backgroundColor: colors.primaryPressed },
  joinText: { color: colors.white, fontWeight: "700", fontSize: 14, lineHeight: 19 },
  listeners: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 40, paddingHorizontal: 14, paddingVertical: 10, backgroundColor: colors.offlineSurface, borderTopWidth: 1, borderTopColor: colors.border },
  listenerText: { flex: 1, color: colors.textSecondary, fontSize: 12, lineHeight: 18, fontWeight: "500" },
  count: { color: colors.textPrimary, fontWeight: "800" },
});
