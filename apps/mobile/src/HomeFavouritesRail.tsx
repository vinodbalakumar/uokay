import React, { useEffect, useState } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import type { UserProfile } from "@uokay/contracts";
import type { FavouritesSnapshot } from "./favourites-store";
import { peerPresenceAt, withCanonicalPeerPresence } from "./favourites-store-core";
import { type HomeFavouritesView, homeFavouritesView, HOME_FAVOURITES_MAX_AGE_MS } from "./home-favourites-model";
import { LocalizedPressable as Pressable, LocalizedText as Text } from "./localization";
import { ProfileAvatar } from "./ProfileAvatar";
import { presenceLabel } from "./presence";
import { CardPresenceLabel } from "./CardPresenceLabel";
import { colors, radius, sizes } from "./theme";
import { FavouriteReadyBadge, useReducedMotion } from "./FavouriteReadyBadge";
import { favouriteReadyToTalk, sessionCallEnabled } from "./sessions-model";
import type { CallerCallPreferences } from "./caller-call-mode";

export function HomeFavouritesRail({ sessionUserId, snapshot, featured, caller, callAvailable, active, onViewAll, onRetry, onOpenProfile }: {
  sessionUserId: string;
  snapshot: FavouritesSnapshot;
  featured?: UserProfile;
  caller: CallerCallPreferences;
  callAvailable: boolean;
  active: boolean;
  onViewAll: () => void;
  onRetry: () => void;
  onOpenProfile: (profile: UserProfile) => void;
}) {
  const [clock, setClock] = useState(Date.now);
  const reducedMotion = useReducedMotion(active);
  useEffect(() => {
    if (snapshot.loadedAt === null) return;
    const expireIn = Math.max(0, snapshot.loadedAt + HOME_FAVOURITES_MAX_AGE_MS + 1 - Date.now());
    const timer = setTimeout(() => setClock(Date.now()), expireIn);
    const waveExpiry = setTimeout(() => setClock(Date.now()), Math.max(0, snapshot.loadedAt + 45_001 - Date.now()));
    return () => { clearTimeout(timer); clearTimeout(waveExpiry); };
  }, [snapshot.loadedAt]);
  const now = Math.max(clock, Date.now());
  const view: HomeFavouritesView = homeFavouritesView(snapshot, sessionUserId, now);
  return <View testID="home-favourites-section" style={styles.section}>
    <View style={styles.heading}>
      <View style={styles.headingTitle}><Ionicons accessibilityElementsHidden importantForAccessibility="no-hide-descendants" name="heart" size={18} color={colors.primaryButton} /><Text accessibilityRole="header" style={styles.headingText}>Favorites</Text></View>
      <Pressable testID="home-favourites-view-all" accessibilityRole="button" accessibilityLabel="View all favourites" onPress={onViewAll} style={styles.viewAll}><View style={styles.viewAllPill}><Text style={styles.viewAllText}>View all</Text><Ionicons name="chevron-forward" size={13} color={colors.secondaryPressed} /></View></Pressable>
    </View>
    {featured?.featuredCelebrity === true && featured.id !== sessionUserId ? <Pressable accessibilityRole="button" onPress={()=>onOpenProfile(featured)} style={styles.notice}><ProfileAvatar imageUri={featured.avatarUrl} fallbackImageUri={featured.defaultAvatar?.assetKey} displayName={featured.nickname} gender={featured.gender} size={40}/><View style={{flex:1}}><Text translateContent={false} style={styles.name}>{featured.nickname}</Text><Text style={styles.status}>Featured Celebrity</Text></View><Ionicons name="star" size={18} color={colors.secondaryPressed}/></Pressable>:null}
    {view.kind === "ready" ? <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.rail}>
      {view.items.map(member => {
        const profile = withCanonicalPeerPresence(member, snapshot, now);
        const presence = profile.presence === "AVAILABLE" && !profile.online ? "OFFLINE" : profile.presence;
        const ready = favouriteReadyToTalk(profile, sessionCallEnabled(profile, caller, "AUDIO", callAvailable) || sessionCallEnabled(profile, caller, "VIDEO", callAvailable), false, active, peerPresenceAt(snapshot, profile.id, now), now);
        return <Pressable key={profile.id} accessibilityRole="button" accessibilityLabel={`Open ${profile.nickname}, ${presenceLabel(presence)}${ready ? ", ready to talk" : ""}`} onPress={() => {
        if (homeFavouritesView(snapshot, sessionUserId, Date.now()).kind === "ready") onOpenProfile(profile);
      }} testID="home-favourite-profile" style={({ pressed }) => [styles.person, ready && styles.personReady, pressed && styles.personPressed]}>
        <ProfileAvatar imageUri={profile.avatarUrl} fallbackImageUri={profile.defaultAvatar?.assetKey} displayName={profile.nickname} gender={profile.gender} variant="portrait" width={98} height={86} borderRadius={12} size={56} style={styles.portrait} online={presence === "AVAILABLE"} />
        <View style={styles.personNameSlot}><Text translateContent={false} numberOfLines={1} style={styles.personName}>{profile.nickname}</Text></View>
        <View style={styles.presence}><CardPresenceLabel presence={presence} /></View>
        {ready ? <FavouriteReadyBadge reducedMotion={reducedMotion} compact /> : null}
      </Pressable>; })}
    </ScrollView> : <View style={styles.notice}>
      {view.kind === "loading" ? <><ActivityIndicator size="small" color={colors.primaryButton}/><Text accessibilityLiveRegion="polite" style={styles.noticeText}>Loading favorites.</Text></> : null}
      {view.kind === "empty" ? <><Ionicons name="heart-outline" size={21} color={colors.primaryButton}/><Text style={styles.noticeText}>People you favorite will appear here.</Text></> : null}
      {view.kind === "error" ? <><Ionicons name="alert-circle-outline" size={21} color={colors.textMuted}/><Text accessibilityLiveRegion="polite" style={styles.noticeText}>Favorites are unavailable.</Text><Pressable accessibilityRole="button" onPress={onRetry} style={styles.link}><Text style={styles.linkText}>Retry</Text></Pressable></> : null}
    </View>}
  </View>;
}
const styles = StyleSheet.create({
  section: { width: "100%", gap: 7 },
  heading: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 },
  headingTitle: { flexDirection: "row", alignItems: "center", gap: 7, flexShrink: 1, minWidth: 0 },
  headingText: { fontSize: 18, fontWeight: "800", color: colors.textPrimary, flexShrink: 1 },
  viewAll: { minHeight: sizes.touchTarget, minWidth: sizes.touchTarget, alignItems: "center", justifyContent: "center" },
  viewAllPill: { backgroundColor: colors.blueSurface, borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 7, flexDirection: "row", alignItems: "center", gap: 3 },
  viewAllText: { color: colors.secondaryPressed, fontSize: 12, fontWeight: "800", flexShrink: 1 },
  link: { minHeight: sizes.touchTarget, minWidth: sizes.touchTarget, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 3, paddingHorizontal: 6 },
  linkText: { color: colors.primaryButton, fontSize: 12, fontWeight: "800" },
  rail: { gap: 10, paddingVertical: 3, paddingRight: 4, alignItems: "stretch" },
  person: { width: 116, minHeight: 142, padding: 8, borderWidth: 1, borderRadius: 17, borderColor: colors.border, backgroundColor: colors.white, alignItems: "center", gap: 3 },
  personReady: { borderColor: colors.pinkBorder, backgroundColor: colors.pinkSurfaceSoft },
  personPressed: { opacity: 0.86 },
  portrait: { backgroundColor: colors.lavenderSurface },
  personName: { fontSize: 13, fontWeight: "800", color: colors.textPrimary, textAlign: "center" },
  name: { fontSize: 12, fontWeight: "700", color: colors.textPrimary, textAlign: "center" },
  personNameSlot: { minHeight: 20, width: "100%", justifyContent: "center" },
  presence: { minHeight: 20, maxWidth: "100%", alignItems: "center", justifyContent: "center" },
  status: { fontSize: 10, color: colors.textSecondary, flexShrink: 1, textAlign: "center" },
  notice: { minHeight: 52, flexDirection: "row", alignItems: "center", gap: 8, borderRadius: radius.small, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.white, paddingHorizontal: 10, paddingVertical: 6 },
  noticeText: { flex: 1, minWidth: 0, fontSize: 12, color: colors.textSecondary },
});
