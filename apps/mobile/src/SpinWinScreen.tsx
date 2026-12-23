import { Ionicons } from "@expo/vector-icons";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { AccessibilityInfo, ActivityIndicator, Animated, Modal, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from "react-native";
import * as ImagePicker from "expo-image-picker";
import type { AuthSession, QaSpinStatus, SpinClaimReceipt, SpinClaimSource, SpinStatus } from "@uokay/contracts";
import { SPIN_ANIMATION_MS, SpinRewardWheel } from "./SpinRewardWheel";
import { SpinGiftCoins } from "./SpinDecorations";
import { LocalizedText as Text } from "./localization";
import { SpinTopBar } from "./SpinTopBar";
import { getSpinLayoutMetrics } from "./spin-layout";
import { colors, sizes } from "./theme";
import { QaSpinExperience } from "./QaSpinExperience";
import { getQaSpinStatus } from "./services/api";
import { cancelQaVideo, completeQaVideo, isVinodQaVideo, qaVideoPlaybackRemaining, qaAdsBuild, startQaVideoAttempt } from "./spin-qa-ad";
import { QaSpinVideoPlayer } from "./QaSpinVideoPlayer";

export type SpinStage = "intro" | "wheel" | "result";
type Props = {
  status: SpinStatus | null; receipt: SpinClaimReceipt | null; stage: SpinStage;
  loading: boolean; submitting: boolean; error: string; now: number;
  onStage: (stage: SpinStage) => void; onSpin: (source?: SpinClaimSource) => void;
  onAnimationComplete: () => void; onBack: () => void; onHistory: () => void;
  onRules: () => void; onRetry: () => void;
  onWatchAd?: () => void; adPlaying?: boolean; adMessage?: string;
  session?: AuthSession | null; onAddCoins?: () => void;
};

export function SpinWinScreen({ status, receipt, stage, loading, submitting, error, now, onStage, onSpin, onAnimationComplete, onBack, onHistory, onRules, onRetry, onWatchAd: externalWatchAd, adPlaying: externalPlaying = false, adMessage: externalMessage, session, onAddCoins }: Props) {
  const { width, height, fontScale } = useWindowDimensions();
  const layout = getSpinLayoutMetrics(width, height, fontScale);
  const cooldown = status?.nextSpinAt ? countdown(status.nextSpinAt, now) : null;
  const visibleReceipt = stage !== "intro" ? receipt : null;
  const configuredRewardIds = useMemo(() => visibleReceipt ? { id: visibleReceipt.id, rewardId: visibleReceipt.rewardId, credits: visibleReceipt.credits } : null, [visibleReceipt?.id, visibleReceipt?.rewardId, visibleReceipt?.credits]);
  const isRevealing = Boolean(receipt && stage === "wheel");
  const adSpins = status?.rewardedAd?.spinsAvailable ?? 0;
  const [nativePlaying, setNativePlaying] = useState(false);
  const [nativeMessage, setNativeMessage] = useState("");
  const [videoUri, setVideoUri] = useState<string | null>(null);
  const [videoAttempt, setVideoAttempt] = useState<string | null>(null);
  const [videoSaving, setVideoSaving] = useState(false);
  const [videoError, setVideoError] = useState("");
  const [qaStatus,setQaStatus]=useState<QaSpinStatus|null>(null);
  const [qaStep,setQaStep]=useState<"cart"|"spin"|null>(null);
  useEffect(()=>{
    let active=true;
    setQaStatus(null);
    if(session) void getQaSpinStatus(session).then(next=>{if(active)setQaStatus(next);}).catch(()=>undefined);
    return ()=>{active=false;};
  },[session?.user.id]);
  const [testRemaining, setTestRemaining] = useState<number | null>(null);
  const adLock = useRef(false);
  const active = useRef(true);
  useEffect(() => { active.current = true; return () => { active.current = false; }; }, []);
  useEffect(() => {
    if (!session || !qaAdsBuild) return;
    let mounted = true;
    void qaVideoPlaybackRemaining(session.user.id).then(count => { if (mounted) setTestRemaining(count); }).catch(() => { if (mounted) setTestRemaining(0); });
    return () => { mounted = false; };
  }, [session?.user.id]);
  async function watchVideo() {
    if (!session || adLock.current || !qaAdsBuild) return;
    adLock.current = true; setNativePlaying(true); setNativeMessage("");
    try {
      const selected = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["videos"], allowsEditing: false, selectionLimit: 1 });
      if (selected.canceled) {
        if (active.current) setNativeMessage("No video selected. No spin was added.");
        return;
      }
      const asset = selected.assets[0];
      if (!asset || !isVinodQaVideo({ uri: asset.uri, fileName: asset.fileName ?? null, fileSize: asset.fileSize ?? null })) {
        throw new Error("Select the supplied videoplayback.mp4 file to continue.");
      }
      const attempt = await startQaVideoAttempt(session);
      if (active.current) { setVideoAttempt(attempt.id); setVideoUri(asset.uri); setVideoError(""); }
      else await cancelQaVideo(session, attempt.id).catch(() => undefined);
    } catch (cause) {
      if (active.current) setNativeMessage(cause instanceof Error ? cause.message : "Video unavailable.");
    } finally {
      adLock.current = false;
      const remaining = await qaVideoPlaybackRemaining(session.user.id).catch(() => 0);
      if (active.current) { setTestRemaining(remaining); setNativePlaying(false); onRetry(); }
    }
  }
  async function finishVideo() {
    if (!session || !videoAttempt) return;
    setVideoSaving(true); setVideoError("");
    try {
      const next = await completeQaVideo(session, videoAttempt);
      if (active.current) {
        setQaStatus(next); setQaStep("spin"); setVideoUri(null); setVideoAttempt(null);
        setNativeMessage("Video completed. A spin is ready.");
        setTestRemaining(await qaVideoPlaybackRemaining(session.user.id));
      }
    } catch (cause) {
      if (active.current) setVideoError(cause instanceof Error ? cause.message : "A spin could not be added.");
    } finally {
      if (active.current) setVideoSaving(false);
      onRetry();
    }
  }
  async function cancelVideo() {
    const attempt = videoAttempt;
    setVideoUri(null); setVideoAttempt(null); setVideoError("");
    if (session && attempt) await cancelQaVideo(session, attempt).catch(() => undefined);
    if (active.current) setNativeMessage("Video closed before completion. No spin was added.");
  }
  const onWatchAd = externalWatchAd ?? (qaAdsBuild && session && testRemaining !== null ? () => void watchVideo() : undefined);
  const adPlaying = externalPlaying || nativePlaying;
  const adMessage = nativeMessage || externalMessage;
  const qaRemaining = Math.max(0, Math.min(10, testRemaining ?? 10, qaStatus?.sampleViewsRemaining ?? 10));
  const qaCompleted = 10 - qaRemaining;
  const adRemaining = Math.min(status?.rewardedAd?.viewsRemaining ?? 0, qaRemaining);
  const readySpins = (status?.eligible ? 1 : 0) + adSpins;
  const adsEnabled = Boolean(status?.rewardedAd?.available && onWatchAd);
  const canSpin = Boolean(status?.eligible || adSpins > 0);
  const source = status?.eligible ? "DAILY_FREE" : "REWARDED_AD";
  const busy = submitting || isRevealing || adPlaying || loading;
  const completeRef = useRef(onAnimationComplete);
  completeRef.current = onAnimationComplete;

  // The committed claim changes free eligibility immediately. Keep the SAME
  // mounted wheel through animation and result, even when eligibility is false.
  useEffect(() => {
    if (!receipt || stage !== "wheel") return;
    const timer = setTimeout(() => completeRef.current(), SPIN_ANIMATION_MS + 650);
    return () => clearTimeout(timer);
  }, [receipt?.id, stage]);

  return <ScrollView testID="spin-win-screen" contentContainerStyle={[styles.page, { paddingHorizontal: layout.horizontalPadding, gap: layout.contentGap + 4 }]} showsVerticalScrollIndicator={false}>
    <SpinTopBar balance={status?.balance} onBack={onBack} onHistory={onHistory} onRules={onRules} />
    <View style={styles.hero}>
      <View style={styles.eyebrow}><Ionicons name="sparkles" color={colors.spinWinScreen.accentGold} size={15} /><Text style={styles.eyebrowText}>DAILY REWARDS</Text></View>
      <Text accessibilityRole="header" style={styles.title}>Spin &amp; Win</Text>
      <Text style={styles.subtitle}>A little luck. A little delight. Try for UCoins every day.</Text>
    </View>
    {status && error ? <ErrorNotice message={error} onRetry={onRetry} /> : null}
    {loading && !status ? <View style={styles.stateCard}><ActivityIndicator color={colors.primaryButton} /><Text style={styles.stateTitle}>Checking your spin…</Text></View> : null}
    {!loading && !status && error ? <View style={styles.stateCard}><Text style={styles.stateTitle}>Spin rewards couldn’t load</Text><Text style={styles.subtitle}>{error}</Text><Pressable accessibilityRole="button" onPress={onRetry} style={styles.secondaryAction}><Text style={styles.secondaryActionText}>Try again</Text></Pressable></View> : null}
    {status ? <>
      <View style={styles.readyPill} accessible accessibilityLabel={readySpins + " regular spins ready"}><Ionicons name="sparkles" color={colors.primaryButton} size={15}/><Text style={styles.readyText}>{readySpins} {readySpins === 1 ? "SPIN" : "SPINS"} READY</Text></View>
      <View style={styles.summary}>
        <View style={styles.summaryColumn}><Text style={styles.summaryLabel}>FREE SPIN</Text><Text style={styles.summaryValue}>{status.eligible ? "1 available" : cooldown ?? "Unavailable"}</Text></View>
        <View style={styles.summaryDivider} />
        <View style={styles.summaryColumn}><Text style={styles.summaryLabel}>VIDEO SPINS</Text><Text style={styles.summaryValue}>{adSpins} available</Text></View>
      </View>
      <View style={styles.wheelStage}>
        <SpinRewardWheel rewards={status.rewards} result={configuredRewardIds} onAnimationComplete={onAnimationComplete} maxSize={layout.wheelSize} />
        <Text style={styles.hint}>All outcomes and actual chances are in Prizes &amp; Rules.</Text>
      </View>
      <Pressable testID="spin-primary-action" accessibilityRole="button" accessibilityState={{ disabled: !canSpin || busy }} disabled={!canSpin || busy} onPress={() => onSpin(source)} style={[styles.primaryAction, (!canSpin || busy) && styles.disabledAction]}>
        {busy ? <ActivityIndicator color={colors.white} /> : <Ionicons name="sparkles" color={colors.white} size={23} />}
        <Text style={styles.primaryActionText}>{isRevealing || submitting ? "Spinning…" : canSpin ? "SPIN THE WHEEL" : cooldown ? "NO SPINS AVAILABLE" : "SPIN UNAVAILABLE"}</Text>
      </Pressable>
      <View style={styles.adCard}>
        <View style={styles.adIcon}><Ionicons name="play-circle" size={30} color={colors.spinWinScreen.playBlue} /></View>
        <View style={styles.adCopy}><Text style={styles.cardTitle}>Watch Video</Text><Text style={styles.cardDetail}>{adsEnabled ? `${adRemaining} of ${status.rewardedAd?.dailyLimit ?? 10} video views remaining` : "Video spins are unavailable right now."}</Text>{adsEnabled && testRemaining !== null ? <><Text style={styles.adProgressText}>Videos watched: {qaCompleted}/10</Text><View accessible accessibilityRole="progressbar" accessibilityLabel="Completed video views" accessibilityValue={{ min: 0, max: 10, now: qaCompleted }} style={styles.adProgressTrack}><View style={[styles.adProgressFill, { width: (qaCompleted * 10 + "%") as `${number}%` }]} /></View></> : null}</View>
        <Pressable accessibilityRole="button" accessibilityState={{ disabled: !adsEnabled || busy || adRemaining <= 0 }} disabled={!adsEnabled || busy || adRemaining <= 0} onPress={onWatchAd} style={[styles.adButton, (!adsEnabled || busy || adRemaining <= 0) && styles.disabledAction]}>
          {adPlaying ? <ActivityIndicator color={colors.white} /> : <Text style={styles.adButtonText}>{adsEnabled ? "Watch Video" : "Unavailable"}</Text>}
        </Pressable>
      </View>
      {adMessage ? <Text accessibilityLiveRegion="polite" style={styles.hint}>{adMessage}</Text> : null}
      {onAddCoins ? <Pressable accessibilityRole="button" disabled={busy} onPress={onAddCoins} style={styles.rulesCard}><Ionicons name="add-circle-outline" color={colors.primaryButton} size={23}/><View style={styles.adCopy}><Text style={styles.cardTitle}>Add UCoins</Text><Text style={styles.cardDetail}>View demo UCoin options (no actual payment).</Text></View><Ionicons name="chevron-forward" color={colors.primaryButton} size={20}/></Pressable> : null}
      {qaStatus?<Pressable accessibilityRole="button" disabled={busy} onPress={()=>setQaStep("spin")} style={styles.rulesCard}><Ionicons name="sparkles-outline" color={colors.primaryButton} size={23}/><View style={styles.adCopy}><Text style={styles.cardTitle}>Spins · {qaStatus.availableTestSpins} available</Text><Text style={styles.cardDetail}>Available spins</Text></View><Ionicons name="chevron-forward" color={colors.primaryButton} size={20}/></Pressable>:null}
      {qaStatus?<Pressable accessibilityRole="button" disabled={busy} onPress={()=>setQaStep("cart")} style={styles.buyCard}><Ionicons name="cart-outline" size={24} color={colors.spinWinScreen.accentGold}/><View style={styles.adCopy}><Text style={styles.cardTitle}>Buy Spins · </Text><Text style={styles.cardDetail}>Checkout preview. No payment will be taken.</Text></View><Ionicons name="chevron-forward" size={18} color={colors.textMuted}/></Pressable>:<View style={styles.buyCard}><Ionicons name="wallet-outline" size={24} color={colors.spinWinScreen.accentGold}/><View style={styles.adCopy}><Text style={styles.cardTitle}>Buy Spins</Text><Text style={styles.cardDetail}>Spin packages are unavailable</Text></View><Ionicons name="lock-closed-outline" size={18} color={colors.textMuted}/></View>}
      <Pressable accessibilityRole="button" onPress={onRules} style={styles.rulesCard}><Ionicons name="information-circle-outline" color={colors.primaryButton} size={23}/><View style={styles.adCopy}><Text style={styles.cardTitle}>Prizes &amp; Rules</Text><Text style={styles.cardDetail}>See reward chances, free spin timing and ad eligibility.</Text></View><Ionicons name="chevron-forward" color={colors.primaryButton} size={20}/></Pressable>
      <Text style={styles.disclosure}>DEMO UCOINS · NO CASH VALUE</Text>
    </> : null}

    {videoUri && session && videoAttempt ? <QaSpinVideoPlayer uri={videoUri} saving={videoSaving} error={videoError} onComplete={()=>void finishVideo()} onCancel={()=>void cancelVideo()} />:null}
    {session && qaStatus && qaStep ? <QaSpinExperience session={session} status={qaStatus} initialStep={qaStep} onUpdate={setQaStatus} onClose={()=>setQaStep(null)} />:null}
    {stage === "result" && receipt ? <SpinResultModal receipt={receipt} balance={status?.balance} canSpin={canSpin} adsEnabled={adsEnabled && adRemaining > 0} onNext={() => { if (canSpin) onSpin(source); else onStage("intro"); }} onClose={() => onStage("intro")} onWatchAd={() => { onStage("intro"); onWatchAd?.(); }} onHistory={() => { onStage("intro"); onHistory(); }} /> : null}
  </ScrollView>;
}

function SpinResultModal({ receipt, balance, canSpin, adsEnabled, onNext, onClose, onWatchAd, onHistory }: { receipt: SpinClaimReceipt; balance?: number; canSpin: boolean; adsEnabled: boolean; onNext: () => void; onClose: () => void; onWatchAd: () => void; onHistory: () => void }) {
  const won = receipt.credits > 0;
  const opacity = useRef(new Animated.Value(0)).current;
  const scale = useRef(new Animated.Value(0.9)).current;
  const celebration = useRef(new Animated.Value(0)).current;
  const [reducedMotion, setReducedMotion] = useState(false);
  useEffect(() => {
    let active = true;
    void AccessibilityInfo.isReduceMotionEnabled().then(enabled => { if (active) setReducedMotion(enabled); });
    return () => { active = false; };
  }, []);
  useEffect(() => {
    if (reducedMotion) { opacity.setValue(1); scale.setValue(1); return; }
    celebration.setValue(0);
    const animation = Animated.parallel([
      Animated.timing(opacity, { toValue: 1, duration: 260, useNativeDriver: true }),
      Animated.spring(scale, { toValue: 1, speed: 14, bounciness: won ? 8 : 0, useNativeDriver: true }),
      Animated.timing(celebration, { toValue: 1, duration: 850, useNativeDriver: true }),
    ]);
    animation.start();
    return () => animation.stop();
  }, [won, reducedMotion, opacity, scale, celebration]);
  return <Modal visible transparent animationType="none" onRequestClose={onClose}>
    <View style={styles.modalRoot}>
      <Animated.View accessibilityViewIsModal style={[styles.modal, { opacity, transform: [{ scale }] }]}>
        <Pressable accessibilityRole="button" accessibilityLabel="Close spin result" onPress={onClose} style={styles.close}><Ionicons name="close" size={25} color={colors.white} /></Pressable>
        <ScrollView style={{ width: "100%" }} showsVerticalScrollIndicator={false} contentContainerStyle={styles.modalContent}>
        <View style={[styles.resultArt, !won && styles.noWinArt]}>{won ? <SpinGiftCoins /> : <Ionicons name="sparkles-outline" size={52} color={colors.spinWinScreen.noWinLavender} />}{won && !reducedMotion ? <View pointerEvents="none" style={StyleSheet.absoluteFill}>{Array.from({ length: 12 }, (_, index) => <Animated.View key={index} style={{ position: "absolute", left: 8 + (index * 31) % 104, top: 30 + (index * 17) % 50, width: index % 2 ? 6 : 4, height: index % 2 ? 9 : 4, borderRadius: 2, backgroundColor: [colors.spinWinScreen.celebrationGold, colors.spinWinScreen.celebrationPink, colors.spinWinScreen.celebrationBlue, colors.spinWinScreen.celebrationLavender][index % 4], opacity: celebration.interpolate({ inputRange: [0, 0.3, 1], outputRange: [0, 1, 0.15] }), transform: [{ translateY: celebration.interpolate({ inputRange: [0, 1], outputRange: [-40, 8] }) }, { rotate: `${index * 29}deg` }] }} />)}</View> : null}</View>
        <Text accessibilityRole="header" style={styles.resultTitle}>{won ? "HOORAY!" : "Better Luck Next Time"}</Text>
        {won ? <Text style={styles.resultAmountText}>{receipt.credits} UCoins</Text> : <Text style={styles.resultAmountText}>0 UCoins</Text>}
        <Text style={styles.resultCopy}>{won ? "Your reward is already added to your demo balance." : "You didn’t win this time. Your next free spin is coming soon."}</Text>
        {balance !== undefined ? <View style={styles.resultBalanceBox}><Ionicons name="checkmark-circle" size={19} color={colors.spinWinScreen.balanceGold}/><Text style={styles.resultBalance}>Updated balance · {balance.toLocaleString()} UCoins</Text></View> : null}
        <Pressable accessibilityRole="button" onPress={onNext} style={styles.modalPrimary}><Text style={styles.primaryActionText}>{canSpin ? "NEXT SPIN" : "BACK TO SPIN"}</Text></Pressable>
        {adsEnabled ? <Pressable accessibilityRole="button" onPress={onWatchAd} style={styles.modalSecondary}><Text style={styles.modalSecondaryText}>Watch Video</Text></Pressable> : null}
        <Pressable accessibilityRole="button" onPress={onHistory} style={styles.modalSecondary}><Text style={styles.modalSecondaryText}>Spin history</Text></Pressable>
        </ScrollView>
      </Animated.View>
    </View>
  </Modal>;
}
function ErrorNotice({ message, onRetry }: { message: string; onRetry: () => void }) {
  return <View style={styles.inlineError}><Ionicons name="alert-circle-outline" size={18} color={colors.error} /><Text accessibilityRole="alert" style={styles.inlineErrorText}>{message}</Text><Pressable accessibilityRole="button" accessibilityLabel="Retry spin status" hitSlop={8} onPress={onRetry}><Ionicons name="refresh-outline" size={20} color={colors.error} /></Pressable></View>;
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
  page: { flexGrow: 1, width: "100%", alignSelf: "center", maxWidth: 560, paddingTop: 5, paddingBottom: 28, backgroundColor: colors.background },
  hero: { alignItems: "center", gap: 4, paddingTop: 5 },
  eyebrow: { flexDirection: "row", alignItems: "center", gap: 5 },
  eyebrowText: { color: colors.spinWinScreen.accentGold, fontSize: 10, fontWeight: "900", letterSpacing: 1.8 },
  title: { color: colors.spinWinScreen.titleInk, fontSize: 36, lineHeight: 42, letterSpacing: -1.4, fontWeight: "900" },
  subtitle: { color: colors.textSecondary, fontSize: 14, lineHeight: 20, textAlign: "center", fontWeight: "500" },
  summary: { flexDirection: "row", alignItems: "center", borderRadius: 19, borderColor: colors.spinWinScreen.summaryBorder, borderWidth: 1, backgroundColor: colors.white, paddingVertical: 10 },
  summaryColumn: { flex: 1, alignItems: "center", gap: 4 },
  summaryDivider: { width: 1, height: 30, backgroundColor: colors.spinWinScreen.summaryDivider },
  summaryLabel: { color: colors.textSecondary, fontSize: 10, letterSpacing: 0.8, fontWeight: "800" },
  summaryValue: { color: colors.spinWinScreen.summaryInk, fontSize: 16, fontWeight: "900", fontVariant: ["tabular-nums"] },
  wheelStage: { alignItems: "center", justifyContent: "center", gap: 4, paddingVertical: 2 },
  readyPill: { alignSelf: "center", flexDirection: "row", alignItems: "center", gap: 6, paddingVertical: 6, paddingHorizontal: 14, borderRadius: 18, backgroundColor: colors.pinkSurface, borderWidth: 1, borderColor: colors.spinWinScreen.readyBorder },
  readyText: { color: colors.primaryButton, fontSize: 12, fontWeight: "900", letterSpacing: 0.7 },
  hint: { color: colors.textSecondary, fontSize: 11, lineHeight: 15, textAlign: "center" },
  primaryAction: { minHeight: 56, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 9, paddingHorizontal: 14, borderRadius: 27, backgroundColor: colors.spinWinScreen.primaryAction, elevation: 4, shadowColor: colors.spinWinScreen.primaryActionShadow, shadowOpacity: .22, shadowRadius: 10, shadowOffset: { width: 0, height: 5 } },
  primaryActionText: { color: colors.white, fontSize: 18, fontWeight: "900", textAlign: "center", letterSpacing: 0.5 },
  disabledAction: { opacity: 0.48 },
  adCard: { flexDirection: "row", alignItems: "center", minHeight: 75, gap: 9, padding: 11, borderRadius: 18, borderColor: colors.spinWinScreen.adBorder, borderWidth: 1, backgroundColor: colors.spinWinScreen.adSurface },
  adIcon: { borderRadius: 13, backgroundColor: colors.white, width: 43, height: 43, alignItems: "center", justifyContent: "center" },
  adCopy: { flex: 1, minWidth: 0, gap: 4 },
  cardTitle: { color: colors.spinWinScreen.titleInk, fontSize: 15, fontWeight: "900" },
  cardDetail: { color: colors.spinWinScreen.cardDetailText, fontSize: 12, lineHeight: 16 },
  adProgressText: { color: colors.spinWinScreen.adProgressText, fontSize: 11, fontWeight: "800" },
  adProgressTrack: { height: 5, borderRadius: 4, backgroundColor: colors.spinWinScreen.adProgressTrack, overflow: "hidden", width: "100%" },
  adProgressFill: { height: "100%", borderRadius: 4, backgroundColor: colors.spinWinScreen.celebrationBlue },
  adButton: { backgroundColor: colors.spinWinScreen.celebrationBlue, borderRadius: 13, paddingHorizontal: 10, paddingVertical: 10, minHeight: 44, alignItems: "center", justifyContent: "center" },
  adButtonText: { color: colors.white, fontSize: 12, fontWeight: "800" },
  buyCard: { flexDirection: "row", alignItems: "center", minHeight: 58, gap: 12, paddingHorizontal: 14, paddingVertical: 10, borderRadius: 17, borderColor: colors.spinWinScreen.buyBorder, borderWidth: 1, backgroundColor: colors.spinWinScreen.buySurface },
  rulesCard: { flexDirection: "row", alignItems: "center", minHeight: 60, gap: 11, paddingHorizontal: 13, paddingVertical: 10, borderRadius: 17, borderColor: colors.spinWinScreen.rulesBorder, borderWidth: 1, backgroundColor: colors.white },
  disclosure: { color: colors.textMuted, fontSize: 9, fontWeight: "800", letterSpacing: 0.7, textAlign: "center" },
  inlineError: { minHeight: 45, flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 10, borderRadius: 13, borderColor: colors.errorBorder, borderWidth: 1, backgroundColor: colors.errorSurface },
  inlineErrorText: { flex: 1, color: colors.error, fontSize: 12, lineHeight: 17 },
  stateCard: { minHeight: 160, alignItems: "center", justifyContent: "center", gap: 12, padding: 20, borderRadius: 20, backgroundColor: colors.white },
  stateTitle: { color: colors.textPrimary, fontSize: 15, fontWeight: "800", textAlign: "center" },
  secondaryAction: { minHeight: sizes.button.minHeight, alignItems:"center", justifyContent:"center", borderRadius: 13, borderWidth: 1, borderColor: colors.primaryButton, paddingHorizontal: 20 },
  secondaryActionText: { color: colors.primaryButton, fontWeight:"800" },
  modalRoot: { flex: 1, backgroundColor: colors.spinWinScreen.modalScrim, justifyContent: "center", alignItems: "center", padding: 18 },
  modal: { width: "100%", maxWidth: 430, maxHeight: "92%", borderRadius: 27, backgroundColor: colors.spinWinScreen.modalSurface, borderWidth: 1, borderColor: colors.spinWinScreen.modalBorder, alignItems: "center", paddingHorizontal: 24, paddingTop: 24, paddingBottom: 18, gap: 13, shadowColor: colors.spinWinScreen.modalShadow, shadowOpacity: .46, shadowRadius: 20, shadowOffset: { width: 0, height: 10 }, elevation: 8 },
  modalContent: { alignItems: "center", gap: 13, paddingTop: 18, paddingBottom: 4 },
  close: { position: "absolute", top: 10, right: 10, minWidth: 44, minHeight: 44, alignItems: "center", justifyContent: "center", zIndex: 2 },
  resultArt: { height: 100, justifyContent: "center", alignItems: "center" },
  noWinArt: { height: 80 },
  resultTitle: { color: colors.spinWinScreen.resultTitle, textAlign: "center", fontSize: 31, fontWeight: "900", letterSpacing: 0.7 },
  resultAmountText: { color: colors.spinWinScreen.celebrationGold, fontSize: 28, fontWeight: "900", textAlign: "center" },
  resultCopy: { color: colors.spinWinScreen.resultBody, fontSize: 15, lineHeight: 21, textAlign: "center", fontWeight: "600" },
  resultBalanceBox: { minHeight: 53, width: "100%", flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 7, borderWidth: 1, borderColor: colors.spinWinScreen.resultBalanceBorder, borderRadius: 15, backgroundColor: colors.spinWinScreen.resultBalanceSurface, paddingHorizontal: 10 },
  resultBalance: { color: colors.spinWinScreen.resultBalanceText, fontSize: 12, textAlign: "center", fontWeight: "700", flexShrink: 1 },
  modalPrimary: { minHeight: 54, borderRadius: 21, width: "100%", backgroundColor: colors.spinWinScreen.primaryAction, alignItems: "center", justifyContent: "center" },
  modalSecondary: { minHeight: 44, alignItems: "center", justifyContent: "center" },
  modalSecondaryText: { color: colors.spinWinScreen.resultBalanceText, fontSize: 13, fontWeight: "800" },
});
