import React, { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Switch, View } from "react-native";
import type { AuthSession } from "@uokay/contracts";
import { LocalizedText as Text } from "./localization";
import { getCallRecordingConsent, grantCallRecordingConsent, revokeCallRecordingConsent, type CallRecordingConsentStatus } from "./services/api";
import { colors, spacing } from "./theme";

export function CallRecordingConsentControl({ session, context }: { session: AuthSession; context: "onboarding" | "settings" }) {
  const [consent, setConsent] = useState<CallRecordingConsentStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [retryKey, setRetryKey] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    void getCallRecordingConsent(session).then((next) => {
      if (active) setConsent(next);
    }).catch(() => {
      if (active) {
        setConsent(null);
        setError("Recording consent could not be checked. No recording is enabled in this build.");
      }
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [retryKey, session]);

  async function update(enabled: boolean) {
    if (!consent || loading || saving) return;
    setSaving(true);
    setError("");
    try {
      const updated = enabled
        ? await grantCallRecordingConsent(session, consent)
        : await revokeCallRecordingConsent(session);
      setConsent(updated);
    } catch {
      setError(enabled
        ? "Your choice could not be confirmed. Recording remains unavailable in this build."
        : "Revocation could not be confirmed. Retry to update your saved choice. Recording remains unavailable in this build.");
    } finally {
      setSaving(false);
    }
  }

  return <View testID={`call-recording-consent-${context}`} style={styles.card}>
    <View style={styles.headingRow}>
      <View style={{ flex: 1 }}>
        <Text style={styles.title}>Optional audio recording consent</Text>
        <Text style={styles.optional}>Optional · separate from Terms and microphone access</Text>
      </View>
      {loading || saving ? <ActivityIndicator accessibilityLabel="Saving recording consent" color={colors.primaryButton} /> : <Switch
        testID={`call-recording-consent-switch-${context}`}
        accessibilityLabel="Allow audio call recording for moderation review"
        accessibilityHint="This optional setting can be turned off at any time in Settings. It does not enable recording by itself."
        value={consent?.enabled ?? false}
        disabled={!consent || loading || saving}
        onValueChange={(enabled) => void update(enabled)}
        trackColor={{ false: colors.inputBorder, true: colors.primary }}
        thumbColor={colors.white}
      />}
    </View>
    <Text style={styles.body}>{consent ? `Purpose (version ${consent.currentVersion}): ${consent.purpose}` : "Audio-only recordings may be retained for restricted safety and moderation review. Video and screen are not recorded, and live listening is not offered."}</Text>
    <Text style={styles.body}>This choice is optional and saved separately from Terms. It does not start recording. A call could only be recorded if both participants have current consent and protected recording infrastructure is available.</Text>
    <Text style={styles.status}>{consent?.enabled ? "Your optional consent is on. Turn it off here to revoke it." : consent ? "Off by default. No call is recorded from microphone permission alone." : "Consent status is unconfirmed. No recording is enabled in this build."}</Text>
    {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
    {error && !consent ? <Pressable accessibilityRole="button" onPress={() => setRetryKey((key) => key + 1)}><Text style={styles.retry}>Retry consent status</Text></Pressable> : null}
  </View>;
}

const styles = StyleSheet.create({
  card: { borderRadius: 18, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.white, padding: spacing.medium, gap: spacing.small },
  headingRow: { flexDirection: "row", alignItems: "center", gap: spacing.medium },
  title: { color: colors.textPrimary, fontSize: 15, fontWeight: "700" },
  optional: { color: colors.textSecondary, fontSize: 12, marginTop: 3 },
  body: { color: colors.textSecondary, fontSize: 13, lineHeight: 19 },
  status: { color: colors.textPrimary, fontSize: 12, fontWeight: "600" },
  error: { color: colors.error, fontSize: 12 },
  retry: { color: colors.primaryButton, fontSize: 13, fontWeight: "700", textDecorationLine: "underline" },
});
