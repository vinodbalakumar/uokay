import { Ionicons } from "@expo/vector-icons";
import React, { useEffect } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from "react-native";
import type { SpinClaimReceipt, SpinStatus } from "@uokay/contracts";
import { SpinRewardWheel } from "./SpinRewardWheel";
import { SpinCrown, SpinGiftCoins } from "./SpinDecorations";
import { LocalizedText as Text } from "./localization";
import { SpinTopBar } from "./SpinTopBar";
import { getSpinLayoutMetrics } from "./spin-layout";
import { colors } from "./theme";

export type SpinStage = "intro" | "wheel" | "result";

type Props = {
  status: SpinStatus | null;
  receipt: SpinClaimReceipt | null;
  stage: SpinStage;
  loading: boolean;
  submitting: boolean;
  error: string;
  now: number;
  onStage: (stage: SpinStage) => void;
  onSpin: () => void;
  onAnimationComplete: () => void;
  onBack: () => void;
  onHistory: () => void;
  onRules: () => void;
  onRetry: () => void;
};

export function SpinWinScreen({ status, receipt, stage, loading, submitting, error, now, onStage, onSpin, onAnimationComplete, onBack, onHistory, onRules, onRetry }: Props) {
  const { width, height, fontScale } = useWindowDimensions();
  const layout = getSpinLayoutMetrics(width, height, fontScale);
  const cooldown = status?.nextSpinAt ? countdown(status.nextSpinAt, now) : null;
  const configuredRewardIds = receipt?.rewardId
    ? { id: receipt.id, rewardId: receipt.rewardId, credits: receipt.credits }
    : receipt ? { id: receipt.id, credits: receipt.credits } : null;
  const isRevealing = Boolean(receipt && stage === "wheel");
  const positiveRewards = status?.rewards.filter((reward) => reward.credits > 0).map((reward) => reward.credits) ?? [];
  const minimumReward = positiveRewards.length ? Math.min(...positiveRewards) : 0;
  const maximumReward = positiveRewards.length ? Math.max(...positiveRewards) : 0;
  const rewardRange = minimumReward === maximumReward ? `${maximumReward}` : `${minimumReward}–${maximumReward}`;

  // A remount/background interruption can cancel Animated's completion callback.
  // Keep the receipt visible and still advance to its result after the normal spin duration.
  useEffect(() => {
    if (!receipt || stage !== "wheel") return;
    const timer = setTimeout(onAnimationComplete, 5200);
    return () => clearTimeout(timer);
  }, [receipt?.id, stage, onAnimationComplete]);

  return <ScrollView contentContainerStyle={[styles.page, { paddingHorizontal: layout.horizontalPadding, gap: layout.contentGap }]} showsVerticalScrollIndicator={false}>
    <SpinTopBar balance={status?.balance} onBack={onBack} onHistory={onHistory} onRules={onRules} />
    {status && error ? <ErrorNotice message={error} onRetry={onRetry} /> : null}

    {status?.eligible && stage !== "result" ? <>
      <View style={styles.hero}>
        <SpinCrown />
        <Text accessibilityRole="header" style={styles.title}>Spin &amp; Win</Text>
        <Text style={styles.subtitle}>{stage === "wheel" ? "Good luck! Your reward is on its way." : <>Spin the wheel and win exciting <Text style={styles.accent}>UCoins</Text>!</>}</Text>
      </View>
      <View style={styles.wheelStage}>
        <SpinRewardWheel rewards={status.rewards} result={isRevealing ? configuredRewardIds : null} onAnimationComplete={onAnimationComplete} maxSize={layout.wheelSize} />
        <View style={styles.giftRow}><SpinGiftCoins /><SpinGiftCoins compact /></View>
      </View>
      {stage === "intro" ? <View style={styles.offerCard}>
        <OfferRow icon="gift" title="1 Free Spin" detail={status.cooldownHours ? `Every ${status.cooldownHours} hours` : "When available"} />
        <OfferRow icon="logo-usd" title="Win UCoins" detail={maximumReward ? `${rewardRange} UCoins · zero reward is possible` : "Promotional rewards"} />
        <OfferRow icon="sparkles" title="Fair & random rewards" detail="See every reward chance in Prizes & Rules" />
      </View> : null}
      {stage === "wheel" && !isRevealing ? <Text style={styles.spinStatusText}>{submitting ? "Spinning…" : "Tap to spin the wheel"}</Text> : null}
      {!isRevealing ? <Pressable accessibilityRole="button" disabled={submitting} onPress={() => {
        if (stage === "intro") onStage("wheel");
        onSpin();
      }} style={[styles.primaryAction, submitting && styles.disabledAction]}>
        {submitting ? <ActivityIndicator color={colors.white} /> : null}
        <Text style={styles.primaryActionText}>{stage === "intro" ? "Spin Now" : submitting ? "Spinning…" : "Spin Now"}</Text>
      </Pressable> : <View accessibilityLiveRegion="polite" style={styles.revealStatus}><ActivityIndicator color={colors.primaryButton} /><Text style={styles.revealText}>Revealing your reward…</Text></View>}
      {stage === "wheel" && !submitting && !isRevealing ? <Pressable accessibilityRole="button" onPress={() => onStage("intro")} style={styles.backToWheel}><Text style={styles.backToWheelText}>Back to rewards</Text></Pressable> : null}
      <View style={styles.unavailableRow}>
        <View style={[styles.unavailableCard, styles.adUnavailable]}><Ionicons name="play-circle-outline" size={24} color={colors.secondaryPressed} /><View style={styles.unavailableCopy}><Text style={styles.unavailableTitle}>Watch Ad & Spin</Text><Text style={styles.unavailableDetail}>Rewarded ads are unavailable</Text></View></View>
        <View style={[styles.unavailableCard, styles.buyUnavailable]}><Ionicons name="wallet-outline" size={24} color={colors.primaryButton} /><View style={styles.unavailableCopy}><Text style={styles.unavailableTitle}>Buy Spins</Text><Text style={styles.unavailableDetail}>Spin packages are unavailable</Text></View></View>
      </View>
      <Text style={styles.disclosure}>DEMO UCOINS · NO CASH VALUE</Text>
    </> : null}

    {loading && !status ? <View style={styles.stateCard}><ActivityIndicator color={colors.primaryButton} /><Text style={styles.stateTitle}>Checking your spin…</Text></View> : null}
    {!loading && !status && error ? <View style={styles.stateCard}><View style={styles.errorIcon}><Ionicons name="cloud-offline-outline" size={23} color={colors.error} /></View><Text style={styles.stateTitle}>Spin rewards couldn’t load</Text><Text style={styles.stateCopy}>{error}</Text><Pressable accessibilityRole="button" onPress={onRetry} style={styles.secondaryAction}><Text style={styles.secondaryActionText}>Try again</Text></Pressable></View> : null}

    {stage === "result" && receipt ? <View style={styles.resultCard}>
      <View style={styles.resultArt}><SpinGiftCoins /><View style={[styles.resultBadge, receipt.credits === 0 && styles.noWinBadge]}><Ionicons name={receipt.credits > 0 ? "checkmark" : "refresh"} size={21} color={colors.white} /></View></View>
      <Text accessibilityRole="header" style={styles.resultTitle}>{receipt.credits > 0 ? "Congratulations!" : "Better Luck Next Time"}</Text>
      <Text style={styles.resultCopy}>{receipt.credits > 0 ? `You won ${receipt.credits} UCoins. They’ve been added to your demo balance.` : "You didn’t win this time. Your next free spin is coming soon."}</Text>
      <View style={[styles.resultAmount, receipt.credits === 0 && styles.zeroAmount]}>
        <View style={styles.resultCoin}><Text style={styles.resultCoinText}>U</Text></View>
        <Text style={[styles.resultAmountText, receipt.credits === 0 && styles.zeroAmountText]}>{receipt.credits} UCoins</Text>
      </View>
      <Text style={styles.resultBalance}>{status ? `Updated balance · ${status.balance.toLocaleString()} UCoins` : "Your updated balance is unavailable."}</Text>
      <View style={styles.resultActions}>
        <Pressable accessibilityRole="button" onPress={onHistory} style={[styles.secondaryAction, styles.resultActionButton]}><Ionicons name="time-outline" size={17} color={colors.primaryButton} /><Text style={styles.secondaryActionText}>Spin history</Text></Pressable>
        <Pressable accessibilityRole="button" onPress={() => receipt.credits > 0 ? onBack() : onStage("intro")} style={[styles.primaryAction, styles.resultActionButton]}><Text style={styles.primaryActionText}>{receipt.credits > 0 ? "Continue" : "Back to Spin"}</Text></Pressable>
      </View>
      <View style={styles.unavailableRow}>
        <View style={[styles.unavailableCard, styles.adUnavailable]}><Ionicons name="play-circle-outline" size={24} color={colors.secondaryPressed} /><View style={styles.unavailableCopy}><Text style={styles.unavailableTitle}>Watch Ad & Spin</Text><Text style={styles.unavailableDetail}>Rewarded ads are unavailable</Text></View></View>
        <View style={[styles.unavailableCard, styles.buyUnavailable]}><Ionicons name="wallet-outline" size={24} color={colors.primaryButton} /><View style={styles.unavailableCopy}><Text style={styles.unavailableTitle}>Buy Spins</Text><Text style={styles.unavailableDetail}>Spin packages are unavailable</Text></View></View>
      </View>
      <Text style={styles.disclosure}>DEMO UCOINS · NO CASH VALUE</Text>
    </View> : null}

    {status && !status.eligible && stage !== "result" && !(stage === "wheel" && receipt) ? <View style={styles.cooldownCard}>
      <View style={styles.cooldownArtwork}><SpinCrown /><View style={styles.smallWheel}><SpinRewardWheel rewards={status.rewards} result={null} onAnimationComplete={onAnimationComplete} maxSize={160} /></View><SpinGiftCoins compact /></View>
      <Text accessibilityRole="header" style={styles.cooldownHeading}>Spin &amp; Win</Text>
      <Text style={styles.cooldownEyebrow}>NEXT FREE SPIN</Text>
      <Text style={styles.cooldownTimer}>{cooldown ?? "Check your availability"}</Text>
      <Text style={styles.cooldownCopy}>{cooldown ? "Your next spin will be ready when the timer ends." : "Spin rewards are temporarily unavailable. Please try again later."}</Text>
      {!cooldown ? <Pressable accessibilityRole="button" onPress={onRetry} style={styles.secondaryAction}><Ionicons name="refresh-outline" size={17} color={colors.primaryButton} /><Text style={styles.secondaryActionText}>Check again</Text></Pressable> : null}
      <Pressable accessibilityRole="button" onPress={onHistory} style={styles.secondaryAction}><Ionicons name="time-outline" size={17} color={colors.primaryButton} /><Text style={styles.secondaryActionText}>View Spin History</Text></Pressable>
      <View style={styles.unavailableRow}>
        <View style={[styles.unavailableCard, styles.adUnavailable]}><Ionicons name="play-circle-outline" size={24} color={colors.secondaryPressed} /><View style={styles.unavailableCopy}><Text style={styles.unavailableTitle}>Watch Ad & Spin</Text><Text style={styles.unavailableDetail}>Rewarded ads are unavailable</Text></View></View>
        <View style={[styles.unavailableCard, styles.buyUnavailable]}><Ionicons name="wallet-outline" size={24} color={colors.primaryButton} /><View style={styles.unavailableCopy}><Text style={styles.unavailableTitle}>Buy Spins</Text><Text style={styles.unavailableDetail}>Spin packages are unavailable</Text></View></View>
      </View>
      <Text style={styles.disclosure}>DEMO UCOINS · NO CASH VALUE</Text>
    </View> : null}
  </ScrollView>;
}

function OfferRow({ icon, title, detail }: { icon: keyof typeof Ionicons.glyphMap; title: string; detail: string }) {
  return <View style={styles.offerRow}>
    <View style={styles.offerIcon}><Ionicons name={icon} size={18} color={colors.primaryButton} /></View>
    <Text style={styles.offerTitle}>{title}</Text>
    <Text style={styles.offerDetail}>{detail}</Text>
  </View>;
}

function ErrorNotice({ message, onRetry }: { message: string; onRetry: () => void }) {
  return <View style={styles.inlineError}>
    <Ionicons name="alert-circle-outline" size={16} color={colors.error} />
    <Text accessibilityRole="alert" style={styles.inlineErrorText}>{message}</Text>
    <Pressable accessibilityRole="button" accessibilityLabel="Retry spin status" hitSlop={8} onPress={onRetry}>
      <Ionicons name="refresh-outline" size={17} color={colors.error} />
    </Pressable>
  </View>;
}

function countdown(value: string, now: number) {
  const target = new Date(value).getTime();
  if (!Number.isFinite(target) || target <= now) return null;
  const totalSeconds = Math.ceil((target - now) / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

const styles = StyleSheet.create({
  page: { flexGrow: 1, width: "100%", alignSelf: "center", maxWidth: 560, paddingTop: 5, paddingBottom: 22, backgroundColor: colors.background },
  hero: { alignItems: "center", gap: 2, paddingTop: 1 },
  title: { color: colors.textPrimary, fontSize: 27, lineHeight: 32, fontWeight: "900", letterSpacing: -0.6 },
  subtitle: { maxWidth: 330, color: colors.textPrimary, fontSize: 14, lineHeight: 19, fontWeight: "600", textAlign: "center" },
  accent: { color: colors.primaryButton, fontWeight: "900" },
  wheelStage: { alignItems: "center", justifyContent: "center", paddingTop: 1 },
  giftRow: { width: "100%", flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 5, marginTop: -10 },
  offerCard: { gap: 2, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 17, borderWidth: 1, borderColor: colors.pinkSurface, backgroundColor: colors.white },
  offerRow: { minHeight: 29, flexDirection: "row", alignItems: "center", gap: 8 },
  offerIcon: { width: 23, height: 23, alignItems: "center", justifyContent: "center", borderRadius: 8, backgroundColor: colors.pinkSurface },
  offerTitle: { flex: 0.9, minWidth: 0, color: colors.textPrimary, fontSize: 11, fontWeight: "900" },
  offerDetail: { flex: 1.1, minWidth: 0, color: colors.textSecondary, fontSize: 10, lineHeight: 14, fontWeight: "600" },
  primaryAction: { minHeight: 54, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, paddingHorizontal: 16, borderRadius: 28, borderWidth: 2, borderColor: colors.white, backgroundColor: colors.primaryButton, elevation: 4, shadowColor: colors.primary, shadowOpacity: 0.2, shadowRadius: 8, shadowOffset: { width: 0, height: 3 } },
  primaryActionText: { color: colors.white, fontSize: 18, fontWeight: "900", textAlign: "center" },
  disabledAction: { opacity: 0.7 },
  unavailableRow: { width: "100%", flexDirection: "row", gap: 8 },
  unavailableCard: { flex: 1, minHeight: 66, flexDirection: "row", alignItems: "center", gap: 7, paddingHorizontal: 9, paddingVertical: 8, borderRadius: 15, borderWidth: 1 },
  adUnavailable: { borderColor: colors.blueSurface, backgroundColor: colors.spinAdUnavailableSurface },
  buyUnavailable: { borderColor: colors.spinPurchaseUnavailableBorder, backgroundColor: colors.spinPurchaseUnavailableSurface },
  unavailableCopy: { flex: 1, minWidth: 0, gap: 2 },
  unavailableTitle: { color: colors.textPrimary, fontSize: 11, fontWeight: "900" },
  unavailableDetail: { color: colors.textSecondary, fontSize: 9, lineHeight: 12 },
  disclosure: { marginTop: 2, color: colors.textMuted, fontSize: 8, fontWeight: "900", letterSpacing: 0.65, textAlign: "center" },
  spinStatusText: { color: colors.textSecondary, fontSize: 12, fontWeight: "700", textAlign: "center" },
  backToWheel: { minHeight: 34, alignItems: "center", justifyContent: "center" },
  backToWheelText: { color: colors.primaryButton, fontSize: 12, fontWeight: "800" },
  revealStatus: { minHeight: 48, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 9 },
  revealText: { color: colors.textPrimary, fontSize: 13, fontWeight: "800" },
  inlineError: { minHeight: 42, flexDirection: "row", alignItems: "center", gap: 7, paddingHorizontal: 10, paddingVertical: 7, borderRadius: 12, borderWidth: 1, borderColor: colors.errorBorder, backgroundColor: colors.errorSurface },
  inlineErrorText: { flex: 1, color: colors.error, fontSize: 10, lineHeight: 15 },
  stateCard: { minHeight: 200, alignItems: "center", justifyContent: "center", gap: 11, padding: 20, borderRadius: 20, backgroundColor: colors.white },
  stateTitle: { color: colors.textPrimary, fontSize: 15, fontWeight: "800", textAlign: "center" },
  stateCopy: { color: colors.textSecondary, fontSize: 12, lineHeight: 18, textAlign: "center" },
  errorIcon: { width: 52, height: 52, alignItems: "center", justifyContent: "center", borderRadius: 17, backgroundColor: colors.errorSurface },
  secondaryAction: { minHeight: 45, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, paddingHorizontal: 13, borderRadius: 14, borderWidth: 1, borderColor: colors.primary, backgroundColor: colors.white },
  secondaryActionText: { color: colors.primaryButton, fontSize: 12, fontWeight: "800" },
  resultCard: { alignItems: "center", justifyContent: "center", gap: 11, paddingHorizontal: 18, paddingVertical: 20, borderRadius: 23, borderWidth: 1, borderColor: colors.pinkSurface, backgroundColor: colors.white },
  resultArt: { position: "relative", alignItems: "center", justifyContent: "center" },
  resultBadge: { position: "absolute", right: 6, bottom: 4, width: 30, height: 30, alignItems: "center", justifyContent: "center", borderRadius: 15, borderWidth: 2, borderColor: colors.white, backgroundColor: colors.success },
  noWinBadge: { backgroundColor: colors.textMuted },
  resultTitle: { color: colors.textPrimary, fontSize: 23, lineHeight: 29, fontWeight: "900", textAlign: "center" },
  resultCopy: { maxWidth: 320, color: colors.textSecondary, fontSize: 13, lineHeight: 19, fontWeight: "600", textAlign: "center" },
  resultAmount: { width: "100%", minHeight: 64, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 9, borderRadius: 16, backgroundColor: colors.pinkSurface },
  zeroAmount: { backgroundColor: colors.offlineSurface },
  resultCoin: { width: 34, height: 34, alignItems: "center", justifyContent: "center", borderRadius: 17, backgroundColor: colors.coins },
  resultCoinText: { color: colors.coinText, fontSize: 20, fontWeight: "900", fontStyle: "italic" },
  resultAmountText: { color: colors.primaryButton, fontSize: 20, fontWeight: "900" },
  zeroAmountText: { color: colors.textSecondary },
  resultBalance: { color: colors.textSecondary, fontSize: 11, fontWeight: "700" },
  resultActions: { width: "100%", flexDirection: "column", alignItems: "stretch", gap: 9, marginTop: 4 },
  resultActionButton: { width: "100%", minWidth: 0 },
  cooldownCard: { alignItems: "center", justifyContent: "center", gap: 9, padding: 18, borderRadius: 23, borderWidth: 1, borderColor: colors.pinkSurface, backgroundColor: colors.white },
  cooldownArtwork: { width: "100%", minHeight: 150, flexDirection: "row", alignItems: "center", justifyContent: "space-between", overflow: "hidden" },
  smallWheel: { width: 160, height: 150, alignItems: "center", justifyContent: "center", opacity: 0.7, transform: [{ scale: 0.52 }] },
  cooldownHeading: { color: colors.textPrimary, fontSize: 22, fontWeight: "900" },
  cooldownEyebrow: { marginTop: 1, color: colors.primaryButton, fontSize: 10, fontWeight: "900", letterSpacing: 1.1 },
  cooldownTimer: { color: colors.textPrimary, fontSize: 29, lineHeight: 36, fontWeight: "900", fontVariant: ["tabular-nums"] },
  cooldownCopy: { maxWidth: 300, color: colors.textSecondary, fontSize: 12, lineHeight: 18, textAlign: "center" },
});
