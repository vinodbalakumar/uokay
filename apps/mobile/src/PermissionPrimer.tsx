import { Ionicons } from "@expo/vector-icons";
import * as Location from "expo-location";
import * as ImagePicker from "expo-image-picker";
import { getRecordingPermissionsAsync, requestRecordingPermissionsAsync } from "expo-audio";
import React, { useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { LocalizedText as Text } from "./localization";
import { permissionPrimerOutcome } from "./permission-primer-state";
import { colors, spacing, typography } from "./theme";

type PermissionChoice = "location" | "microphone" | "camera";
type ChoiceStatus = "not-asked" | "granted" | "denied" | "settings-required" | "unavailable";
const title: Record<PermissionChoice, string> = { location: "Location", microphone: "Microphone", camera: "Camera" };
const description: Record<PermissionChoice, string> = {
  location: "Use approximate location while UOkay is open. You choose separately whether to share a city on your profile.",
  microphone: "Allow microphone access when you choose to make or answer an audio or video call.",
  camera: "Allow camera access when you choose to make or answer a video call.",
};

export function PermissionPrimer({ onDone }: { onDone: () => void }) {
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
  return <ScrollView testID="permission-primer-screen" contentContainerStyle={styles.page}>
    <View style={styles.brand}><Ionicons name="sparkles" size={28} color={colors.primaryButton} /><Text style={styles.eyebrow}>YOUR CHOICE, YOUR PRIVACY</Text></View>
    <Text accessibilityRole="header" style={styles.heading}>Set up permissions</Text>
    <Text style={styles.intro}>Choose what UOkay may ask to use. The operating system will show its own permission prompt only after you tap an option. You can skip now and change these choices later in Settings.</Text>
    <View style={styles.card}>
      {(["location", "microphone", "camera"] as const).map((choice) => <View key={choice} style={styles.choice}>
        <View style={styles.choiceCopy}><Text style={styles.choiceTitle}>{title[choice]}</Text><Text style={styles.description}>{description[choice]}</Text><Text accessibilityLabel={`${title[choice]} permission status: ${statusCopy[statuses[choice]]}`} style={styles.status}>{statusCopy[statuses[choice]]}</Text></View>
        <Pressable testID={`permission-primer-${choice}`} accessibilityRole="button" accessibilityState={{ disabled: busy !== null || statuses[choice] === "granted" || statuses[choice] === "settings-required" }} disabled={busy !== null || statuses[choice] === "granted" || statuses[choice] === "settings-required"} onPress={() => void ask(choice)} style={styles.allow}>
          {busy === choice ? <ActivityIndicator color={colors.primaryButton} /> : <Text style={styles.allowText}>{statuses[choice] === "granted" ? "Allowed" : statuses[choice] === "settings-required" ? "Settings" : "Choose"}</Text>}
        </Pressable>
      </View>)}
    </View>
    <Text style={styles.privacy}>Location is foreground only and used approximately. UOkay does not collect background or precise location here. Camera and microphone are used only when you choose a call; declining does not block sign-in.</Text>
    {message ? <Text accessibilityRole="alert" style={styles.message}>{message}</Text> : null}
    <Pressable testID="permission-primer-continue" accessibilityRole="button" onPress={onDone} style={styles.continue}><Text style={styles.continueText}>Continue</Text></Pressable>
    <Pressable testID="permission-primer-skip" accessibilityRole="button" onPress={onDone} style={styles.skip}><Text style={styles.skipText}>Not now</Text></Pressable>
  </ScrollView>;
}

const styles = StyleSheet.create({
  page: { width: "100%", maxWidth: 620, alignSelf: "center", flexGrow: 1, justifyContent: "center", padding: spacing.large, gap: spacing.medium, backgroundColor: colors.background },
  brand: { alignItems: "center", gap: spacing.small },
  eyebrow: { color: colors.primaryButton, ...typography.sectionLabel, letterSpacing: 1.1 },
  heading: { color: colors.textPrimary, textAlign: "center", ...typography.heroTitle },
  intro: { color: colors.textMuted, textAlign: "center", ...typography.supportingText },
  card: { borderWidth: 1, borderColor: colors.border, borderRadius: 18, padding: spacing.medium, backgroundColor: colors.white },
  choice: { minHeight: 92, flexDirection: "row", alignItems: "center", gap: spacing.medium, paddingVertical: spacing.small, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.divider },
  choiceCopy: { flex: 1, gap: 4 },
  choiceTitle: { color: colors.textPrimary, ...typography.fieldLabel },
  description: { color: colors.textMuted, ...typography.supportingText },
  status: { color: colors.primaryButton, ...typography.caption },
  allow: { minWidth: 76, minHeight: 42, alignItems: "center", justifyContent: "center", paddingHorizontal: spacing.medium, borderRadius: 14, backgroundColor: colors.pinkSurface },
  allowText: { color: colors.primaryButton, ...typography.fieldLabel },
  privacy: { color: colors.textMuted, ...typography.caption },
  message: { color: colors.error, ...typography.supportingText },
  continue: { minHeight: 50, alignItems: "center", justifyContent: "center", borderRadius: 15, backgroundColor: colors.primaryButton },
  continueText: { color: colors.white, ...typography.button },
  skip: { minHeight: 42, alignItems: "center", justifyContent: "center" },
  skipText: { color: colors.textMuted, ...typography.fieldLabel },
});
