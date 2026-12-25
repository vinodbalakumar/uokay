import React, { useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import type { AuthSession } from "@uokay/contracts";
import { LocalizedText as Text } from "./localization";
import { colors } from "./theme";
import { affirmQaCallRecording, getCallRecordingReadiness, withdrawQaCallRecording, type CallRecordingReadiness } from "./services/api";

/**
 * Only server-confirmed state can show a recording badge. Legacy responses, failed checks,
 * and the disabled feature render nothing. This is not an opt-in and never starts capture.
 * The affirmative inline action is offered only after the server proves readiness.
 */
export function CallRecordingInlineStatus({ session, callId }: { session: AuthSession; callId: string }) {
  const [status, setStatus] = useState<CallRecordingReadiness["qaRecording"]>();
  const [unconfirmed, setUnconfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const sessionRef = useRef(session);
  sessionRef.current = session;
  useEffect(() => {
    let current = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let last: CallRecordingReadiness["qaRecording"];
    setStatus(undefined);
    setUnconfirmed(false); setError(""); setBusy(false);
    const refresh = () => {
      void getCallRecordingReadiness(sessionRef.current, callId).then(response => {
        if (!current) return;
        const state = response.qaRecording;
        // A legacy or malformed response is not proof that an active recorder stopped.
        if (last?.ready && ["RECORDING", "STARTING", "STOPPING"].includes(last.state) && !state) {
          setUnconfirmed(true); timer = setTimeout(refresh, 2000); return;
        }
        last = state;
        setStatus(state); setUnconfirmed(false);
        if (state?.ready) timer = setTimeout(refresh, 2000);
      }).catch(() => {
        // Don't turn a confirmed recording into a falsely displayed OFF state after a network error.
        if (!current) return;
        if (last?.ready && ["RECORDING", "STARTING", "STOPPING"].includes(last.state)) {
          setUnconfirmed(true); timer = setTimeout(refresh, 2000);
        } else setStatus(undefined);
      });
    };
    refresh();
    return () => { current = false; if (timer) clearTimeout(timer); };
  }, [session.user.id, callId]);
  if (!status?.ready) return null;
  const canAffirm = status.canOffer === true && !!status.consentVersion && !!status.purpose;
  const displayed = ["RECORDING", "STARTING", "STOPPING"].includes(status.state);
  if (!displayed && !canAffirm && !status.canWithdraw) return null;
  async function accept() {
    if (!canAffirm || !status?.consentVersion || !status.purpose || busy) return;
    setBusy(true); setError("");
    try { await affirmQaCallRecording(sessionRef.current, callId, status.consentVersion, status.purpose); }
    catch { setError("Recording consent not confirmed."); }
    finally { setBusy(false); }
  }
  async function withdraw() {
    if (!status?.canWithdraw || busy) return;
    setBusy(true); setError("");
    try { await withdrawQaCallRecording(sessionRef.current, callId); }
    catch { setError("Recording stop not confirmed. Try again."); }
    finally { setBusy(false); }
  }
  const label = unconfirmed ? "Recording status unconfirmed" : status.state === "RECORDING" ? "Audio recording" : status.state === "STARTING" ? "Preparing audio recording" : "Stopping audio recording";
  return <View style={[styles.badge, unconfirmed && styles.warning]}>
    {displayed ? <View style={styles.row} accessibilityRole="text" accessibilityLabel={label}>
      <View style={[styles.dot, unconfirmed && styles.warningDot]} /><Text style={styles.label}>{label}</Text>
    </View> : null}
    {canAffirm ? <><Text style={styles.label}>{status.purpose}</Text><Pressable accessibilityRole="button" disabled={busy} style={styles.action} onPress={() => void accept()}><Text style={styles.label}>Allow audio recording for this call</Text></Pressable><Text style={styles.label}>You can continue this call without recording.</Text></> : null}
    {status.canWithdraw ? <Pressable accessibilityRole="button" disabled={busy} style={styles.action} onPress={() => void withdraw()}><Text style={styles.label}>Withdraw recording consent</Text></Pressable> : null}
    {error ? <Text accessibilityRole="alert" style={styles.label}>{error}</Text> : null}
  </View>;
}
const styles = StyleSheet.create({
  badge: { position: "absolute", top: 12, left: 12, zIndex: 2, maxWidth: "85%", gap: 6, borderRadius: 14, backgroundColor: colors.successSurface, paddingHorizontal: 10, paddingVertical: 6 },
  row: { flexDirection: "row", alignItems: "center", gap: 6 },
  action: { minHeight: 48, justifyContent: "center", paddingHorizontal: 8 },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.success },
  warning: { backgroundColor: colors.busySurface },
  warningDot: { backgroundColor: colors.warning },
  label: { fontSize: 12, fontWeight: "600", color: colors.textPrimary },
});
