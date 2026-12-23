import { Ionicons } from "@expo/vector-icons";
import type { AuthSession, CreatorApplicationView, CreatorLiveStartResult, CallMode } from "@uokay/contracts";
import React, { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Alert, StyleSheet, View } from "react-native";
import { LocalizedPressable as Pressable, LocalizedText as Text, LocalizedTextInput as TextInput } from "./localization";
import { ApiRequestError, createLiveRoom, getCreatorApplication, startCreatorLive, submitCreatorApplication, withdrawCreatorApplication } from "./services/api";
import { colors, sizes } from "./theme";

export function CreatorApplicationPanel({ session, onLiveStarted }: { session: AuthSession; onLiveStarted: (live: CreatorLiveStartResult) => void }) {
  const [application, setApplication] = useState<CreatorApplicationView | null>(null);
  const [displayName, setDisplayName] = useState("");
  const [introduction, setIntroduction] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [liveTitle, setLiveTitle] = useState("");
  const [liveLanguage, setLiveLanguage] = useState("");

  const refresh = useCallback(async () => {
    setLoading(true);
    try { setApplication(await getCreatorApplication(session)); setError(""); }
    catch (cause) { setError(cause instanceof ApiRequestError ? cause.message : "Could not load your creator application."); }
    finally { setLoading(false); }
  }, [session]);

  useEffect(() => { void refresh(); }, [refresh]);

  async function submit() {
    setBusy(true); setError(""); setNotice("");
    try {
      const next = await submitCreatorApplication(session, { displayName: displayName.trim(), introduction: introduction.trim() });
      setApplication(next); setNotice("Your local creator application was submitted.");
    } catch (cause) { setError(cause instanceof ApiRequestError ? cause.message : "Could not submit your application."); }
    finally { setBusy(false); }
  }

  function confirmWithdraw() {
    Alert.alert("Withdraw host application?", "The pending application will be withdrawn. You can apply again later.", [
      { text: "Keep application", style: "cancel" },
      { text: "Withdraw", style: "destructive", onPress: () => void withdraw() },
    ]);
  }

  async function withdraw() {
    setBusy(true); setError(""); setNotice("");
    try { setApplication(await withdrawCreatorApplication(session)); setNotice("Your application was withdrawn."); }
    catch (cause) { setError(cause instanceof ApiRequestError ? cause.message : "Could not withdraw your application."); }
    finally { setBusy(false); }
  }

  async function startLive(mediaMode: CallMode) {
    setBusy(true); setError(""); setNotice("");
    try {
      const live = await startCreatorLive(session, { title: liveTitle.trim(), language: liveLanguage.trim(), mediaMode });
      onLiveStarted(live);
    } catch (cause) { setError(cause instanceof ApiRequestError ? cause.message : "Could not start the local creator broadcast."); }
    finally { setBusy(false); }
  }

  async function startRadioRoom() {
    setBusy(true); setError(""); setNotice("");
    try {
      const room = await createLiveRoom(session, { title: liveTitle.trim(), language: liveLanguage.trim(), category: "RADIO" });
      onLiveStarted({ room, mediaMode: "AUDIO" });
    } catch (cause) { setError(cause instanceof ApiRequestError ? cause.message : "Public Live Audio is unavailable until media readiness is verified."); }
    finally { setBusy(false); }
  }

  const canApply = !application || application.status === "REJECTED" || application.status === "WITHDRAWN";
  return <View style={styles.card}>
    <View style={styles.heading}><View style={styles.icon}><Ionicons name="mic-outline" size={20} color={colors.accent} /></View><View style={{ flex: 1 }}><Text style={styles.title}>Creator & host</Text><Text style={styles.caption}>{application?.qaTemporary ? "TIME-BOUNDED QA ACCESS" : "LOCAL APPLICATION - NO KYC"}</Text></View>{loading ? <ActivityIndicator size="small" color={colors.primaryButton} /> : application ? <Text style={[styles.status, application.status === "APPROVED" && styles.approved]}>{application.qaTemporary ? "TEMPORARY QA" : application.status}</Text> : null}</View>
    <Text style={styles.note}>Share why you’d like to host conversations. This local workflow does not verify identity. Do not submit identity or banking documents.</Text>
    {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
    {notice ? <Text style={styles.notice}>{notice}</Text> : null}
    {application && !canApply ? <View style={styles.application}><Text style={styles.name}>{application.displayName}</Text><Text style={styles.introduction}>{application.introduction}</Text><Text style={styles.updated}>Status updated {new Date(application.updatedAt).toLocaleDateString()}</Text>{application.status === "PENDING" ? <Action label="Withdraw application" icon="close-circle-outline" disabled={busy} onPress={confirmWithdraw} /> : application.status === "APPROVED" ? <>
      <Text style={styles.note}>{application.qaTemporary ? `Temporary QA creator access expires ${application.qaAccessExpiresAt ? new Date(application.qaAccessExpiresAt).toLocaleString() : "automatically"}. It is not an identity badge. ` : "Creator approval is not identity verification. "}Standard broadcasts use the configured local media service; public RJ Audio starts only when the API confirms public media readiness. No recording, payments, gifts, or payouts.</Text>
      <Input label="Live title" value={liveTitle} onChangeText={setLiveTitle} placeholder="Name this live session" maxLength={100} />
      <Input label="Language" value={liveLanguage} onChangeText={setLiveLanguage} placeholder="English" maxLength={32} />
      <View style={styles.liveActions}>
        <Action label="Start free RJ audio" icon="radio-outline" disabled={busy || loading || liveTitle.trim().length < 3 || liveLanguage.trim().length < 2} onPress={() => void startRadioRoom()} />
        <Action label="Start audio live" icon="mic-outline" disabled={busy || loading || liveTitle.trim().length < 3 || liveLanguage.trim().length < 2} onPress={() => void startLive("AUDIO")} />
        <Action label="Start video live" icon="videocam-outline" variant="video" disabled={busy || loading || liveTitle.trim().length < 3 || liveLanguage.trim().length < 2} onPress={() => void startLive("VIDEO")} />
      </View>
    </> : null}</View> : null}
    {canApply ? <>
      {application?.status === "REJECTED" ? <Text style={styles.note}>You can update your introduction and submit again.</Text> : null}
      <Input label="Host name" value={displayName} onChangeText={setDisplayName} placeholder="How listeners will know you" maxLength={80} />
      <Input label="Introduction (20–500 characters)" value={introduction} onChangeText={setIntroduction} placeholder="What kind of conversations would you host?" multiline maxLength={500} />
      <Action label={busy ? "Submitting…" : "Apply to host"} icon="paper-plane-outline" disabled={loading || busy || displayName.trim().length < 2 || introduction.trim().length < 20} onPress={() => void submit()} />
    </> : null}
  </View>;
}

function Input({ label, value, onChangeText, placeholder, multiline = false, maxLength }: { label: string; value: string; onChangeText: (value: string) => void; placeholder: string; multiline?: boolean; maxLength: number }) {
  return <View style={styles.field}><Text style={styles.label}>{label}</Text><TextInput accessibilityLabel={label} value={value} onChangeText={onChangeText} placeholder={placeholder} placeholderTextColor={colors.textMuted} maxLength={maxLength} multiline={multiline} autoCapitalize="sentences" style={[styles.input, multiline && styles.multiline]} /></View>;
}

function Action({ label, icon, disabled, onPress, variant = "primary" }: { label: string; icon: keyof typeof Ionicons.glyphMap; disabled: boolean; onPress: () => void; variant?: "primary" | "video" }) {
  return <Pressable accessibilityRole="button" accessibilityState={{ disabled }} disabled={disabled} onPress={onPress} style={[styles.action, variant === "video" && styles.videoAction, disabled && styles.disabled]}><Ionicons name={icon} size={16} color={disabled ? colors.textMuted : colors.white} /><Text style={[styles.actionText, disabled && styles.actionTextDisabled]}>{label}</Text></Pressable>;
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: 18, padding: 14, gap: 10 },
  heading: { flexDirection: "row", alignItems: "center", gap: 10 },
  icon: { width: 36, height: 36, borderRadius: 12, backgroundColor: colors.pinkSurface, alignItems: "center", justifyContent: "center" },
  title: { color: colors.textPrimary, fontSize: 15, fontWeight: "800" },
  caption: { color: colors.textMuted, fontSize: 9, fontWeight: "700", marginTop: 2 },
  status: { color: colors.warning, fontSize: 9, fontWeight: "900" },
  approved: { color: colors.success },
  note: { color: colors.textMuted, fontSize: 10, lineHeight: 15 },
  error: { color: colors.error, fontSize: 11 },
  notice: { color: colors.primaryButton, fontSize: 11, fontWeight: "700" },
  application: { borderTopWidth: 1, borderColor: colors.border, paddingTop: 10, gap: 8 },
  name: { color: colors.textPrimary, fontSize: 13, fontWeight: "800" },
  introduction: { color: colors.textSecondary, fontSize: 11, lineHeight: 16 },
  updated: { color: colors.textMuted, fontSize: 9 },
  field: { gap: 5 },
  label: { color: colors.textSecondary, fontSize: 10, fontWeight: "700" },
  input: { minHeight: 42, borderWidth: 1, borderColor: colors.border, borderRadius: 11, paddingHorizontal: 11, paddingVertical: 8, color: colors.textPrimary, backgroundColor: colors.white, fontSize: 12 },
  multiline: { minHeight: 82, textAlignVertical: "top" },
  action: { minHeight: sizes.button.minHeight, alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: 7, borderRadius: 12, backgroundColor: colors.primary, paddingHorizontal: 14, paddingVertical: 9 },
  actionText: { color: colors.white, fontSize: 12, fontWeight: "800" },
  liveActions: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  videoAction: { backgroundColor: colors.secondary },
  actionTextDisabled: { color: colors.textSecondary },
  disabled: { backgroundColor: colors.blueSurface, borderWidth: 1, borderColor: colors.inputBorder },
});
