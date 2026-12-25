import { Ionicons } from "@expo/vector-icons";
import * as Location from "expo-location";
import * as ImagePicker from "expo-image-picker";
import { getRecordingPermissionsAsync, requestRecordingPermissionsAsync } from "expo-audio";
import React, { useState } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, View, useWindowDimensions } from "react-native";
import { LocalizedPressable as Pressable, LocalizedText as Text } from "./localization";
import { permissionPrimerOutcome, shouldStackPermissionChoices } from "./permission-primer-state";
import { colors, sizes, spacing, typography } from "./theme";

type PermissionChoice = "location" | "microphone" | "camera";
type ChoiceStatus = "not-asked" | "granted" | "denied" | "settings-required" | "unavailable";
const title: Record<PermissionChoice, string> = { location: "Location", microphone: "Microphone", camera: "Camera" };
const description: Record<PermissionChoice, string> = {
  location: "Approximate location while the app is open.",
  microphone: "Voice on audio and video calls.",
  camera: "Show yourself on video calls.",
};

export function PermissionPrimer({ onDone }: { onDone: () => void }) {
  const { width, fontScale } = useWindowDimensions();
  const stackChoiceActions = shouldStackPermissionChoices(width, fontScale);
  const [statuses, setStatuses] = useState<Record<PermissionChoice, ChoiceStatus>>({ location: "not-asked", microphone: "not-asked", camera: "not-asked" });
  const [busy, setBusy] = useState<PermissionChoice | null>(null);
  const [message, setMessage] = useState("");

  async function ask(choice: PermissionChoice) {
    if (busy) return;
    setBusy(choice); setMessage("");
    try {
      let permission: { granted: boolean; canAskAgain?: boolean };
      if (choice === "location") {
        const current = await Location.getForegroundPermissionsAsync();
        permission = current.granted || current.canAskAgain === false ? current : await Location.requestForegroundPermissionsAsync();
      } else if (choice === "microphone") {
        const current = await getRecordingPermissionsAsync();
        permission = current.granted || current.canAskAgain === false ? current : await requestRecordingPermissionsAsync();
      } else {
        const current = await ImagePicker.getCameraPermissionsAsync();
        permission = current.granted || current.canAskAgain === false ? current : await ImagePicker.requestCameraPermissionsAsync();
      }
      const outcome = permissionPrimerOutcome(permission);
      setStatuses(current => ({ ...current, [choice]: outcome === "settings_required" ? "settings-required" : outcome }));
      if (outcome === "unavailable") setMessage(`${title[choice]} permission is unavailable on this device. You can still continue.`);
    } catch {
      setStatuses(current => ({ ...current, [choice]: "unavailable" }));
      setMessage(`${title[choice]} permission could not be checked. You can continue and decide later in Settings.`);
    } finally { setBusy(null); }
  }

  const statusCopy: Record<ChoiceStatus, string> = { "not-asked": "Optional", granted: "Allowed", denied: "Not enabled", "settings-required": "Change this in device Settings", unavailable: "Unavailable" };
  return <View testID="permission-primer-screen" style={styles.screen}>
    <ScrollView style={styles.scroll} contentContainerStyle={styles.page}>
      <View style={styles.content}>
        <View style={styles.brand}><Ionicons name="sparkles" size={24} color={colors.primaryButton} /><Text style={styles.eyebrow}>YOUR CHOICE, YOUR PRIVACY</Text></View>
        <Text accessibilityRole="header" style={styles.heading}>Set up permissions</Text>
        <Text style={styles.intro}>Optional today. Tap Choose to open the device permission prompt, or continue without it.</Text>
        <View style={styles.card}>
          {(["location", "microphone", "camera"] as const).map((choice) => <View key={choice} style={[styles.choice, stackChoiceActions && styles.choiceStacked]}>
            <View style={styles.choiceCopy}><Text style={styles.choiceTitle}>{title[choice]}</Text><Text style={styles.description}>{description[choice]}</Text><Text accessibilityLabel={`${title[choice]} permission status: ${statusCopy[statuses[choice]]}`} style={styles.status}>{statusCopy[statuses[choice]]}</Text></View>
            <Pressable testID={`permission-primer-${choice}`} accessibilityRole="button" accessibilityHint={`Choose whether to allow ${title[choice]} access. The system asks only after this tap.`} accessibilityState={{ disabled: busy !== null || statuses[choice] === "granted" || statuses[choice] === "settings-required" }} disabled={busy !== null || statuses[choice] === "granted" || statuses[choice] === "settings-required"} onPress={() => void ask(choice)} style={styles.allow}>
              {busy === choice ? <ActivityIndicator color={colors.primaryButton} /> : <Text style={styles.allowText}>{statuses[choice] === "granted" ? "Allowed" : statuses[choice] === "settings-required" ? "Settings" : "Choose"}</Text>}
            </Pressable>
          </View>)}
        </View>
        <Text style={styles.privacy}>City sharing is a separate choice. No background location. Mic and camera are used for calls only. You can decide later in Settings.</Text>
        {message ? <Text accessibilityRole="alert" style={styles.message}>{message}</Text> : null}
      </View>
    </ScrollView>
    <View testID="permission-primer-actions" style={[styles.footer, stackChoiceActions && styles.footerStacked]}>
      <Pressable testID="permission-primer-continue" accessibilityRole="button" onPress={onDone} style={styles.continue}><Text style={styles.continueText}>Continue</Text></Pressable>
      <Pressable testID="permission-primer-skip" accessibilityRole="button" accessibilityLabel="Not now, continue without choosing permissions" onPress={onDone} style={styles.skip}><Text style={styles.skipText}>Not now</Text></Pressable>
    </View>
  </View>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, width: "100%", backgroundColor: colors.background },
  scroll: { flex: 1 },
  page: { width: "100%", flexGrow: 1, alignItems: "center", paddingHorizontal: spacing.large, paddingTop: spacing.medium, paddingBottom: spacing.medium, backgroundColor: colors.background },
  content: { width: "100%", maxWidth: 620, gap: spacing.small },
  brand: { alignItems: "center", gap: spacing.small },
  eyebrow: { color: colors.primaryButton, ...typography.sectionLabel, letterSpacing: 1.1 },
  heading: { color: colors.textPrimary, textAlign: "center", ...typography.heroTitle },
  intro: { color: colors.textMuted, textAlign: "center", ...typography.supportingText },
  card: { borderWidth: 1, borderColor: colors.border, borderRadius: 16, padding: spacing.small, backgroundColor: colors.white },
  choice: { minHeight: 66, flexDirection: "row", alignItems: "center", gap: spacing.small, paddingVertical: spacing.xsmall, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.divider },
  choiceStacked: { flexDirection: "column", alignItems: "stretch", gap: spacing.small },
  choiceCopy: { flex: 1, gap: 4 },
  choiceTitle: { color: colors.textPrimary, ...typography.fieldLabel },
  description: { color: colors.textMuted, ...typography.supportingText },
  status: { color: colors.primaryButton, ...typography.caption },
  allow: { minWidth: 68, minHeight: sizes.touchTarget, alignItems: "center", justifyContent: "center", paddingHorizontal: spacing.small, borderRadius: 12, backgroundColor: colors.pinkSurface },
  allowText: { color: colors.primaryButton, ...typography.fieldLabel },
  privacy: { color: colors.textMuted, ...typography.caption },
  message: { color: colors.error, ...typography.supportingText },
  footer: { width: "100%", maxWidth: 620, alignSelf: "center", flexDirection: "row", gap: spacing.small, paddingHorizontal: spacing.large, paddingTop: spacing.small, paddingBottom: spacing.medium, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border, backgroundColor: colors.background },
  footerStacked: { flexDirection: "column" },
  continue: { flexGrow: 1, minHeight: sizes.touchTarget, alignItems: "center", justifyContent: "center", borderRadius: 15, backgroundColor: colors.primaryButton },
  continueText: { color: colors.white, ...typography.button },
  skip: { flexGrow: 1, minHeight: sizes.touchTarget, alignItems: "center", justifyContent: "center", borderRadius: 12, paddingHorizontal: spacing.medium },
  skipText: { color: colors.textMuted, ...typography.fieldLabel },
});
