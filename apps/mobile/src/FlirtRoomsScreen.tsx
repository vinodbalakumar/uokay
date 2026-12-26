import { Ionicons } from "@expo/vector-icons";
import type { LiveRoomSummary } from "@uokay/contracts";
import React, { useState } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, View, useWindowDimensions } from "react-native";
import { LocalizedPressable as Pressable, LocalizedText as Text, LocalizedTextInput as TextInput } from "./localization";
import { ProfileAvatar } from "./ProfileAvatar";
import { RoomFeatureArtwork } from "./RoomFeatureArtwork";
import { colors, radius, shadows, sizes, typography } from "./theme";
import { UOkayLogo } from "./UOkayLogo";
import { eligibleFlirtRooms } from "./room-feature-view";

export type FlirtRoomsScreenProps = {
  accountAge: number | null | undefined;
  rooms: LiveRoomSummary[];
  loading: boolean;
  error: string;
  actionBusy: boolean;
  selectedLanguage: string;
  languages: readonly string[];
  createOpen: boolean;
  roomTitle: string;
  roomLanguage: string;
  balanceBadge: React.ReactNode;
  onBack: () => void;
  onRefresh: () => void;
  onSelectLanguage: (language: string) => void;
  onToggleCreate: () => void;
  onRoomTitle: (title: string) => void;
  onRoomLanguage: (language: string) => void;
  onCreate: () => void;
  onOpenRoom: (room: LiveRoomSummary) => void;
};

/** Discovery-only UI: the existing join/create dialog and authenticated server enforce adult opt-in. */
export function FlirtRoomsScreen({ accountAge, rooms, loading, error, actionBusy, selectedLanguage, languages, createOpen, roomTitle, roomLanguage, balanceBadge, onBack, onRefresh, onSelectLanguage, onToggleCreate, onRoomTitle, onRoomLanguage, onCreate, onOpenRoom }: FlirtRoomsScreenProps) {
  const { width } = useWindowDimensions();
  const [measuredWidth, setMeasuredWidth] = useState(0);
  const wide = (measuredWidth || width) >= 760;
  const adultAccount = typeof accountAge === "number" && accountAge >= 18;
  const visibleRooms = adultAccount && !error ? eligibleFlirtRooms(rooms) : [];

  return <View testID="flirt-room-directory" style={styles.screen} onLayout={event => setMeasuredWidth(event.nativeEvent.layout.width)}>
    <ScrollView style={styles.scroll} contentContainerStyle={styles.list} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
      <View style={styles.header}>
        <Pressable accessibilityRole="button" accessibilityLabel="Back to Home" disabled={actionBusy} onPress={onBack} style={styles.iconButton}><Ionicons name="chevron-back" size={22} color={colors.textPrimary} /></Pressable>
        <View style={styles.logo}><UOkayLogo width={width < 360 ? 58 : 94} height={42} /></View>
        {balanceBadge}
      </View>
      <View style={styles.hero}>
        <View style={styles.heroCopy}>
          <View style={styles.heroLabel}><Ionicons name="heart-outline" size={14} color={colors.roomFeature.goldHighlight} /><Text style={styles.heroLabelText}>ADULTS ONLY</Text></View>
          <Text accessibilityRole="header" style={styles.heroTitle}>Flirt Room</Text>
          <Text style={styles.heroSubtitle}>Meet, talk and connect at your own pace.</Text>
        </View>
        <RoomFeatureArtwork kind="flirt" style={styles.heroArtwork} />
      </View>
      <View style={styles.safetyPanel}>
        <View style={styles.safetyIcon}><Ionicons name="shield-checkmark-outline" size={22} color={colors.primaryButton} /></View>
        <View style={styles.safetyCopy}>
          <Text style={styles.safetyTitle}>18+ · Respect & consent</Text>
          <Text style={styles.meta}>Age eligibility and explicit opt-in are checked before joining or hosting. Audio only; no video. Keep conversations respectful.</Text>
        </View>
      </View>
      {!adultAccount ? <View style={styles.stateCard}>
        <Ionicons name="lock-closed-outline" size={28} color={colors.primaryButton} /><Text style={styles.stateTitle}>18+ account required</Text>
        <Text style={styles.stateCopy}>Your account date of birth must show that you are 18 or older to browse or join Flirt Rooms.</Text>
        <Pressable accessibilityRole="button" onPress={onBack} style={styles.outlineButton}><Text style={styles.outlineText}>Back to Home</Text></Pressable>
      </View> : <>
        <View style={styles.sectionHeader}>
          <View style={styles.sectionCopy}><Text accessibilityRole="header" style={styles.sectionTitle}>Explore rooms</Text><Text style={styles.meta}>{loading ? "Checking rooms…" : error ? "Room status unavailable" : `${visibleRooms.length} audio room${visibleRooms.length === 1 ? "" : "s"}`}</Text></View>
          <Pressable testID="flirt-create-toggle" accessibilityRole="button" accessibilityState={{ expanded: createOpen, disabled: actionBusy }} accessibilityLabel={createOpen ? "Close create room" : "Create an 18 plus Flirt Room"} disabled={actionBusy} onPress={onToggleCreate} style={styles.primaryButton}><Ionicons name={createOpen ? "close" : "add"} size={19} color={colors.white} /><Text style={styles.primaryText}>{createOpen ? "Close" : "Create"}</Text></Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="Refresh Flirt Rooms" disabled={loading || actionBusy} onPress={onRefresh} style={styles.iconButton}>{loading ? <ActivityIndicator size="small" color={colors.primaryButton} /> : <Ionicons name="refresh-outline" size={20} color={colors.primaryButton} />}</Pressable>
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filters} keyboardShouldPersistTaps="handled">
          {["all", ...languages].map(language => {
            const selected = selectedLanguage === language;
            return <Pressable key={language} accessibilityRole="radio" accessibilityState={{ checked: selected, disabled: loading || actionBusy }} accessibilityLabel={language === "all" ? "All languages" : language} disabled={loading || actionBusy} onPress={() => onSelectLanguage(language)} style={[styles.filter, selected && styles.filterSelected]}><Text style={[styles.filterText, selected && styles.filterTextSelected]}>{language === "all" ? "All" : language}</Text></Pressable>;
          })}
        </ScrollView>
        {createOpen ? <View style={styles.createCard}>
          <Text accessibilityRole="header" style={styles.cardTitle}>Start an 18+ room</Text>
          <Text style={styles.meta}>Choose a conversation name and language. You will confirm adult opt-in before creating the audio room.</Text>
          <Text style={styles.inputLabel}>Room title</Text>
          <TextInput value={roomTitle} onChangeText={onRoomTitle} maxLength={60} editable={!actionBusy} accessibilityLabel="Room title" placeholder="What would you like to talk about?" placeholderTextColor={colors.textMuted} autoCapitalize="sentences" style={styles.input} />
          <Text style={styles.inputLabel}>Language</Text>
          <TextInput value={roomLanguage} onChangeText={onRoomLanguage} maxLength={40} editable={!actionBusy} accessibilityLabel="Language" placeholder="English" placeholderTextColor={colors.textMuted} autoCapitalize="words" style={styles.input} />
          <Pressable accessibilityRole="button" accessibilityState={{ disabled: actionBusy }} disabled={actionBusy} onPress={onCreate} style={styles.primaryButton}>{actionBusy ? <ActivityIndicator size="small" color={colors.white} /> : <Ionicons name="mic-outline" size={20} color={colors.white} />}<Text style={styles.primaryText}>Create 18+ Flirt Room</Text></Pressable>
        </View> : null}
        {error ? <View accessibilityRole="alert" style={styles.stateCard}><Ionicons name="cloud-offline-outline" size={28} color={colors.primaryButton} /><Text style={styles.stateTitle}>Rooms unavailable</Text><Text style={styles.stateCopy}>{error}</Text><Pressable accessibilityRole="button" disabled={loading || actionBusy} onPress={onRefresh} style={styles.outlineButton}><Text style={styles.outlineText}>Try again</Text></Pressable></View>
          : loading ? <View style={styles.stateCard}><ActivityIndicator color={colors.primaryButton} /><Text style={styles.stateTitle}>Finding audio rooms</Text></View>
          : visibleRooms.length === 0 ? <View style={styles.stateCard}><View style={styles.emptyArtwork}><RoomFeatureArtwork kind="flirt" style={styles.emptyArtworkFill} /></View><Text style={styles.stateTitle}>No Flirt Rooms are live</Text><Text style={styles.stateCopy}>Rooms appear when an eligible adult host is connected. Refresh or start your own conversation.</Text><Pressable accessibilityRole="button" disabled={actionBusy} onPress={createOpen ? onRefresh : onToggleCreate} style={styles.outlineButton}><Text style={styles.outlineText}>{createOpen ? "Refresh rooms" : "Create a room"}</Text></Pressable></View>
          : <View style={[styles.cardList, wide && styles.cardGrid]}>
            {visibleRooms.map(room => <View key={room.id} style={[styles.roomCard, wide && styles.roomWide]}>
              <View style={styles.roomTop}>
                <ProfileAvatar imageUri={room.host.avatarUrl} fallbackImageUri={room.host.defaultAvatar?.assetKey} displayName={room.host.nickname} gender={room.host.gender} size={62} online={false} />
                <View style={styles.roomIdentity}>
                  <Text translateContent={false} numberOfLines={2} style={styles.cardTitle}>{room.title}</Text>
                  <Text translateContent={false} numberOfLines={1} style={styles.meta}>Hosted by {room.host.nickname}</Text>
                  <Text translateContent={false} numberOfLines={1} style={styles.meta}>{room.language}</Text>
                </View>
                <View style={styles.liveBadge}><View style={styles.liveDot} /><Text style={styles.liveText}>LIVE</Text></View>
              </View>
              <View style={styles.roomDetails}>
                <View style={styles.detailChip}><Ionicons name="headset-outline" size={16} color={colors.secondaryPressed} /><Text style={styles.detailText}>{room.listenerCount} listening</Text></View>
                <View style={styles.detailChip}><Ionicons name="mic-outline" size={16} color={colors.primaryButton} /><Text style={styles.detailText}>Audio only</Text></View>
              </View>
              <Pressable accessibilityRole="button" accessibilityLabel={`View room ${room.title}; opt in before joining`} disabled={actionBusy} onPress={() => onOpenRoom(room)} style={styles.outlineButton}><Text style={styles.outlineText}>View room</Text><Ionicons name="chevron-forward" size={17} color={colors.primaryButton} /></Pressable>
            </View>)}
          </View>}
      </>}
    </ScrollView>
  </View>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, alignItems: "center", backgroundColor: colors.background },
  scroll: { flex: 1, width: "100%", maxWidth: 1040 },
  list: { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 24, gap: 14 },
  header: { flexDirection: "row", alignItems: "center", minHeight: 52 },
  logo: { flex: 1, minWidth: 0, alignItems: "center" },
  iconButton: { width: sizes.touchTarget, height: sizes.touchTarget, alignItems: "center", justifyContent: "center", borderRadius: 14, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.border },
  hero: { flexDirection: "row", alignItems: "center", minHeight: 132, padding: 16, gap: 12, overflow: "hidden", borderRadius: radius.card, backgroundColor: colors.roomFeature.flirtHero },
  heroCopy: { flex: 1, minWidth: 0, gap: 6 },
  heroLabel: { flexDirection: "row", alignItems: "center", gap: 5 },
  heroLabelText: { ...typography.sectionLabel, fontSize: 10, color: colors.roomFeature.goldHighlight },
  heroTitle: { color: colors.white, fontSize: 26, lineHeight: 32, fontWeight: "800" },
  heroSubtitle: { color: colors.roomFeature.flirtHeroSubtitle, fontSize: 13, lineHeight: 19 },
  heroArtwork: { width: 102, height: 106, borderRadius: 15, overflow: "hidden" },
  safetyPanel: { flexDirection: "row", alignItems: "flex-start", gap: 11, padding: 14, borderRadius: 16, borderWidth: 1, borderColor: colors.pinkBorder, backgroundColor: colors.pinkSurfaceSoft },
  safetyIcon: { width: 42, height: 42, alignItems: "center", justifyContent: "center", backgroundColor: colors.pinkSurface, borderRadius: 12 },
  safetyCopy: { flex: 1, minWidth: 0, gap: 5 },
  safetyTitle: { ...typography.cardTitle, color: colors.textPrimary, fontSize: 15, lineHeight: 20 },
  meta: { color: colors.textSecondary, fontSize: 13, lineHeight: 19 },
  sectionHeader: { flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" },
  sectionCopy: { flex: 1, minWidth: 100, gap: 2 },
  sectionTitle: { ...typography.sectionTitle, color: colors.textPrimary, fontSize: 20 },
  primaryButton: { minHeight: sizes.touchTarget, flexDirection: "row", justifyContent: "center", alignItems: "center", gap: 6, backgroundColor: colors.primaryButton, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 5 },
  primaryText: { color: colors.white, fontSize: 13, lineHeight: 18, fontWeight: "700", textAlign: "center" },
  filters: { flexDirection: "row", alignItems: "center", gap: 8, paddingBottom: 1 },
  filter: { minHeight: sizes.touchTarget, justifyContent: "center", borderRadius: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.white, paddingHorizontal: 16 },
  filterSelected: { borderColor: colors.textPrimary, backgroundColor: colors.textPrimary },
  filterText: { color: colors.textSecondary, fontSize: 14, fontWeight: "600" },
  filterTextSelected: { color: colors.white },
  createCard: { gap: 9, padding: 16, borderRadius: radius.card, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.white, ...shadows.card },
  cardTitle: { color: colors.textPrimary, fontSize: 16, lineHeight: 22, fontWeight: "700" },
  inputLabel: { color: colors.textPrimary, fontSize: 13, fontWeight: "600" },
  input: { minHeight: 50, borderWidth: 1, borderColor: colors.inputBorder, borderRadius: 12, backgroundColor: colors.background, paddingHorizontal: 12, paddingVertical: 10, color: colors.textPrimary, fontSize: 15 },
  stateCard: { alignItems: "center", gap: 11, padding: 22, borderRadius: radius.card, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.border },
  stateTitle: { ...typography.cardTitle, color: colors.textPrimary, textAlign: "center" },
  stateCopy: { ...typography.supportingText, color: colors.textSecondary, textAlign: "center" },
  emptyArtwork: { width: 84, height: 68, overflow: "hidden", borderRadius: 12 },
  emptyArtworkFill: { flex: 1 },
  outlineButton: { minHeight: sizes.touchTarget, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 7, paddingHorizontal: 16, borderRadius: 12, borderWidth: 1, borderColor: colors.pinkBorder, backgroundColor: colors.pinkSurfaceSoft },
  outlineText: { fontSize: 14, fontWeight: "700", color: colors.primaryButton, textAlign: "center" },
  cardList: { gap: 12 },
  cardGrid: { flexDirection: "row", flexWrap: "wrap" },
  roomCard: { width: "100%", gap: 12, padding: 14, borderRadius: radius.card, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.white, ...shadows.card },
  roomWide: { width: "48.7%", minWidth: 0 },
  roomTop: { flexDirection: "row", alignItems: "flex-start", gap: 10 },
  roomIdentity: { flex: 1, minWidth: 0, gap: 3 },
  liveBadge: { flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 7, paddingVertical: 5, borderRadius: 7, backgroundColor: colors.pinkSurface },
  liveDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: colors.primaryButton },
  liveText: { color: colors.primaryButton, fontSize: 11, fontWeight: "700" },
  roomDetails: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  detailChip: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 9, paddingVertical: 6, borderRadius: 8, backgroundColor: colors.offlineSurface },
  detailText: { color: colors.textPrimary, fontSize: 12, fontWeight: "600" },
});
