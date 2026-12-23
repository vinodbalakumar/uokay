import { Ionicons } from "@expo/vector-icons";
import React from "react";
import { Modal, ScrollView, StyleSheet, View } from "react-native";
import type { SpinStatus } from "@uokay/contracts";
import { LocalizedPressable as Pressable, LocalizedText as Text } from "./localization";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { SpinTopBar } from "./SpinTopBar";
import { colors } from "./theme";

export function SpinRulesScreen({ status, onBack }: { status: SpinStatus | null; onBack: () => void }) {
  const [termsVisible, setTermsVisible] = React.useState(false);
  const insets = useSafeAreaInsets();
  const rewards = [...(status?.rewards ?? [])].sort((a, b) => a.sortOrder - b.sortOrder);

  return <ScrollView contentContainerStyle={styles.page} showsVerticalScrollIndicator={false}>
    <SpinTopBar balance={status?.balance} onBack={onBack} />
    <Text accessibilityRole="header" style={styles.title}>Prizes &amp; Rules</Text>
    <View style={styles.ruleCard}><RuleIcon name="gift-outline" /><Text style={styles.ruleText}>{status?.cooldownHours ? `One free spin every ${status.cooldownHours} hours.` : "Free-spin timing follows your current eligibility."}</Text></View>
    <View style={styles.ruleCard}><RuleIcon name="sparkles-outline" /><Text style={styles.ruleText}>Rewards are selected at random. A spin can award zero UCoins.</Text></View>
    <View style={styles.ruleCard}><RuleIcon name="wallet-outline" /><Text style={styles.ruleText}>Promotional UCoins have no cash value and cannot be redeemed for money.</Text></View>
    <View style={styles.ruleCard}><RuleIcon name="play-circle-outline" /><Text style={styles.ruleText}>Rewarded ad spins: up to 10 verified ad views in a rolling 24-hour window, separate from the free spin. An ad alone does not grant credit until verified.</Text></View>
    <View style={styles.rewardCard}>
      <Text style={styles.sectionTitle}>Rewards &amp; actual chances (equal wheel segments)</Text>
      {rewards.length ? rewards.map((reward) => <View key={reward.id} style={styles.rewardRow}>
        <View style={[styles.dot, { backgroundColor: /^#[0-9a-f]{6}$/i.test(reward.color) ? reward.color : colors.primary }]} />
        <Text style={styles.rewardName}>{reward.displayName}</Text>
        <Text style={styles.rewardChance}>{(reward.weightBasisPoints / 100).toFixed(2)}%</Text>
      </View>) : <Text style={styles.muted}>Reward details are unavailable right now.</Text>}
    </View>
    <Pressable accessibilityRole="button" onPress={() => setTermsVisible(true)} style={styles.termsLink}>
      <Text style={styles.termsText}>Terms &amp; Conditions</Text>
      <Ionicons name="chevron-forward" size={17} color={colors.primaryButton} />
    </Pressable>
    <Text style={styles.disclosure}>LOCAL PROMOTIONAL REWARDS · NO CASH REDEMPTION</Text>

    <Modal visible={termsVisible} transparent animationType="slide" onRequestClose={() => setTermsVisible(false)}>
      <View style={styles.modalRoot}>
        <Pressable accessibilityRole="button" accessibilityLabel="Close terms" onPress={() => setTermsVisible(false)} style={StyleSheet.absoluteFill} />
        <View accessibilityViewIsModal style={[styles.modalCard, { paddingBottom: Math.max(24, insets.bottom + 16) }]}>
          <View style={styles.handle} />
          <ScrollView style={styles.modalScroll} contentContainerStyle={styles.modalScrollContent} showsVerticalScrollIndicator={false}>
            <Text accessibilityRole="header" style={styles.modalTitle}>Terms &amp; Conditions</Text>
            <Text style={styles.modalCopy}>Each eligible account receives one free spin per configured cooldown. The available rewards and their chances are shown above. Outcomes are random and may award zero UCoins. UCoins awarded by this local promotional feature are demo credits only; they cannot be purchased, transferred, redeemed, or exchanged for cash.</Text>
          </ScrollView>
          <Pressable accessibilityRole="button" onPress={() => setTermsVisible(false)} style={styles.doneButton}><Text style={styles.doneText}>Got it</Text></Pressable>
        </View>
      </View>
    </Modal>
  </ScrollView>;
}

function RuleIcon({ name }: { name: keyof typeof Ionicons.glyphMap }) {
  return <View style={styles.ruleIcon}><Ionicons name={name} size={19} color={colors.primaryButton} /></View>;
}

const styles = StyleSheet.create({
  page: { flexGrow: 1, width: "100%", alignSelf: "center", maxWidth: 560, paddingHorizontal: 18, paddingTop: 8, paddingBottom: 20, gap: 13, backgroundColor: colors.background },
  title: { marginTop: 5, marginBottom: 2, color: colors.textPrimary, fontSize: 26, lineHeight: 32, fontWeight: "900", textAlign: "center" },
  ruleCard: { minHeight: 58, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 12, paddingVertical: 10, borderRadius: 16, borderWidth: 1, borderColor: colors.pinkSurface, backgroundColor: colors.white },
  ruleIcon: { width: 36, height: 36, alignItems: "center", justifyContent: "center", borderRadius: 13, backgroundColor: colors.pinkSurface },
  ruleText: { flex: 1, color: colors.textPrimary, fontSize: 13, lineHeight: 18, fontWeight: "700" },
  rewardCard: { gap: 9, padding: 14, borderRadius: 18, borderWidth: 1, borderColor: colors.pinkSurface, backgroundColor: colors.white },
  sectionTitle: { color: colors.textPrimary, fontSize: 14, fontWeight: "900" },
  rewardRow: { minHeight: 32, flexDirection: "row", alignItems: "center", gap: 9, borderTopWidth: 1, borderColor: colors.border, paddingTop: 6 },
  dot: { width: 12, height: 12, borderRadius: 6 },
  rewardName: { flex: 1, color: colors.textPrimary, fontSize: 12, fontWeight: "700" },
  rewardChance: { color: colors.primaryButton, fontSize: 12, fontWeight: "900" },
  muted: { color: colors.textMuted, fontSize: 12 },
  termsLink: { minHeight: 46, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 5 },
  termsText: { color: colors.primaryButton, fontSize: 14, fontWeight: "800", textDecorationLine: "underline" },
  disclosure: { color: colors.textMuted, fontSize: 9, fontWeight: "800", textAlign: "center", letterSpacing: 0.5 },
  modalRoot: { flex: 1, justifyContent: "flex-end", backgroundColor: colors.scrim },
  modalCard: { alignItems: "center", gap: 14, maxHeight: "90%", paddingHorizontal: 22, paddingTop: 12, paddingBottom: 24, borderTopLeftRadius: 24, borderTopRightRadius: 24, backgroundColor: colors.white },
  modalScroll: { width: "100%", flexShrink: 1 },
  modalScrollContent: { alignItems: "center", gap: 14, paddingBottom: 2 },
  handle: { width: 42, height: 4, borderRadius: 2, backgroundColor: colors.border },
  modalTitle: { color: colors.textPrimary, fontSize: 18, fontWeight: "900" },
  modalCopy: { color: colors.textSecondary, fontSize: 13, lineHeight: 20, textAlign: "left" },
  doneButton: { width: "100%", minHeight: 48, alignItems: "center", justifyContent: "center", borderRadius: 24, backgroundColor: colors.primaryButton },
  doneText: { color: colors.white, fontSize: 15, fontWeight: "900" },
});
