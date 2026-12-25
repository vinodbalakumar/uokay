import React, { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Image, ScrollView, StyleSheet, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import type { AuthSession, LiveRoomSummary } from "@uokay/contracts";
import { LocalizedPressable as Pressable, LocalizedText as Text } from "./localization";
import { ProfileAvatar } from "./ProfileAvatar";
import { getLiveRooms } from "./services/api";
import { colors, sizes } from "./theme";
import { GROUP_LIVE_ROOM_CATEGORY, liveRadioLanguages, liveRadioRooms } from "./group-live-room";

export function GroupLiveRoom({ session, onOpen }: { session: AuthSession; onOpen: (room: LiveRoomSummary) => void }) {
  const sessionRef = useRef(session);
  sessionRef.current = session;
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
  return <View style={styles.discovery}>
    <View testID="group-live-room-banner" style={styles.hero}>
      <View style={styles.heroAura} />
      <View style={styles.heroCopy}><Text style={styles.kicker}>UOkay Radio</Text><Text style={styles.heroTitle}>Live Room</Text><Text style={styles.subtitle}>Listen, connect and enjoy free audio with approved hosts.</Text></View>
      <Image accessible={false} accessibilityIgnoresInvertColors source={require("../assets/rooms/live-radio.jpg")} style={styles.artwork} />
    </View>
    <View style={styles.section}><View style={styles.sectionCopy}><Text style={styles.title}>Live audio rooms</Text><Text style={styles.subtitle}>{ready && !failed ? `${rooms.length} live room${rooms.length === 1 ? "" : "s"}` : "Discover live conversations"}</Text></View><Pressable accessibilityRole="button" accessibilityLabel="Refresh live rooms" onPress={() => setRefresh(value => value + 1)} style={styles.refresh}><Ionicons name="refresh-outline" size={22} color={colors.primaryButton} /></Pressable></View>
    <Text style={styles.filterLabel}>Language</Text>
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filters}>
      {options.map(option => { const selected = option.toLowerCase() === language.toLowerCase(); return <Pressable key={option} accessibilityRole="radio" accessibilityLabel={option === "all" ? "All languages" : option} accessibilityState={{ checked: selected }} onPress={() => setLanguage(option)} style={[styles.chip, selected && styles.selected]}><Text style={[styles.chipText, selected && styles.selectedText]}>{option === "all" ? "All" : option}</Text></Pressable>; })}
    </ScrollView>
    {!ready ? <View style={styles.empty}><ActivityIndicator color={colors.primaryButton} /><Text style={styles.subtitle}>Finding live rooms…</Text></View> : failed ? <View style={styles.empty}><Ionicons name="cloud-offline-outline" size={28} color={colors.primaryButton} /><Text style={styles.title}>Rooms unavailable</Text><Text style={styles.subtitle}>Check your connection and try again.</Text><Pressable accessibilityRole="button" onPress={() => setRefresh(value => value + 1)} style={styles.join}><Text style={styles.joinText}>Try again</Text></Pressable></View> : rooms.length === 0 ? <View style={styles.empty}><Ionicons name="radio-outline" size={32} color={colors.primaryButton} /><Text style={styles.title}>No live rooms right now</Text><Text style={styles.subtitle}>Approved hosts appear here when their audio is connected. Check back later.</Text></View> : null}
    {rooms.map(room => <LiveRoomCard key={room.id} room={room} onOpen={() => onOpen(room)} />)}
  </View>;
}

function LiveRoomCard({ room, onOpen }: { room: LiveRoomSummary; onOpen: () => void }) {
  const speakers = [...new Map(room.speakers.filter(speaker => speaker.user.id !== room.host.id).map(speaker => [speaker.user.id, speaker.user])).values()].slice(0, 3);
  return <View style={styles.roomCard}>
    <View style={styles.roomTop}>
      <ProfileAvatar imageUri={room.host.avatarUrl} fallbackImageUri={room.host.defaultAvatar?.assetKey} displayName={room.host.nickname} gender={room.host.gender} size={58} />
      <View style={styles.roomText}>
        <Text translateContent={false} numberOfLines={2} style={styles.roomTitle}>{room.title}</Text><Text numberOfLines={1} style={styles.host}>Hosted by <Text translateContent={false}>{room.host.nickname}</Text></Text>
        <View style={styles.badges}><View style={styles.tag}><Ionicons name="globe-outline" size={13} color={colors.textSecondary} /><Text translateContent={false} style={styles.tagText}>{room.language}</Text></View><View style={[styles.tag, styles.liveTag]}><View style={styles.dot} /><Text style={styles.liveText}>LIVE</Text></View></View>
      </View>
    </View>
    <View style={styles.actions}><View style={styles.roomMeta}>{speakers.length ? <View style={styles.speakers}>{speakers.map(person => <ProfileAvatar key={person.id} imageUri={person.avatarUrl} fallbackImageUri={person.defaultAvatar?.assetKey} displayName={person.nickname} gender={person.gender} size={26} />)}</View> : null}<Text style={styles.subtitle}>Free audio · no gifts</Text></View><Pressable accessibilityRole="button" accessibilityLabel={`Join Room: ${room.title}, hosted by ${room.host.nickname}`} onPress={onOpen} style={styles.join}><Ionicons name="headset-outline" size={18} color={colors.white} /><Text style={styles.joinText}>Join Room</Text></Pressable></View>
    <View style={styles.listeners}><Ionicons name="headset-outline" size={16} color={colors.textSecondary} /><Text style={styles.listenerText}>{room.listenerCount} connected listener{room.listenerCount === 1 ? "" : "s"}</Text></View>
  </View>;
}

const styles = StyleSheet.create({
  discovery: { gap: 10 }, hero: { minHeight: 112, flexDirection: "row", alignItems: "center", gap: 12, padding: 14, overflow: "hidden", borderRadius: 20, backgroundColor: colors.blueSurface, borderWidth: 1, borderColor: colors.blueBorder }, heroAura: { position: "absolute", backgroundColor: colors.white, width: 150, height: 150, borderRadius: 75, right: -30, top: -50, opacity: 0.7 }, heroCopy: { flex: 1, minWidth: 0, gap: 3 }, kicker: { color: colors.primaryPressed, fontWeight: "800", fontSize: 11 }, heroTitle: { color: colors.textPrimary, fontSize: 20, fontWeight: "900" }, subtitle: { color: colors.textSecondary, fontSize: 12, lineHeight: 17 }, artwork: { width: 76, height: 76, borderRadius: 16, resizeMode: "cover" },
  section: { flexDirection: "row", alignItems: "center", gap: 8 }, sectionCopy: { flex: 1, minWidth: 0, gap: 3 }, title: { color: colors.textPrimary, fontSize: 16, fontWeight: "900" }, refresh: { width: sizes.touchTarget, height: sizes.touchTarget, alignItems: "center", justifyContent: "center", borderRadius: 14, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.white }, filterLabel: { color: colors.textSecondary, fontSize: 11, fontWeight: "700" }, filters: { gap: 7, alignItems: "center", paddingVertical: 2, paddingRight: 4 }, chip: { minHeight: sizes.touchTarget, justifyContent: "center", paddingHorizontal: 13, borderRadius: 24, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.white }, selected: { backgroundColor: colors.pinkSurface, borderColor: colors.primary }, chipText: { color: colors.textSecondary, fontSize: 12, fontWeight: "700" }, selectedText: { color: colors.primaryPressed, fontWeight: "900" },
  empty: { alignItems: "center", gap: 8, padding: 20, borderRadius: 18, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.white }, roomCard: { overflow: "hidden", borderRadius: 18, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.white }, roomTop: { flexDirection: "row", alignItems: "flex-start", gap: 11, padding: 12, backgroundColor: colors.lavenderSurface }, roomText: { flex: 1, minWidth: 0, gap: 4 }, roomTitle: { fontSize: 15, lineHeight: 20, fontWeight: "900", color: colors.textPrimary }, host: { color: colors.textSecondary, fontSize: 12 }, badges: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 5 }, tag: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 7, paddingVertical: 4, borderRadius: 20, backgroundColor: colors.white }, tagText: { fontSize: 11, fontWeight: "700", color: colors.textSecondary }, liveTag: { backgroundColor: colors.successSurface }, dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.success }, liveText: { color: colors.success, fontSize: 10, fontWeight: "900" },
  actions: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 8, padding: 10 }, roomMeta: { flexGrow: 1, flexBasis: 100, gap: 4 }, speakers: { flexDirection: "row", alignItems: "center", gap: 3 }, join: { minHeight: sizes.touchTarget, paddingHorizontal: 14, borderRadius: 15, backgroundColor: colors.primaryButton, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6 }, joinText: { color: colors.white, fontWeight: "900", fontSize: 13 }, listeners: { flexDirection: "row", alignItems: "center", gap: 7, minHeight: 34, paddingHorizontal: 12, paddingVertical: 7, backgroundColor: colors.offlineSurface }, listenerText: { color: colors.textSecondary, fontSize: 12, fontWeight: "700" },
});
