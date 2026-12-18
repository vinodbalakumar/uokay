import { Ionicons } from "@expo/vector-icons";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import * as ImagePicker from "expo-image-picker";
import type { UserGender } from "@uokay/contracts";
import React, { useEffect, useState } from "react";
import { ActivityIndicator, Alert, ScrollView, StyleSheet, View } from "react-native";
import { LocalizedPressable as Pressable, LocalizedText as Text } from "./localization";
import { ProfileAvatar } from "./ProfileAvatar";
import { colors, radius, spacing, typography } from "./theme";

const MAX_PROFILE_IMAGE_LENGTH = 80_000;

export type ProfilePhotoManagerProps = {
  imageUri?: string | null;
  fallbackImageUri?: string | null;
  displayName?: string | null;
  gender?: UserGender | null;
  saving?: boolean;
  error?: string | null;
  onSavePhoto: (imageDataUrl: string | null) => Promise<void>;
  onChooseAvatar?: () => void;
  onClose: () => void;
};

/** Photo/avatar management UI. The illustrated catalogue is intentionally not faked when no assets are available. */
export function ProfilePhotoManager({ imageUri, fallbackImageUri, displayName, gender, saving = false, error, onSavePhoto, onChooseAvatar, onClose }: ProfilePhotoManagerProps) {
  const [draftUri, setDraftUri] = useState(imageUri ?? null);
  const [preparing, setPreparing] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const busy = saving || preparing;

  useEffect(() => setDraftUri(imageUri ?? null), [imageUri]);

  async function chooseImage(source: "camera" | "gallery") {
    if (busy) return;
    setLocalError(null);
    try {
      const result = source === "camera"
        ? await ImagePicker.launchCameraAsync({ mediaTypes: ["images"], allowsEditing: true, aspect: [1, 1], quality: 0.8, exif: false })
        : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], allowsEditing: true, aspect: [1, 1], quality: 0.8, exif: false });
      if (result.canceled || !result.assets[0]) return;

      setPreparing(true);
      const resized = await ImageManipulator.manipulate(result.assets[0].uri).resize({ width: 256, height: 256 }).renderAsync();
      const compressed = await resized.saveAsync({ compress: 0.55, format: SaveFormat.JPEG, base64: true });
      if (!compressed.base64) throw new Error("The selected photo could not be prepared.");
      const dataUrl = `data:image/jpeg;base64,${compressed.base64}`;
      if (dataUrl.length > MAX_PROFILE_IMAGE_LENGTH) throw new Error("That photo is still too large. Choose a smaller image.");
      setDraftUri(dataUrl);
    } catch (cause) {
      const isSizeError = cause instanceof Error && cause.message === "That photo is still too large. Choose a smaller image.";
      setLocalError(isSizeError ? cause.message : "Could not prepare that photo. Check photo access and try another image.");
    } finally {
      setPreparing(false);
    }
  }

  async function save(value: string | null) {
    if (busy) return;
    setLocalError(null);
    try {
      await onSavePhoto(value);
      onClose();
    } catch {
      setLocalError("Your profile photo could not be updated. Try again.");
    }
  }

  function removePhoto() {
    if (!draftUri || busy) return;
    Alert.alert("Remove profile photo?", "Your saved avatar will return if one is assigned. Otherwise, your profile fallback will be shown.", [
      { text: "Cancel", style: "cancel" },
      { text: "Remove photo", style: "destructive", onPress: () => { void save(null); } },
    ]);
  }

  return (
    <View style={styles.screen}>
      <View style={styles.header}>
        <Pressable accessibilityRole="button" accessibilityLabel="Back to profile" disabled={busy} onPress={onClose} style={styles.back}>
          <Ionicons name="chevron-back" size={22} color={colors.textPrimary} />
        </Pressable>
        <Text style={styles.headerTitle}>Profile photo</Text>
        <View style={styles.headerSpacer} />
      </View>

      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <View style={styles.previewCard}>
          <ProfileAvatar imageUri={draftUri} fallbackImageUri={fallbackImageUri} displayName={displayName} gender={gender} size={132} />
          <Text style={styles.previewName}>{displayName?.trim() || "Your profile"}</Text>
          <Text style={styles.previewCaption}>This image appears beside your profile across UOkay.</Text>
        </View>

        <View style={styles.actions}>
          <Action label="Take a photo" detail="Use your camera" icon="camera-outline" disabled={busy} onPress={() => void chooseImage("camera")} />
          <Action label="Choose from gallery" detail="Select a photo from your device" icon="images-outline" disabled={busy} onPress={() => void chooseImage("gallery")} />
          {onChooseAvatar ? <Action label="Choose an illustrated avatar" detail="Select from the approved UOkay avatar catalogue" icon="sparkles-outline" disabled={busy} onPress={onChooseAvatar} /> : null}
          {draftUri ? <Action label="Remove current photo" detail="Your assigned avatar or profile fallback will return" icon="trash-outline" disabled={busy} destructive onPress={removePhoto} /> : null}
        </View>

        <View style={styles.catalogueNote}>
          <View style={styles.catalogueIcon}><Ionicons name="sparkles-outline" size={20} color={colors.accent} /></View>
          <View style={styles.catalogueCopy}>
            <Text style={styles.catalogueTitle}>Illustrated avatars</Text>
            <Text style={styles.catalogueBody}>Choose an illustrated profile avatar when you prefer one. Uploaded photos take priority in your profile.</Text>
          </View>
        </View>

        {busy ? <View accessibilityRole="progressbar" style={styles.progress}><ActivityIndicator color={colors.primaryButton} /><Text style={styles.progressText}>Preparing your photo…</Text></View> : null}
        {localError || error ? <Text accessibilityRole="alert" style={styles.error}>{localError ?? error}</Text> : null}
      </ScrollView>

      <View style={styles.footer}>
        <Pressable accessibilityRole="button" disabled={busy || draftUri === (imageUri ?? null)} onPress={() => void save(draftUri)} style={({ pressed }) => [styles.saveButton, (busy || draftUri === (imageUri ?? null)) && styles.saveDisabled, pressed && !busy && styles.savePressed]}>
          {saving ? <ActivityIndicator color={colors.white} /> : <Text style={styles.saveText}>Save photo</Text>}
        </Pressable>
      </View>
    </View>
  );
}

function Action({ label, detail, icon, disabled, destructive = false, onPress }: { label: string; detail: string; icon: keyof typeof Ionicons.glyphMap; disabled: boolean; destructive?: boolean; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${label}. ${detail}`} accessibilityState={{ disabled }} disabled={disabled} onPress={onPress} style={[styles.action, disabled && styles.actionDisabled]}>
      <View style={[styles.actionIcon, destructive && styles.actionIconDestructive]}><Ionicons name={icon} size={21} color={destructive ? colors.error : colors.primaryButton} /></View>
      <View style={styles.actionText}><Text style={[styles.actionTitle, destructive && styles.destructiveText]}>{label}</Text><Text style={styles.actionDetail}>{detail}</Text></View>
      <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  header: { minHeight: 56, flexDirection: "row", alignItems: "center", gap: spacing.small, paddingHorizontal: spacing.large, borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: colors.surface },
  back: { width: 44, height: 44, alignItems: "center", justifyContent: "center", borderRadius: 22, backgroundColor: colors.pinkSurface },
  headerTitle: { flex: 1, color: colors.textPrimary, fontSize: 18, fontWeight: "700" },
  headerSpacer: { width: 44 },
  content: { width: "100%", maxWidth: 560, alignSelf: "center", gap: spacing.large, padding: spacing.large, paddingBottom: spacing.xlarge },
  previewCard: { alignItems: "center", gap: spacing.small, paddingVertical: spacing.large, paddingHorizontal: spacing.large, borderRadius: radius.card, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  previewName: { color: colors.textPrimary, fontSize: 18, fontWeight: "700" },
  previewCaption: { maxWidth: 310, color: colors.textSecondary, ...typography.supportingText, textAlign: "center" },
  actions: { gap: spacing.small },
  action: { minHeight: 68, flexDirection: "row", alignItems: "center", gap: spacing.medium, padding: spacing.medium, borderRadius: 16, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  actionDisabled: { opacity: 0.62 },
  actionIcon: { width: 42, height: 42, alignItems: "center", justifyContent: "center", borderRadius: 14, backgroundColor: colors.pinkSurface },
  actionIconDestructive: { backgroundColor: colors.errorSurface },
  actionText: { flex: 1, gap: 3 },
  actionTitle: { color: colors.textPrimary, fontSize: 14, fontWeight: "700" },
  destructiveText: { color: colors.error },
  actionDetail: { color: colors.textMuted, fontSize: 12, lineHeight: 17 },
  catalogueNote: { flexDirection: "row", alignItems: "flex-start", gap: spacing.medium, padding: spacing.medium, borderRadius: 16, backgroundColor: colors.lavenderSurface },
  catalogueIcon: { width: 38, height: 38, alignItems: "center", justifyContent: "center", borderRadius: 13, backgroundColor: colors.white },
  catalogueCopy: { flex: 1, gap: 4 },
  catalogueTitle: { color: colors.textPrimary, fontSize: 14, fontWeight: "700" },
  catalogueBody: { color: colors.textSecondary, fontSize: 12, lineHeight: 18 },
  progress: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: spacing.small, paddingVertical: spacing.small },
  progressText: { color: colors.textSecondary, fontSize: 13 },
  error: { color: colors.error, ...typography.supportingText },
  footer: { paddingHorizontal: spacing.large, paddingTop: spacing.small, paddingBottom: spacing.large, borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: colors.surface },
  saveButton: { minHeight: 54, alignItems: "center", justifyContent: "center", borderRadius: 15, backgroundColor: colors.primaryButton },
  saveDisabled: { backgroundColor: colors.primaryDisabled },
  savePressed: { backgroundColor: colors.primaryPressed },
  saveText: { color: colors.white, ...typography.button },
});
