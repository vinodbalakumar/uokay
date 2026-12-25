import React, { useEffect, useState } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import type { UserProfile } from "@uokay/contracts";
import type { FavouritesSnapshot } from "./favourites-store";
import { type HomeFavouritesView, homeFavouritesView, HOME_FAVOURITES_MAX_AGE_MS } from "./home-favourites-model";
import { LocalizedPressable as Pressable, LocalizedText as Text } from "./localization";
import { ProfileAvatar } from "./ProfileAvatar";
import { presenceColor, presenceLabel } from "./presence";
import { colors, radius, sizes } from "./theme";

export function HomeFavouritesRail({ sessionUserId, snapshot, featured, onViewAll, onRetry, onOpenProfile }: {
  sessionUserId: string;
  snapshot: FavouritesSnapshot;
  featured?: UserProfile;
  onViewAll: () => void;
  onRetry: () => void;
  onOpenProfile: (profile: UserProfile) => void;
}) {
  const [clock, setClock] = useState(Date.now);
  useEffect(() => {
    if (snapshot.loadedAt === null) return;
    const expireIn = Math.max(0, snapshot.loadedAt + HOME_FAVOURITES_MAX_AGE_MS + 1 - Date.now());
    const timer = setTimeout(() => setClock(Date.now()), expireIn);
    return () => clearTimeout(timer);
  }, [snapshot.loadedAt]);
  const view: HomeFavouritesView = homeFavouritesView(snapshot, sessionUserId, Math.max(clock, Date.now()));
  return <View testID="home-favourites-section" style={styles.section}>
    <View style={styles.heading}>
      <Text accessibilityRole="header" style={styles.headingText}>Favorites</Text>
      <Pressable testID="home-favourites-view-all" accessibilityRole="button" accessibilityLabel="View all favourites" onPress={onViewAll} style={styles.link}><Text style={styles.linkText}>View all</Text><Ionicons name="chevron-forward" size={15} color={colors.primaryButton} /></Pressable>
    </View>
    {featured?.featuredCelebrity === true && featured.id !== sessionUserId ? <Pressable accessibilityRole="button" onPress={()=>onOpenProfile(featured)} style={styles.notice}><ProfileAvatar imageUri={featured.avatarUrl} fallbackImageUri={featured.defaultAvatar?.assetKey} displayName={featured.nickname} gender={featured.gender} size={40}/><View style={{flex:1}}><Text translateContent={false} style={styles.name}>{featured.nickname}</Text><Text style={styles.status}>Featured Celebrity</Text></View><Ionicons name="star" size={18} color={colors.secondaryPressed}/></Pressable>:null}
    {view.kind === "ready" ? <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.rail}>
      {view.items.map(profile => <Pressable key={profile.id} accessibilityRole="button" accessibilityLabel={`Open ${profile.nickname}, ${presenceLabel(profile.presence)}`} onPress={() => {
        if (homeFavouritesView(snapshot, sessionUserId, Date.now()).kind === "ready") onOpenProfile(profile);
      }} style={styles.person}>
        <ProfileAvatar imageUri={profile.avatarUrl} fallbackImageUri={profile.defaultAvatar?.assetKey} displayName={profile.nickname} gender={profile.gender} size={56} online={profile.presence === "AVAILABLE"} />
        <Text translateContent={false} numberOfLines={2} style={styles.name}>{profile.nickname}</Text>
        <View style={styles.presence}><View style={[styles.dot, { backgroundColor: presenceColor(profile.presence) }]} /><Text numberOfLines={2} style={styles.status}>{presenceLabel(profile.presence)}</Text></View>
      </Pressable>)}
    </ScrollView> : <View style={styles.notice}>
      {view.kind === "loading" ? <><ActivityIndicator size="small" color={colors.primaryButton}/><Text accessibilityLiveRegion="polite" style={styles.noticeText}>Loading favorites.</Text></> : null}
      {view.kind === "empty" ? <><Ionicons name="heart-outline" size={21} color={colors.primaryButton}/><Text style={styles.noticeText}>People you favorite will appear here.</Text></> : null}
      {view.kind === "error" ? <><Ionicons name="alert-circle-outline" size={21} color={colors.textMuted}/><Text accessibilityLiveRegion="polite" style={styles.noticeText}>Favorites are unavailable.</Text><Pressable accessibilityRole="button" onPress={onRetry} style={styles.link}><Text style={styles.linkText}>Retry</Text></Pressable></> : null}
    </View>}
  </View>;
}
const styles = StyleSheet.create({
  section: { width: "100%", gap: 6 },
  heading: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 },
  headingText: { fontSize: 18, fontWeight: "800", color: colors.textPrimary, flexShrink: 1 },
  link: { minHeight: sizes.touchTarget, minWidth: sizes.touchTarget, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 3, paddingHorizontal: 6 },
  linkText: { color: colors.primaryButton, fontSize: 12, fontWeight: "800" },
  rail: { gap: 9, paddingVertical: 2, paddingRight: 4, alignItems: "stretch" },
  person: { width: 106, minHeight: 110, padding: 8, borderWidth: 1, borderRadius: radius.small, borderColor: colors.border, backgroundColor: colors.white, alignItems: "center", gap: 4 },
  name: { fontSize: 12, fontWeight: "700", color: colors.textPrimary, textAlign: "center" },
  presence: { flexDirection: "row", alignItems: "center", gap: 3, maxWidth: "100%" },
  dot: { width: 6, height: 6, borderRadius: 3, flexShrink: 0 },
  status: { fontSize: 10, color: colors.textSecondary, flexShrink: 1, textAlign: "center" },
  notice: { minHeight: 52, flexDirection: "row", alignItems: "center", gap: 8, borderRadius: radius.small, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.white, paddingHorizontal: 10, paddingVertical: 6 },
  noticeText: { flex: 1, minWidth: 0, fontSize: 12, color: colors.textSecondary },
});
