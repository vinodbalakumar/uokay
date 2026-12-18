import { Ionicons } from "@expo/vector-icons";
import React, { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Alert, FlatList, StyleSheet, useWindowDimensions, View } from "react-native";
import type { AuthSession, AuthenticatedUserProfile } from "@uokay/contracts";
import { LocalizedPressable as Pressable, LocalizedText as Text } from "./localization";
import { ProfileAvatar } from "./ProfileAvatar";
import { getAvatarCatalogue, updateProfile, type AvatarCatalogueEntry } from "./services/api";
import { colors, spacing, typography } from "./theme";

type AvatarCollection = AvatarCatalogueEntry["genderCategory"];
const COLLECTIONS: { id: AvatarCollection; label: string }[] = [
  { id: "FEMALE", label: "Female" }, { id: "MALE", label: "Male" }, { id: "NEUTRAL", label: "Neutral" },
];

export function AvatarSelectionScreen({ session, profile, onSaved, onClose, onUploadPhoto }: { session: AuthSession; profile: AuthenticatedUserProfile; onSaved: (profile: AuthenticatedUserProfile) => void; onClose: () => void; onUploadPhoto: () => void }) {
  const { width } = useWindowDimensions();
  const [catalogue, setCatalogue] = useState<AvatarCatalogueEntry[]>([]);
  const [selectedId, setSelectedId] = useState(profile.defaultAvatarId ?? profile.defaultAvatar?.id ?? "");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [retryKey, setRetryKey] = useState(0);
  const [collection, setCollection] = useState<AvatarCollection>(profile.defaultAvatar?.genderCategory ?? (profile.gender === "MALE" ? "MALE" : profile.gender === "FEMALE" ? "FEMALE" : "NEUTRAL"));
  const columns = width >= 900 ? 7 : width >= 600 ? 6 : width >= 430 ? 4 : 3;
  const eligible = useMemo(() => catalogue.filter((avatar) => avatar.genderCategory === collection), [catalogue, collection]);
  const selectedAvatar = catalogue.find((avatar) => avatar.id === selectedId);

  useEffect(() => {
    let active = true;
    setLoading(true); setError("");
    void getAvatarCatalogue(session).then((items) => {
      if (!active) return;
      setCatalogue(items);
      const resolvedCollection = items.some((avatar) => avatar.genderCategory === collection)
        ? collection
        : items.find((avatar) => avatar.genderCategory === (profile.defaultAvatar?.genderCategory ?? (profile.gender === "MALE" ? "MALE" : profile.gender === "FEMALE" ? "FEMALE" : "NEUTRAL")))?.genderCategory
          ?? items[0]?.genderCategory;
      if (resolvedCollection) {
        setCollection(resolvedCollection);
        setSelectedId((current) => items.some((avatar) => avatar.id === current && avatar.genderCategory === resolvedCollection)
          ? current
          : items.find((avatar) => avatar.genderCategory === resolvedCollection)?.id ?? "");
      } else {
        setSelectedId("");
      }
    })
      .catch(() => { if (active) setError("The avatar catalogue could not be loaded. Check your connection and retry."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [session, retryKey]);

  async function save() {
    if (saving || !eligible.some((avatar) => avatar.id === selectedId)) return;
    if (profile.avatarUrl) {
      Alert.alert("Use this avatar instead?", "Your uploaded photo will be removed from your profile so the selected avatar can be shown.", [
        { text: "Keep photo", style: "cancel" },
        { text: "Use avatar", style: "destructive", onPress: () => void persistSelection() },
      ]);
      return;
    }
    await persistSelection();
  }

  async function persistSelection() {
    if (saving || !eligible.some((avatar) => avatar.id === selectedId)) return;
    setSaving(true); setError("");
    try {
      const updated = await updateProfile(session, { defaultAvatarId: selectedId, avatarUrl: null });
      onSaved(updated);
    } catch {
      setError("Your avatar wasn’t saved. Your selection is still here. Please try again.");
    } finally { setSaving(false); }
  }

  function randomize() {
    if (eligible.length < 2) return;
    const choices = eligible.filter((avatar) => avatar.id !== selectedId);
    setSelectedId(choices[Math.floor(Math.random() * choices.length)]?.id ?? selectedId);
  }

  return <View style={styles.root}>
    <View style={styles.header}><Pressable accessibilityRole="button" accessibilityLabel="Back to profile photo" onPress={onClose} style={styles.back}><Ionicons name="chevron-back" size={23} color={colors.textPrimary} /></Pressable><View style={{ flex: 1 }}><Text style={styles.eyebrow}>PROFILE PHOTO</Text><Text style={styles.title}>Choose Your Avatar</Text></View><View style={styles.spacer} /></View>
    {!loading && catalogue.length > 0 ? <>
      <View style={styles.previewRow}><ProfileAvatar fallbackImageUri={selectedAvatar?.assetKey ?? profile.defaultAvatar?.assetKey} displayName={profile.nickname} gender={profile.gender} size={72} /><View style={styles.previewCopy}><Text style={styles.previewTitle}>Selected avatar</Text><Text numberOfLines={1} style={styles.previewName}>{selectedAvatar?.displayName ?? profile.nickname}</Text><Text numberOfLines={2} style={styles.body}>{profile.avatarUrl ? "Your uploaded photo remains active until you confirm replacing it." : "Pick an illustration that feels like you."}</Text></View></View>
      <View style={styles.collections} accessibilityRole="tablist">{COLLECTIONS.map((item) => { const count = catalogue.filter((avatar) => avatar.genderCategory === item.id).length; return <Pressable key={item.id} accessibilityRole="tab" accessibilityState={{ selected: collection === item.id, disabled: count === 0 }} disabled={count === 0} onPress={() => { setCollection(item.id); const first = catalogue.find((avatar) => avatar.genderCategory === item.id); if (first) setSelectedId((current) => catalogue.some((avatar) => avatar.id === current && avatar.genderCategory === item.id) ? current : first.id); }} style={[styles.collectionTab, collection === item.id && styles.collectionTabSelected, count === 0 && styles.collectionTabDisabled]}><Text style={[styles.collectionText, collection === item.id && styles.collectionTextSelected]}>{item.label}{count > 0 ? ` (${count})` : ""}</Text></Pressable>; })}</View>
    </> : null}
    {loading ? <View style={styles.center}><ActivityIndicator color={colors.primaryButton} /><Text style={styles.body}>Loading approved avatars…</Text></View> : error && catalogue.length === 0 ? <View style={styles.center}><Ionicons name="cloud-offline-outline" size={30} color={colors.textMuted} /><Text accessibilityRole="alert" style={styles.body}>{error}</Text><Pressable accessibilityRole="button" onPress={() => setRetryKey((key) => key + 1)}><Text style={styles.retry}>Retry</Text></Pressable></View> : eligible.length === 0 ? <View style={styles.emptyCollection}><View style={styles.collectionEmpty}><Ionicons name="sparkles-outline" size={20} color={colors.textMuted} /><Text style={styles.body}>Premium {collection.toLowerCase()} artwork is not available yet. You can upload a photo or choose an available collection.</Text></View><Pressable accessibilityRole="button" onPress={onUploadPhoto} style={styles.emptyUpload}><Ionicons name="image-outline" size={18} color={colors.primaryButton} /><Text style={styles.randomText}>Upload photo</Text></Pressable></View> : <>
      <FlatList
        key={columns}
        data={eligible}
        numColumns={columns}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.grid}
        columnWrapperStyle={styles.row}
        renderItem={({ item }) => {
          const selected = selectedId === item.id;
          return <Pressable accessibilityRole="radio" accessibilityLabel={`${item.displayName}${selected ? ", selected" : ""}`} accessibilityState={{ selected }} onPress={() => setSelectedId(item.id)} style={[styles.avatarCell, selected && styles.avatarCellSelected]}>
            <ProfileAvatar fallbackImageUri={item.assetKey} displayName={item.displayName} gender={profile.gender} size={Math.min(76, Math.floor((width - 60 - 12 * (columns - 1)) / columns))} />
            <Text numberOfLines={1} style={styles.avatarName}>{item.displayName}</Text>
            {selected ? <View style={styles.check}><Ionicons name="checkmark" size={12} color={colors.white} /></View> : null}
          </Pressable>;
        }}
      />
      {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
      <View style={styles.footer}><Pressable accessibilityRole="button" onPress={onUploadPhoto} style={styles.upload}><Ionicons name="image-outline" size={18} color={colors.primaryButton} /><Text style={styles.randomText}>Upload photo</Text></Pressable><Pressable accessibilityRole="button" disabled={saving || eligible.length < 2} onPress={randomize} style={styles.random}><Ionicons name="shuffle-outline" size={18} color={colors.primaryButton} /><Text style={styles.randomText}>Randomize</Text></Pressable><Pressable accessibilityRole="button" accessibilityState={{ disabled: saving || !selectedId, busy: saving }} disabled={saving || !eligible.some((avatar) => avatar.id === selectedId)} onPress={() => void save()} style={[styles.save, (saving || !eligible.some((avatar) => avatar.id === selectedId)) && styles.disabled]}>{saving ? <ActivityIndicator color={colors.white} /> : <Text style={styles.saveText}>Save avatar</Text>}</Pressable></View>
    </>}
  </View>;
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  header: { minHeight: 62, flexDirection: "row", alignItems: "center", gap: spacing.medium, paddingHorizontal: spacing.large, borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: colors.surface },
  back: { width: 46, height: 46, borderRadius: 23, alignItems: "center", justifyContent: "center", backgroundColor: colors.pinkSurface },
  spacer: { width: 14 },
  eyebrow: { color: colors.primaryButton, ...typography.sectionLabel },
  title: { color: colors.textPrimary, fontSize: 18, fontWeight: "800" },
  grid: { width: "100%", maxWidth: 760, alignSelf: "center", padding: spacing.large, gap: 10 },
  row: { gap: 10 },
  avatarCell: { flex: 1, minWidth: 0, minHeight: 112, alignItems: "center", justifyContent: "center", gap: 6, borderWidth: 1, borderColor: colors.border, borderRadius: 16, backgroundColor: colors.surface, padding: 7 },
  avatarCellSelected: { borderWidth: 2, borderColor: colors.primary, backgroundColor: colors.pinkSurface },
  avatarName: { maxWidth: "100%", color: colors.textSecondary, fontSize: 10, fontWeight: "600" },
  check: { position: "absolute", top: 6, right: 6, width: 20, height: 20, alignItems: "center", justifyContent: "center", borderRadius: 10, backgroundColor: colors.primaryButton },
  center: { flex: 1, alignItems: "center", justifyContent: "center", padding: spacing.xlarge, gap: spacing.medium },
  emptyIcon: { width: 52, height: 52, borderRadius: 26, alignItems: "center", justifyContent: "center", backgroundColor: colors.lavenderSurface },
  emptyTitle: { color: colors.textPrimary, fontSize: 18, fontWeight: "800" },
  body: { color: colors.textSecondary, ...typography.supportingText, textAlign: "center", maxWidth: 390 },
  previewRow: { flexDirection: "row", alignItems: "center", gap: 14, padding: spacing.large, backgroundColor: colors.surface, borderBottomWidth: 1, borderBottomColor: colors.border },
  previewCopy: { flex: 1, gap: 3 },
  previewTitle: { color: colors.textSecondary, fontSize: 11, fontWeight: "700", textTransform: "uppercase" },
  previewName: { color: colors.textPrimary, fontSize: 16, fontWeight: "800" },
  collections: { flexDirection: "row", gap: 8, paddingHorizontal: spacing.large, paddingVertical: 12 },
  collectionTab: { flex: 1, minHeight: 40, borderRadius: 20, alignItems: "center", justifyContent: "center", backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 6 },
  collectionTabSelected: { backgroundColor: colors.pinkSurface, borderColor: colors.primaryButton },
  collectionTabDisabled: { opacity: 0.45 },
  collectionText: { color: colors.textSecondary, fontSize: 12, fontWeight: "700" },
  collectionTextSelected: { color: colors.primaryButton },
  emptyCollection: { flex: 1, alignItems: "center", justifyContent: "center", gap: 14, padding: spacing.large },
  collectionEmpty: { alignItems: "center", justifyContent: "center", gap: 8, padding: spacing.large },
  emptyUpload: { minHeight: 48, flexDirection: "row", alignItems: "center", gap: 8, borderWidth: 1, borderColor: colors.border, borderRadius: 14, paddingHorizontal: 18 },
  retry: { color: colors.primaryButton, fontWeight: "700" },
  error: { color: colors.error, ...typography.supportingText, paddingHorizontal: spacing.large },
  footer: { flexDirection: "row", gap: spacing.small, padding: spacing.large, borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: colors.surface },
  random: { minHeight: 52, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 7, borderRadius: 14, paddingHorizontal: 14, borderWidth: 1, borderColor: colors.border },
  upload: { minHeight: 52, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, borderRadius: 14, paddingHorizontal: 10, borderWidth: 1, borderColor: colors.border },
  randomText: { color: colors.primaryButton, fontWeight: "700" },
  save: { flex: 1, minHeight: 52, alignItems: "center", justifyContent: "center", borderRadius: 14, backgroundColor: colors.primaryButton },
  saveText: { color: colors.white, fontSize: 16, fontWeight: "700" },
  disabled: { backgroundColor: colors.primaryDisabled },
});
