import { Ionicons } from "@expo/vector-icons";
import type { CallFeedback, CallFeedbackTag, CallSession } from "@uokay/contracts";
import React, { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, View } from "react-native";
import type { AuthSession } from "@uokay/contracts";
import { LocalizedPressable as Pressable, LocalizedText as Text, LocalizedTextInput as TextInput } from "./localization";
import { ProfileAvatar } from "./ProfileAvatar";
import { formatCallDuration } from "./call-feedback";
import { getCallFeedback, submitCallFeedback } from "./services/api";
import { colors } from "./theme";

const TAGS: { value: CallFeedbackTag; label: string; positive?: boolean }[] = [
  { value: "FRIENDLY", label: "Friendly", positive: true },
  { value: "FUN", label: "Fun", positive: true },
  { value: "POLITE", label: "Polite", positive: true },
  { value: "GOOD_TALK", label: "Good Talk", positive: true },
  { value: "WOULD_CALL_AGAIN", label: "Would Call Again", positive: true },
  { value: "AUDIO_ISSUES", label: "Audio Issues" },
  { value: "VIDEO_ISSUES", label: "Video Issues" },
  { value: "CALL_DROPPED", label: "Call Dropped" },
  { value: "UNEXPECTED_BEHAVIOR", label: "Unexpected Behavior" },
  { value: "SAFETY_CONCERN", label: "Safety Concern" },
];

export function CallFeedbackScreen({ session, call, onDone, onReport, onBlock }: {
  session: AuthSession;
  call: CallSession;
  onDone: () => void;
  onReport?: () => void;
  onBlock?: () => void;
}) {
  const [showSummary, setShowSummary] = useState(true);
  const [rating, setRating] = useState(5);
  const [selected, setSelected] = useState<CallFeedbackTag[]>([]);
  const [privateComment, setPrivateComment] = useState("");
  const [saved, setSaved] = useState<CallFeedback | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true); setError("");
    try { setSaved(await getCallFeedback(session, call.id)); }
    catch { setError("We couldn't check whether you already rated this call."); }
    finally { setLoading(false); }
  }, [session, call.id]);

  useEffect(() => { void load(); }, [load]);

  const toggleTag = (tag: CallFeedbackTag) => {
    setSelected(current => current.includes(tag)
      ? current.filter(value => value !== tag)
      : current.length < 6 ? [...current, tag] : current);
  };

  const submit = async () => {
    setSaving(true); setError("");
    try { setSaved(await submitCallFeedback(session, call.id, { rating, tags: selected, privateComment: privateComment.trim() || undefined })); }
    catch { setError("Your rating wasn't saved. Check your connection and try again."); }
    finally { setSaving(false); }
  };
  const duration = formatCallDuration(call.startedAt, call.endedAt);

  return <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
    <Pressable testID="call-feedback-recents" accessibilityRole="button" onPress={onDone} style={styles.back}>
      <Ionicons name="chevron-back" size={22} color={colors.primary} />
      <Text style={styles.backText}>Recents</Text>
    </Pressable>
    {loading ? <ActivityIndicator color={colors.primary} style={styles.loader} /> : saved ? <View style={styles.savedCard}>
      <Ionicons name="checkmark-circle" size={34} color={colors.success} />
      <Text style={styles.savedTitle}>Thanks for your feedback</Text>
      <Text style={styles.muted}>You rated this call {saved.rating} out of 5. Your response is saved.</Text>
      <Pressable accessibilityRole="button" onPress={onDone} style={styles.submit}><Text style={styles.submitText}>Done</Text></Pressable>
    </View> : showSummary ? <View style={styles.summary}>
      <Text style={styles.eyebrow}>CALL COMPLETE</Text>
      <ProfileAvatar imageUri={call.participant?.avatarUrl} fallbackImageUri={call.participant?.defaultAvatar?.assetKey} displayName={call.participant?.nickname} gender={call.participant?.gender} size={84} />
      <Text style={styles.summaryTitle}>Nice talking with {call.participant?.nickname ?? "this person"}</Text>
      <View style={styles.durationRow}><Ionicons name="time-outline" size={19} color={colors.primary} /><Text style={styles.duration}>{duration}</Text><Text style={styles.muted}>call duration</Text></View>
      <Text style={styles.muted}>Thanks for making time to connect.</Text>
      <Pressable accessibilityRole="button" onPress={() => setShowSummary(false)} style={styles.submit}><Text style={styles.submitText}>Continue</Text></Pressable>
      <Pressable testID="call-feedback-summary-skip" accessibilityRole="button" onPress={onDone} style={styles.skip}><Text style={styles.skipText}>Skip feedback</Text></Pressable>
    </View> : <>
      <Text style={styles.eyebrow}>CALL FEEDBACK</Text>
      <Text style={styles.title}>How was your call with</Text>
      <Text style={styles.person}>{call.participant?.nickname ?? "this person"}?</Text>
      <View accessibilityLabel={`Rating ${rating} out of 5`} style={styles.stars}>
        {[1, 2, 3, 4, 5].map(value => <Pressable key={value} accessibilityRole="button" accessibilityLabel={`${value} star${value === 1 ? "" : "s"}`} accessibilityState={{ selected: rating === value }} onPress={() => setRating(value)} hitSlop={7}>
          <Ionicons name={value <= rating ? "star" : "star-outline"} size={34} color={value <= rating ? colors.coins : colors.textMuted} />
        </Pressable>)}
      </View>
      <Text style={styles.muted}>Choose any that describe your experience</Text>
      <View style={styles.tags}>{TAGS.map(tag => {
        const active = selected.includes(tag.value);
        return <Pressable key={tag.value} accessibilityRole="checkbox" accessibilityState={{ checked: active }} onPress={() => toggleTag(tag.value)} style={[styles.tag, active && styles.tagActive, active && !tag.positive && styles.tagIssue]}>
          <Text style={[styles.tagText, active && styles.tagTextActive]}>{tag.label}</Text>
        </Pressable>;
      })}</View>
      <TextInput
        accessibilityLabel="Private feedback for UOkay"
        value={privateComment}
        onChangeText={setPrivateComment}
        placeholder="Optional note for UOkay (up to 500 characters)"
        multiline
        maxLength={500}
        textAlignVertical="top"
        style={styles.comment}
      />
      <Text style={styles.privacy}>This note is sent privately to UOkay and is not shown to the other participant.</Text>
      {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
      <View style={styles.actions}>
        <Pressable testID="call-feedback-submit" accessibilityRole="button" accessibilityState={{ disabled: saving, busy: saving }} disabled={saving} onPress={() => void submit()} style={[styles.submit, styles.flexAction, saving && styles.disabled]}>
          {saving ? <ActivityIndicator color={colors.white} /> : <Text style={styles.submitText}>Submit</Text>}
        </Pressable>
        <Pressable testID="call-feedback-skip" accessibilityRole="button" onPress={onDone} accessibilityState={{ disabled: saving }} disabled={saving} style={[styles.skipButton, saving && styles.disabled]}><Text style={styles.skipText}>Skip</Text></Pressable>
      </View>
      {(onReport || onBlock) ? <View style={styles.safetyActions}>
        {onReport ? <Pressable testID="call-feedback-report" accessibilityRole="button" onPress={onReport} style={styles.safetyButton}><Ionicons name="flag-outline" size={18} color={colors.primaryPressed} /><Text style={styles.safetyText}>Report</Text></Pressable> : null}
        {onBlock ? <Pressable testID="call-feedback-block" accessibilityRole="button" onPress={onBlock} style={[styles.safetyButton, styles.blockButton]}><Ionicons name="ban-outline" size={18} color={colors.error} /><Text style={[styles.safetyText, styles.blockText]}>Block</Text></Pressable> : null}
      </View> : null}
    </>}
  </ScrollView>;
}

const styles = StyleSheet.create({
  page: { width: "100%", maxWidth: 520, alignSelf: "center", flexGrow: 1, alignItems: "center", paddingHorizontal: 22, paddingTop: 12, paddingBottom: 28, backgroundColor: colors.background },
  back: { alignSelf: "flex-start", minHeight: 44, flexDirection: "row", alignItems: "center", gap: 4 },
  backText: { color: colors.primary, fontSize: 14, fontWeight: "700" },
  eyebrow: { marginTop: 18, color: colors.primary, fontSize: 11, fontWeight: "800", letterSpacing: 1.1 },
  title: { marginTop: 18, color: colors.textPrimary, fontSize: 22, lineHeight: 28, fontWeight: "800", textAlign: "center" },
  person: { color: colors.textPrimary, fontSize: 20, fontWeight: "800", textAlign: "center" },
  stars: { flexDirection: "row", gap: 10, marginTop: 22, marginBottom: 15 },
  muted: { color: colors.textSecondary, fontSize: 13, lineHeight: 19, textAlign: "center" },
  tags: { width: "100%", flexDirection: "row", justifyContent: "center", flexWrap: "wrap", gap: 9, marginTop: 20 },
  tag: { minHeight: 40, justifyContent: "center", paddingHorizontal: 14, borderRadius: 24, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.white },
  tagActive: { borderColor: colors.primary, backgroundColor: colors.pinkSurface },
  tagIssue: { borderColor: colors.secondary, backgroundColor: colors.blueSurface },
  tagText: { color: colors.textSecondary, fontSize: 12, fontWeight: "700" },
  tagTextActive: { color: colors.textPrimary },
  submit: { width: "100%", minHeight: 50, alignItems: "center", justifyContent: "center", marginTop: 26, borderRadius: 25, backgroundColor: colors.primaryButton },
  submitText: { color: colors.white, fontSize: 15, fontWeight: "800" },
  error: { alignSelf: "stretch", marginTop: 15, color: colors.error, fontSize: 13, textAlign: "center" },
  loader: { marginTop: 38 },
  savedCard: { width: "100%", alignItems: "center", gap: 12, marginTop: 34, padding: 22, borderRadius: 20, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.white },
  savedTitle: { color: colors.textPrimary, fontSize: 18, fontWeight: "800" },
  summary: { width: "100%", flex: 1, alignItems: "center", justifyContent: "center", gap: 16, paddingBottom: 18 },
  summaryTitle: { color: colors.textPrimary, fontSize: 22, lineHeight: 28, fontWeight: "800", textAlign: "center" },
  durationRow: { flexDirection: "row", alignItems: "center", gap: 7, paddingHorizontal: 15, paddingVertical: 10, borderRadius: 24, backgroundColor: colors.pinkSurface },
  duration: { color: colors.textPrimary, fontSize: 15, fontWeight: "800" },
  comment: { width: "100%", minHeight: 82, marginTop: 18, paddingHorizontal: 13, paddingVertical: 11, borderWidth: 1, borderColor: colors.inputBorder, borderRadius: 14, backgroundColor: colors.white, color: colors.textPrimary, fontSize: 14, lineHeight: 20 },
  privacy: { alignSelf: "stretch", marginTop: 6, color: colors.textMuted, fontSize: 11, lineHeight: 16, textAlign: "left" },
  actions: { width: "100%", flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 10, marginTop: 24 },
  flexAction: { flex: 1, width: "auto", minWidth: 112, marginTop: 0 },
  skip: { minHeight: 44, justifyContent: "center", paddingHorizontal: 18 },
  skipButton: { flex: 1, minWidth: 96, minHeight: 50, justifyContent: "center", alignItems: "center", paddingHorizontal: 16, borderRadius: 25, borderWidth: 1, borderColor: colors.pinkBorder, backgroundColor: colors.white },
  skipText: { color: colors.primaryPressed, fontSize: 14, fontWeight: "800" },
  safetyActions: { width: "100%", flexDirection: "row", flexWrap: "wrap", gap: 10, marginTop: 18, paddingTop: 14, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  safetyButton: { flex: 1, minWidth: 96, minHeight: 48, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 7, paddingHorizontal: 12, borderRadius: 22, borderWidth: 1, borderColor: colors.pinkBorder, backgroundColor: colors.pinkSurface },
  blockButton: { borderColor: colors.errorBorder, backgroundColor: colors.errorSurface },
  safetyText: { color: colors.primaryPressed, fontSize: 13, fontWeight: "800" },
  blockText: { color: colors.error },
  disabled: { opacity: 0.65 },
});
