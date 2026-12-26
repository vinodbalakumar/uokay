import { Ionicons } from "@expo/vector-icons";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { AccessibilityInfo, ActivityIndicator, Animated, AppState, Modal, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from "react-native";
import type { AuthSession, QaSpinStatus, SpinClaimReceipt, SpinClaimSource, SpinStatus } from "@uokay/contracts";
import { SPIN_ANIMATION_MS, SpinRewardWheel } from "./SpinRewardWheel";
import { SpinSponsoredBannerCard, useSpinSponsoredBanners } from "./SpinSponsoredBanner";
import { SpinGiftCoins } from "./SpinDecorations";
import { LocalizedText as Text } from "./localization";
import { SpinTopBar } from "./SpinTopBar";
import { getSpinLayoutMetrics } from "./spin-layout";
import { colors, sizes } from "./theme";
import * as SecureStore from "expo-secure-store";
import { executeQaSpinClaim, isQaSpinEmptyRejection, readQaSpinClaim } from "./qa-spin-claim";
import { claimQaTestSpin, getQaSpinStatus, getQaSpinVideoSource, checkQaSpinVideoAvailability, type QaSpinVideoSource } from "./services/api";
import { cancelQaVideo, completeQaVideo, qaAdsBuild, startQaVideoAttempt } from "./spin-qa-ad";
import { QaSpinVideoPlayer } from "./QaSpinVideoPlayer";
import { configuredQaWheelTarget, qaVideoAvailability, nextQaVideoPhase, nextSpinAction, qaSpinReadyCounts, qaVideoReadyMessage, type QaVideoEvent, type QaVideoPhase, type QaVideoMediaState } from "./spin-qa-state";

export type SpinStage = "intro" | "wheel" | "result";
type Props = {
  status: SpinStatus | null; receipt: SpinClaimReceipt | null; stage: SpinStage;
  loading: boolean; submitting: boolean; error: string; now: number;
  onStage: (stage: SpinStage) => void; onSpin: (source?: SpinClaimSource) => void;
  onAnimationComplete: () => void; onBack: () => void; onHistory: () => void;
  onRules: () => void; onRetry: () => void;
  onWatchAd?: () => void; adPlaying?: boolean; adMessage?: string;
  session?: AuthSession | null; onAddCoins?: () => void; pendingRegular?: boolean;
};

export function SpinWinScreen({ status, receipt, stage, loading, submitting, error, now, onStage, onSpin, onAnimationComplete, onBack, onHistory, onRules, onRetry, onWatchAd: externalWatchAd, adPlaying: externalPlaying = false, adMessage: externalMessage, session, onAddCoins, pendingRegular = false }: Props) {
  const { width, height, fontScale } = useWindowDimensions();
  const sponsoredBanners = useSpinSponsoredBanners(session);
  const layout = getSpinLayoutMetrics(width, height, fontScale);
  const cooldown = status?.nextSpinAt ? countdown(status.nextSpinAt, now) : null;
  const visibleReceipt = stage !== "intro" ? receipt : null;
  const configuredRewardIds = useMemo(() => visibleReceipt ? { id: visibleReceipt.id, rewardId: visibleReceipt.rewardId, credits: visibleReceipt.credits } : null, [visibleReceipt?.id, visibleReceipt?.rewardId, visibleReceipt?.credits]);
  const isRevealing = Boolean(receipt && stage === "wheel");
  const adSpins = status?.rewardedAd?.spinsAvailable ?? 0;
  const [nativeMessage, setNativeMessage] = useState("");
  const [videoCompletionNotice, setVideoCompletionNotice] = useState(false);
  const [videoSource, setVideoSource] = useState<QaSpinVideoSource | null>(null);
  const [videoAttempt, setVideoAttempt] = useState<string | null>(null);
  const [videoError, setVideoError] = useState("");
  const [qaStatus, setQaStatus] = useState<QaSpinStatus | null>(null);
  const [qaError, setQaError] = useState(false);
  const [qaMedia, setQaMedia] = useState<QaVideoMediaState>("checking");
  const qaMediaRef = useRef<QaVideoMediaState>("checking");
  const [qaClaimBusy, setQaClaimBusy] = useState(false);
  const [qaClaimError, setQaClaimError] = useState("");
  const [qaPending, setQaPending] = useState<boolean | null>(null);
  const [qaResult, setQaResult] = useState<QaSpinStatus["result"]>();
  const [qaAnimated, setQaAnimated] = useState(false);
  const qaClaimLock = useRef(false);
  const [videoPhase, setVideoPhase] = useState<QaVideoPhase>("idle");
  const phaseRef = useRef<QaVideoPhase>("idle");
  const attemptRef = useRef<{ id: string; session: AuthSession; release?: () => void } | null>(null);
  const preparing = useRef<AbortController | null>(null);
  const active = useRef(true);
  const account = useRef(session?.user.id);
  const qaRead = useRef(0);
  account.current = session?.user.id;
  useEffect(() => { active.current = true; return () => { active.current = false; }; }, []);

  function current(target: AuthSession) { return active.current && account.current === target.user.id; }
  function move(event: QaVideoEvent) {
    const next = nextQaVideoPhase(phaseRef.current, event);
    if (next === phaseRef.current) return false;
    phaseRef.current = next;
    if (active.current) setVideoPhase(next);
    return true;
  }
  function applyQa(next: QaSpinStatus) {
    ++qaRead.current; // invalidate status requests issued before this write
    setQaStatus(next); setQaError(false);
    if (!qaVideoReadyMessage(next, true, false)) setVideoCompletionNotice(false);
  }
  function updateMedia(state: QaVideoMediaState) {
    qaMediaRef.current = state;
    setQaMedia(state);
  }
  async function refreshQa(target: AuthSession, checkMedia = false) {
    const read = ++qaRead.current;
    try {
      const next = await getQaSpinStatus(target);
      if (!current(target) || qaRead.current !== read) return;
      setQaStatus(next); setQaError(false);
      if (!qaVideoReadyMessage(next, true, false)) setVideoCompletionNotice(false);
      // Status proves account entitlement and quota; the read-only metadata
      // proves that the exact owner-approved clip is actually available.
      if (next.testOnly === true && next.sampleViewsRemaining > 0 && (checkMedia || qaMediaRef.current !== "ready")) {
        updateMedia("checking");
        try {
          await checkQaSpinVideoAvailability(target);
          if (current(target) && qaRead.current === read) updateMedia("ready");
        } catch {
          if (current(target) && qaRead.current === read) updateMedia("unavailable");
        }
      }
    } catch {
      if (current(target) && qaRead.current === read) { setQaStatus(null); setQaError(true); updateMedia("unavailable"); }
    }
  }
  useEffect(() => {
    setQaStatus(null); setQaError(false); updateMedia("checking"); setQaPending(null); setQaClaimError(""); setQaResult(undefined); setQaAnimated(false);
    setVideoSource(null); setVideoAttempt(null); setVideoError(""); setNativeMessage(""); setVideoCompletionNotice(false);
    phaseRef.current = "idle"; setVideoPhase("idle");
    if (session && qaAdsBuild) {
      void refreshQa(session, true);
      void readQaSpinClaim(SecureStore, session.user.id).then(key => {
        if (current(session)) setQaPending(Boolean(key));
      }).catch(() => { if (current(session)) setQaClaimError("Could not check an earlier spin. Retry."); });
    }
    const refreshTimer = session && qaAdsBuild ? setInterval(() => { if (phaseRef.current === "idle" && AppState.currentState === "active") void refreshQa(session); }, 60_000) : undefined;
    const foregroundSubscription = session && qaAdsBuild ? AppState.addEventListener("change", state => { if (state === "active" && phaseRef.current === "idle") void refreshQa(session); }) : undefined;
    return () => {
      if (refreshTimer !== undefined) clearInterval(refreshTimer);
      foregroundSubscription?.remove();
      ++qaRead.current;
      preparing.current?.abort(); preparing.current = null;
      const previous = attemptRef.current;
      if (previous?.session.user.id === session?.user.id && previous) {
        attemptRef.current = null;
        previous.release?.();
        // The server also recovers abandoned attempts at the next explicit start.
        void cancelQaVideo(previous.session, previous.id).catch(() => undefined);
      }
    };
  }, [session?.user.id]);
  async function watchVideo() {
    if (!session || !qaAdsBuild || qaVideoAvailability(qaStatus, qaError, qaMediaRef.current) !== "ready" || qaClaimLock.current ||
        AppState.currentState !== "active" || !move("start")) return;
    const target = session;
    const controller = new AbortController();
    preparing.current = controller;
    const timeout = setTimeout(() => controller.abort(), 90_000);
    const appState = AppState.addEventListener("change", state => { if (state !== "active") controller.abort(); });
    let attemptId: string | undefined;
    setNativeMessage(""); setVideoCompletionNotice(false); setVideoError("");
    try {
      const attempt = await startQaVideoAttempt(target);
      attemptId = attempt.id;
      if (!current(target) || controller.signal.aborted) throw new Error("Video download was cancelled.");
      attemptRef.current = { id: attempt.id, session: target };
      // A media attempt is issued before fetching; iOS downloads through the
      // authenticated API and gets a verified temporary local asset, not a
      // bearer-protected network URI inside AVPlayer.
      const playback = await getQaSpinVideoSource(target, attempt.id, controller.signal);
      if (!current(target) || controller.signal.aborted || attemptRef.current?.id !== attempt.id || !move("started")) {
        playback.release();
        throw new Error("Video download was cancelled.");
      }
      attemptRef.current.release = playback.release;
      setVideoAttempt(attempt.id);
      setVideoSource(playback.source);
    } catch (cause) {
      if (attemptId) {
        if (attemptRef.current?.id === attemptId) { attemptRef.current.release?.(); attemptRef.current = null; }
        void cancelQaVideo(target, attemptId).catch(() => undefined);
      }
      if (current(target)) {
        move("startFailed");
        setNativeMessage(cause instanceof Error ? cause.message : "Video unavailable. Try again.");
        void refreshQa(target, true);
      }
    } finally {
      clearTimeout(timeout);
      appState.remove();
      if (preparing.current === controller) preparing.current = null;
    }
  }
  async function finishVideo(retry = false) {
    const attempt = attemptRef.current;
    if (!attempt || !current(attempt.session) || !move(retry ? "retryCompletion" : "ended")) return;
    setVideoError("");
    if (!retry) attempt.release?.(); // native playback ended; no local media needed to retry receipt
    try {
      const next = await completeQaVideo(attempt.session, attempt.id);
      if (current(attempt.session) && attemptRef.current?.id === attempt.id) {
        applyQa(next);
        attempt.release?.();
        attemptRef.current = null; setVideoSource(null); setVideoAttempt(null);
        move("settled");
        // Do not present another native modal while iOS dismisses the video.
        // The now-available spin and next video are both explicit user actions.
        setNativeMessage("");
        setVideoCompletionNotice(Boolean(qaVideoReadyMessage(next, true, false)));
        onRetry();
      }
    } catch (cause) {
      if (current(attempt.session) && attemptRef.current?.id === attempt.id) {
        move("completionFailed");
        setVideoError(cause instanceof Error ? cause.message : "Could not confirm the spin. Retry completion.");
      }
    }
  }
  async function cancelVideo(reason: "closed" | "error" | "background" = "closed") {
    const attempt = attemptRef.current;
    if (!attempt || !current(attempt.session) || !move("cancel")) return;
    setVideoCompletionNotice(false);
    attempt.release?.();
    attemptRef.current = null; setVideoSource(null); setVideoAttempt(null); setVideoError("");
    try { await cancelQaVideo(attempt.session, attempt.id); } catch { /* next explicit start supersedes any abandoned attempt */ }
    if (current(attempt.session)) {
      await refreshQa(attempt.session);
      move("settled");
      setNativeMessage(reason === "error" ? "Video could not play. Tap Watch Video to retry." : "Video closed. Your spin count is checked with the server.");
    }
  }
  const usePrivateQa = Boolean(qaAdsBuild && session && !externalWatchAd);
  const counts = qaSpinReadyCounts(qaStatus, Boolean(status?.eligible), adSpins, usePrivateQa);
  const qaRemaining = counts.qaRemaining;
  const qaCompleted = counts.qaCompleted;
  const adRemaining = usePrivateQa ? qaRemaining : status?.rewardedAd?.viewsRemaining ?? null;
  const adLimit = usePrivateQa ? 10 : status?.rewardedAd?.dailyLimit ?? 10;
  const readySpins = counts.totalReady;
  const privateVideoAvailability = qaVideoAvailability(qaStatus, qaError, qaMedia);
  const onWatchAd = usePrivateQa ? (privateVideoAvailability === "ready" ? () => void watchVideo() : undefined) : externalWatchAd;
  const adPlaying = externalPlaying || videoPhase === "starting";
  const adMessage = usePrivateQa ? nativeMessage || qaVideoReadyMessage(qaStatus, videoCompletionNotice,
    qaError || qaPending !== false || Boolean(qaClaimError) || qaClaimBusy || videoPhase !== "idle") : externalMessage;
  const adsEnabled = Boolean(onWatchAd && (usePrivateQa || status?.rewardedAd?.available));
  const videoDetail = usePrivateQa
    ? privateVideoAvailability === "checking" ? "Checking video availability…"
      : privateVideoAvailability === "limit" ? "Video view limit reached. Try again when views reset."
      : privateVideoAvailability === "unavailable" ? "Could not confirm video availability. Refresh to retry."
      : `${adRemaining} of ${adLimit} video views remaining (24 hours)`
    : adsEnabled && adRemaining !== null ? `${adRemaining} of ${adLimit} video views remaining (24 hours)`
      : "Video playback is unavailable right now.";
  const videoButtonLabel = adsEnabled ? "Watch Video" : usePrivateQa && privateVideoAvailability === "checking" ? "Checking…" : usePrivateQa && privateVideoAvailability === "limit" ? "Limit reached" : "Unavailable";
  const nextAction = nextSpinAction({pendingRegular, pendingQa: usePrivateQa && qaPending === true,
    qaKnown: usePrivateQa && qaStatus?.testOnly === true && qaPending !== null,
    dailyEligible: Boolean(status?.eligible), regularVideoSpins: adSpins, qaSpins: counts.qaSpins});
  const canSpin = pendingRegular || (!usePrivateQa || qaPending !== null ? nextAction !== null : Boolean(qaClaimError)) ||
    (usePrivateQa && qaPending === true && !qaStatus && qaError);
  const qaWheelTarget = configuredQaWheelTarget(qaResult,status);
  const qaAnimating = Boolean(qaResult && !qaAnimated);
  const busy = submitting || isRevealing || externalPlaying || videoPhase !== "idle" || loading || qaClaimBusy || qaAnimating;
  async function submitQaSpin() {
    if (!session || !usePrivateQa || !qaStatus?.testOnly || qaClaimLock.current ||
        (counts.qaSpins < 1 && qaPending !== true)) return;
    const target = session;
    qaClaimLock.current = true; setQaClaimBusy(true); setQaClaimError(""); setQaResult(undefined); setQaAnimated(false); setNativeMessage("");
    onStage("intro");
    try {
      const next = await executeQaSpinClaim(SecureStore,target.user.id,
        () => "qa-test-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2) + "-" + Math.random().toString(36).slice(2),
        key => claimQaTestSpin(target,key), result => result.testOnly === true && Boolean(result.result && ("segment" in result.result || result.result.awardIssued === false)));
      if (current(target)) { applyQa(next); setQaPending(false); setQaResult(next.result); }
    } catch (cause) {
      if (current(target)) {
        try { setQaPending(Boolean(await readQaSpinClaim(SecureStore,target.user.id))); }
        catch { setQaPending(null); }
        if (current(target)) {
          const exhausted = isQaSpinEmptyRejection(cause);
          if (exhausted) {
            // A definitive no-entitlement result invalidates the prior positive snapshot immediately.
            ++qaRead.current;
            setQaStatus(null); setVideoCompletionNotice(false); setQaPending(false);
          }
          setQaClaimError(exhausted ? "" : "Could not confirm the video spin. Retry.");
          void refreshQa(target);
        }
      }
    } finally { qaClaimLock.current = false; if (current(target)) setQaClaimBusy(false); }
  }
  function spinNext() {
    if (busy || qaClaimLock.current) return;
    setQaResult(undefined); setQaAnimated(false);
    if (nextAction === "retry-regular") onRetry();
    else if (usePrivateQa && qaPending === null && session) {
      const target=session;
      void readQaSpinClaim(SecureStore,target.user.id).then(key=>{
        if (current(target)) {setQaPending(Boolean(key)); setQaClaimError("");}
      }).catch(()=>{if(current(target))setQaClaimError("Could not check an earlier spin. Retry.");});
    } else if (usePrivateQa && qaPending === true && !qaStatus && session) void refreshQa(session);
    else if (nextAction === "qa-video") void submitQaSpin();
    else if (nextAction) onSpin(nextAction);
  }
  useEffect(() => {
    if (!qaResult || qaAnimated) return;
    if (!qaWheelTarget) { setQaAnimated(true); return; }
    const timer=setTimeout(()=>setQaAnimated(true),SPIN_ANIMATION_MS+650);
    return ()=>clearTimeout(timer);
  },[qaResult?.id,qaAnimated,qaWheelTarget?.rewardId]);
  const completeRef = useRef(onAnimationComplete);
  completeRef.current = onAnimationComplete;

  // The committed claim changes free eligibility immediately. Keep the SAME
  // mounted wheel through animation and result, even when eligibility is false.
  useEffect(() => {
    if (!receipt || stage !== "wheel") return;
    const timer = setTimeout(() => completeRef.current(), SPIN_ANIMATION_MS + 650);
    return () => clearTimeout(timer);
  }, [receipt?.id, stage]);

  return <ScrollView testID="spin-win-screen" contentContainerStyle={[styles.page, { paddingHorizontal: layout.horizontalPadding, gap: layout.contentGap + 4 }]} showsVerticalScrollIndicator={false} stickyHeaderIndices={[0]}>
    <View style={styles.stickyHeader}><SpinTopBar balance={status?.balance} onBack={onBack} onHistory={onHistory} onRules={onRules} close /></View>
    <View style={styles.hero}>
      <View style={styles.eyebrow}><Ionicons name="sparkles" color={colors.spinWinScreen.accentGold} size={15} /><Text style={styles.eyebrowText}>DAILY REWARDS</Text></View>
      <Text accessibilityRole="header" style={styles.title}>Spin &amp; Win</Text>
      <Text style={styles.subtitle}>A free spin may be available once per day.</Text>
    </View>
    {status && error ? <ErrorNotice message={error} onRetry={onRetry} /> : null}
    {loading && !status ? <View style={styles.stateCard}><ActivityIndicator color={colors.primaryButton} /><Text style={styles.stateTitle}>Checking your spin…</Text></View> : null}
    {!loading && !status && error ? <View style={styles.stateCard}><Text style={styles.stateTitle}>Spin rewards couldn’t load</Text><Text style={styles.subtitle}>{error}</Text><Pressable accessibilityRole="button" onPress={onRetry} style={styles.secondaryAction}><Text style={styles.secondaryActionText}>Try again</Text></Pressable></View> : null}
    {status ? <>
      <View style={styles.readyPill} accessible accessibilityLabel={readySpins + (usePrivateQa && qaRemaining === null ? " regular spins ready" : " spins ready")}><Ionicons name="sparkles" color={colors.primaryButton} size={15}/><Text style={styles.readyText}>{readySpins} {usePrivateQa && qaRemaining === null ? "REGULAR " : ""}{readySpins === 1 ? "SPIN" : "SPINS"} READY</Text></View>
      <View style={styles.summary}>
        <View style={styles.summaryColumn}><Text style={styles.summaryLabel}>FREE SPIN</Text><Text style={styles.summaryValue}>{status.eligible ? "1 available" : cooldown ?? "Unavailable"}</Text></View>
        <View style={styles.summaryDivider} />
        <View style={styles.summaryColumn}><Text style={styles.summaryLabel}>VIDEO SPINS</Text><Text style={styles.summaryValue}>{`${adSpins} available`}</Text></View>
      </View>
      {status.unavailableReason && status.unavailableReason !== "COOLDOWN" ? <Text accessibilityLiveRegion="polite" style={styles.hint}>
        {status.unavailableReason === "DAILY_BUDGET_REACHED"
          ? "Spin rewards are temporarily unavailable. Please try again later."
          : "Spin rewards are temporarily unavailable right now."}
      </Text> : null}
      {usePrivateQa ? <Text style={styles.hint}>{qaRemaining === null ? "Simulation spin availability is being checked." : `Private simulation spins: ${counts.qaSpins} available. They do not add UCoins.`}</Text> : null}
      {qaClaimError ? <Text accessibilityRole="alert" style={styles.hint}>{qaClaimError}</Text> : null}
      <View style={styles.wheelStage}>
        <SpinRewardWheel rewards={status.rewards} result={qaResult ? qaWheelTarget : configuredRewardIds} onAnimationComplete={qaResult ? () => setQaAnimated(true) : onAnimationComplete} maxSize={layout.wheelSize} />
        <Text style={styles.hint}>{qaResult ? "Private simulation only. No UCoins are added." : "All outcomes and actual chances are in Prizes & Rules."}</Text>
      </View>
      <Pressable testID="spin-primary-action" accessibilityRole="button" accessibilityState={{ disabled: !canSpin || busy }} disabled={!canSpin || busy} onPress={spinNext} style={[styles.primaryAction, (!canSpin || busy) && styles.disabledAction]}>
        {busy ? <ActivityIndicator color={colors.white} /> : <Ionicons name="sparkles" color={colors.white} size={23} />}
        <Text style={styles.primaryActionText}>{isRevealing || submitting || qaClaimBusy || qaAnimating ? "Spinning." : pendingRegular || qaPending === true || qaClaimError ? "RETRY SPIN" : usePrivateQa && qaPending === null ? "CHECKING SPINS" : canSpin ? "SPIN THE WHEEL" : cooldown ? "NO SPINS AVAILABLE" : "SPIN UNAVAILABLE"}</Text>
      </Pressable>
      <SpinSponsoredBannerCard banner={sponsoredBanners.find(banner => banner.placement === "ABOVE_VIDEO")} />
      <View style={styles.adCard}>
        <View style={styles.adIcon}><Ionicons name="play-circle" size={30} color={colors.spinWinScreen.playBlue} /></View>
        <View style={styles.adCopy}><Text style={styles.cardTitle}>Watch Video</Text><Text style={styles.cardDetail}>{videoDetail}</Text>{usePrivateQa && qaCompleted !== null ? <><Text style={styles.adProgressText}>Videos watched: {qaCompleted}/10</Text><View accessible accessibilityRole="progressbar" accessibilityLabel="Completed video views" accessibilityValue={{ min: 0, max: 10, now: qaCompleted }} style={styles.adProgressTrack}><View style={[styles.adProgressFill, { width: (qaCompleted * 10 + "%") as `${number}%` }]} /></View></> : null}</View>
        <Pressable accessibilityRole="button" accessibilityState={{ disabled: !adsEnabled || busy || (adRemaining === null || adRemaining <= 0) }} disabled={!adsEnabled || busy || (adRemaining === null || adRemaining <= 0)} onPress={onWatchAd} style={[styles.adButton, (!adsEnabled || busy || (adRemaining === null || adRemaining <= 0)) && styles.disabledAction]}>
          {adPlaying ? <ActivityIndicator color={colors.white} /> : <Text style={styles.adButtonText}>{videoButtonLabel}</Text>}
        </Pressable>
      </View>
      <SpinSponsoredBannerCard banner={sponsoredBanners.find(banner => banner.placement === "BELOW_VIDEO")} />
      {usePrivateQa && (privateVideoAvailability === "unavailable" || privateVideoAvailability === "limit") && session ? <Pressable testID="spin-video-retry" accessibilityRole="button" disabled={busy} onPress={() => void refreshQa(session, true)} style={styles.rulesCard}><Text style={styles.cardTitle}>Refresh video availability</Text></Pressable> : null}
      {adMessage ? <Text accessibilityLiveRegion="polite" style={styles.hint}>{adMessage}</Text> : null}
      {onAddCoins ? <Pressable accessibilityRole="button" disabled={busy} onPress={onAddCoins} style={styles.rulesCard}><Ionicons name="add-circle-outline" color={colors.primaryButton} size={23}/><View style={styles.adCopy}><Text style={styles.cardTitle}>Add UCoins</Text><Text style={styles.cardDetail}>Recharge is currently unavailable.</Text></View><Ionicons name="chevron-forward" color={colors.primaryButton} size={20}/></Pressable> : null}
      <Pressable accessibilityRole="button" onPress={onRules} style={styles.rulesCard}><Ionicons name="information-circle-outline" color={colors.primaryButton} size={23}/><View style={styles.adCopy}><Text style={styles.cardTitle}>Prizes &amp; Rules</Text><Text style={styles.cardDetail}>See reward chances, free spin timing and ad eligibility.</Text></View><Ionicons name="chevron-forward" color={colors.primaryButton} size={20}/></Pressable>
      <Text style={styles.disclosure}>UCOINS: NO CASH VALUE</Text><Text style={styles.disclosure}>DAILY SPINS ARE FREE</Text>
    </> : null}

    {videoSource && session && videoAttempt ? <QaSpinVideoPlayer key={videoAttempt} source={videoSource} saving={videoPhase === "completing" || videoPhase === "cancelling"} completionFailed={videoPhase === "completionFailed"} error={videoError} onComplete={()=>void finishVideo()} onRetryCompletion={()=>void finishVideo(true)} onCancel={reason=>void cancelVideo(reason)} />:null}
    {(stage === "result" && receipt || qaResult && qaAnimated) ? <SpinResultModal receipt={qaResult ? null : receipt} qaResult={qaResult} balance={status?.balance} readySpins={readySpins} dailyRemaining={status?.eligible ? 1 : 0} earnedRemaining={adSpins} simulationRemaining={usePrivateQa ? qaRemaining === null ? null : counts.qaSpins : undefined} adsEnabled={adsEnabled && adRemaining !== null && adRemaining > 0} onNext={() => { setQaResult(undefined); onStage("intro"); }} onClose={() => { setQaResult(undefined); onStage("intro"); }} onWatchAd={() => { setQaResult(undefined); onStage("intro"); onWatchAd?.(); }} onHistory={() => { setQaResult(undefined); onStage("intro"); onHistory(); }} /> : null}
  </ScrollView>;
}

function SpinResultModal({ receipt, qaResult, balance, readySpins, dailyRemaining, earnedRemaining, simulationRemaining, adsEnabled, onNext, onClose, onWatchAd, onHistory }: { receipt: SpinClaimReceipt | null; qaResult?: QaSpinStatus["result"]; balance?: number; readySpins: number; dailyRemaining: number; earnedRemaining: number; simulationRemaining?: number | null; adsEnabled: boolean; onNext: () => void; onClose: () => void; onWatchAd: () => void; onHistory: () => void }) {
  const won = Boolean(receipt && receipt.credits > 0);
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
        <Text accessibilityRole="header" style={styles.resultTitle}>{qaResult ? "Better Luck Next Time" : won ? "HOORAY!" : "Better Luck Next Time"}</Text>
        {qaResult ? <Text style={styles.resultAmountText}>No UCoins added</Text> : won && receipt ? <Text style={styles.resultAmountText}>{receipt.credits} UCoins</Text> : <Text style={styles.resultAmountText}>0 UCoins</Text>}
        <Text style={styles.resultCopy}>{qaResult ? "Private simulation only. Your balance is unchanged." : won ? "Your reward is already added to your UCoin balance." : "No reward this time. No UCoins were added."}</Text>
        {!qaResult && balance !== undefined ? <View style={styles.resultBalanceBox}><Ionicons name="checkmark-circle" size={19} color={colors.spinWinScreen.balanceGold}/><Text style={styles.resultBalance}>{won ? "Updated balance" : "Current balance"} · {balance.toLocaleString()} UCoins</Text></View> : null}
        <Text style={styles.resultCopy}>{qaResult ? "Simulation spin" : receipt?.source === "REWARDED_AD" ? "Earned video spin" : "Daily free spin"}</Text>
        <Text style={styles.resultCopy}>{readySpins} {readySpins === 1 ? "spin remaining" : "spins remaining"}</Text>
        <Text style={styles.resultCopy}>{dailyRemaining} free · {earnedRemaining} earned video{simulationRemaining == null ? "" : ` · ${simulationRemaining} simulation video`}</Text>
        <Pressable accessibilityRole="button" onPress={onNext} style={styles.modalPrimary}><Text style={styles.primaryActionText}>CONTINUE</Text></Pressable>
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
  stickyHeader: { backgroundColor: colors.background, paddingBottom: 3 },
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
  adButton: { backgroundColor: colors.spinWinScreen.celebrationBlue, borderRadius: 13, paddingHorizontal: 10, paddingVertical: 10, minHeight: 48, alignItems: "center", justifyContent: "center" },
  adButtonText: { color: colors.white, fontSize: 12, fontWeight: "800" },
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
