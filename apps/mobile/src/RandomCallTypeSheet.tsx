import React from "react";
import { Modal, ScrollView, StyleSheet, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import type { CallMode, RandomConnectPricing } from "@uokay/contracts";
import { LocalizedPressable as Pressable, LocalizedText as Text } from "./localization";
import type { RandomCallModeChoice } from "./random-call-modes";
import { colors, sizes, spacing } from "./theme";

type Props = {
  visible: boolean;
  choices: RandomCallModeChoice[];
  pricing: RandomConnectPricing | null;
  pricingError: boolean;
  directAudioWaitingAvailable: boolean;
  onClose: () => void;
  onMatch: (mode: CallMode) => void;
  onJoinAudioWaitingRoom: () => void;
  onOpenCallSettings: () => void;
};

export function RandomCallTypeSheet({ visible, choices, pricing, pricingError, directAudioWaitingAvailable, onClose, onMatch, onJoinAudioWaitingRoom, onOpenCallSettings }: Props) {
  return <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
    {/* Modal has its own native window; measure its safe area, not the underlying page's. */}
    <SafeAreaProvider style={styles.overlay}>
      <Pressable accessibilityRole="button" accessibilityLabel="Close call type selector" onPress={onClose} style={StyleSheet.absoluteFill} />
      <SafeAreaView edges={["top", "right", "bottom", "left"]} style={styles.safeBounds} pointerEvents="box-none">
        <View testID="random-call-sheet" accessibilityViewIsModal onAccessibilityEscape={onClose} style={styles.sheet}>
          {/* Only the content shrinks and scrolls; Cancel remains independent and reachable. */}
          <ScrollView testID="random-call-sheet-content" style={styles.contentScroll} contentContainerStyle={styles.content}>
            <View style={styles.handle} />
            <Text accessibilityRole="header" style={styles.title}>Select call type</Text>
            <Text style={styles.copy}>Choose an enabled call type. Matching uses current availability.</Text>
            <Text accessibilityRole="text" style={styles.hint}>{pricing ? `Rates: Audio ${pricing.ratesPerMinute.AUDIO} and Video ${pricing.ratesPerMinute.VIDEO} UCoins/min.` : pricingError ? "Random Connect rates are unavailable." : "Loading Random Connect rates…"} Billing is disabled; no UCoins are charged.</Text>
            {choices.map(({ mode, enabled }) => <Pressable key={mode} testID={`random-call-${mode.toLowerCase()}`} accessibilityRole="button" accessibilityState={{ disabled: !enabled }} accessibilityLabel={`${mode === "AUDIO" ? "Audio" : "Video"} call${enabled ? "" : ", disabled in call settings"}`} disabled={!enabled} onPress={() => { if (enabled) onMatch(mode); }} style={[styles.callAction, mode === "AUDIO" ? styles.audio : styles.video, !enabled && styles.disabled]}>
              <Ionicons name={mode === "AUDIO" ? "call-outline" : "videocam-outline"} size={20} color={enabled ? colors.white : colors.textMuted} />
              <View style={styles.actionCopy}>
                <Text style={enabled ? styles.actionText : styles.actionDisabledText}>Join {mode === "AUDIO" ? "Audio" : "Video"} Call</Text>
                {!enabled ? <Text style={styles.hint}>Turn on in Call Settings</Text> : null}
              </View>
            </Pressable>)}
            {directAudioWaitingAvailable&&choices.some(choice=>choice.mode==="AUDIO"&&choice.enabled)?<Pressable testID="random-call-join-audio-waiting" accessibilityRole="button" onPress={onJoinAudioWaitingRoom} style={[styles.callAction,styles.audioWaiting]}><Ionicons name="headset-outline" size={20} color={colors.primaryButton}/><View style={styles.actionCopy}><Text style={styles.waitingActionText}>Join Audio Waiting Room</Text><Text style={styles.hint}>Connect only with someone who opted in to direct audio</Text></View></Pressable>:null}
            {!choices.some(choice => choice.enabled) ? <View style={styles.unavailable}>
              <Text style={styles.copy}>Calls are off in your preferences.</Text>
              <Pressable accessibilityRole="button" onPress={onOpenCallSettings} style={styles.secondaryAction}><Text style={styles.secondaryText}>Open Call Settings</Text></Pressable>
            </View> : null}
          </ScrollView>
          <View style={styles.footer}>
            <Pressable testID="random-call-cancel" accessibilityRole="button" onPress={onClose} style={styles.secondaryAction}><Text style={styles.secondaryText}>Cancel</Text></Pressable>
          </View>
        </View>
      </SafeAreaView>
    </SafeAreaProvider>
  </Modal>;
}

const styles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: colors.scrim },
  safeBounds: { flex: 1, justifyContent: "flex-end" },
  sheet: { width: "100%", maxWidth: 620, maxHeight: "100%", flexShrink: 1, alignSelf: "center", borderTopLeftRadius: 25, borderTopRightRadius: 25, backgroundColor: colors.white },
  contentScroll: { flexGrow: 0, flexShrink: 1 },
  content: { alignItems: "center", gap: spacing.medium, paddingHorizontal: 22, paddingTop: spacing.medium, paddingBottom: spacing.small },
  handle: { width: 40, height: 4, borderRadius: 3, backgroundColor: colors.border, marginBottom: spacing.xsmall },
  title: { color: colors.textPrimary, fontSize: 20, fontWeight: "800", textAlign: "center" },
  copy: { color: colors.textSecondary, fontSize: 13, textAlign: "center" },
  callAction: { width: "100%", minHeight: sizes.touchTarget, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 10, paddingHorizontal: spacing.medium, paddingVertical: spacing.small, borderRadius: 16 },
  audio: { backgroundColor: colors.primaryButton },
  audioWaiting: { backgroundColor: colors.pinkSurface, borderWidth: 1, borderColor: colors.pinkBorder },
  video: { backgroundColor: colors.secondary },
  disabled: { opacity: 0.56 },
  actionCopy: { flexShrink: 1, alignItems: "flex-start", gap: 2 },
  actionText: { color: colors.white, fontSize: 14, fontWeight: "800" },
  waitingActionText: { color: colors.primaryButton, fontSize: 14, fontWeight: "800" },
  actionDisabledText: { color: colors.textPrimary, fontSize: 14, fontWeight: "800" },
  hint: { color: colors.textPrimary, fontSize: 11, fontWeight: "600" },
  unavailable: { width: "100%", alignItems: "center", gap: spacing.xsmall, paddingVertical: spacing.xsmall },
  footer: { flexShrink: 0, paddingHorizontal: 22, paddingTop: spacing.xsmall, paddingBottom: spacing.small, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.divider },
  secondaryAction: { width: "100%", minHeight: sizes.touchTarget, paddingHorizontal: spacing.large, paddingVertical: spacing.small, alignItems: "center", justifyContent: "center" },
  secondaryText: { color: colors.textSecondary, fontSize: 14, fontWeight: "700", textAlign: "center" },
});
