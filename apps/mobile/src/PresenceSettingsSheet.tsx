import DateTimePicker, { type DateTimePickerEvent } from "@react-native-community/datetimepicker";
import { Ionicons } from "@expo/vector-icons";
import type { AuthenticatedUserProfile, PresencePreference, ProfileUpdate } from "@uokay/contracts";
import React, { useEffect, useState } from "react";
import { Modal, Platform, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { LocalizedText as Text } from "./localization";
import { presenceColor, presenceLabel, formatPresenceSchedule } from "./presence";
import { colors, shadows, typography } from "./theme";

type ScheduleField = "startDate" | "startTime" | "endDate" | "endTime";
type Props = {
  visible: boolean;
  profile: AuthenticatedUserProfile;
  saving: boolean;
  error?: string;
  onClose: () => void;
  onSave: (patch: Pick<ProfileUpdate, "presencePreference" | "presencePreferenceStartsAt" | "presencePreferenceExpiresAt">) => Promise<void>;
};

const DAY = 24 * 60 * 60 * 1000;

export function PresenceSettingsSheet({ visible, profile, saving, error, onClose, onSave }: Props) {
  const [customAway, setCustomAway] = useState(false);
  const [draftStart, setDraftStart] = useState(() => new Date());
  const [draftEnd, setDraftEnd] = useState(() => new Date(Date.now() + 2 * DAY));
  const [picker, setPicker] = useState<ScheduleField | null>(null);
  const [validationError, setValidationError] = useState("");
  const now = new Date();
  const maxDate = new Date(now.getTime() + 30 * DAY);

  useEffect(() => {
    if (!visible) return;
    const start = profile.presencePreferenceStartsAt ? new Date(profile.presencePreferenceStartsAt) : new Date();
    setDraftStart(start.getTime() > Date.now() ? start : new Date());
    const end = profile.presencePreferenceExpiresAt ? new Date(profile.presencePreferenceExpiresAt) : new Date(Date.now() + 2 * DAY);
    setDraftEnd(end.getTime() > Date.now() ? end : new Date(Date.now() + 2 * DAY));
    setCustomAway(false);
    setPicker(null);
    setValidationError("");
  }, [visible, profile.presencePreferenceStartsAt, profile.presencePreferenceExpiresAt]);

  const save = async (presencePreference: PresencePreference) => {
    setValidationError("");
    const result: Pick<ProfileUpdate, "presencePreference" | "presencePreferenceStartsAt" | "presencePreferenceExpiresAt"> = { presencePreference };
    if (presencePreference === "AWAY") {
      result.presencePreferenceStartsAt = new Date().toISOString();
      result.presencePreferenceExpiresAt = new Date(Date.now() + 2 * DAY).toISOString();
    }
    await onSave(result);
  };

  const saveCustomAway = async () => {
    const current = Date.now();
    if (draftStart.getTime() < current - 60_000 || draftStart.getTime() > current + 30 * DAY || draftEnd.getTime() <= draftStart.getTime() || draftEnd.getTime() > draftStart.getTime() + 30 * DAY) {
      setValidationError("Choose a start time from now and an end time after it, within 30 days.");
      return;
    }
    setValidationError("");
    await onSave({ presencePreference: "AWAY", presencePreferenceStartsAt: draftStart.toISOString(), presencePreferenceExpiresAt: draftEnd.toISOString() });
  };

  const changeDateTime = (event: DateTimePickerEvent, selected?: Date) => {
    if (Platform.OS === "android") setPicker(null);
    if (event.type !== "set" || !selected || !picker) return;
    const current = picker.startsWith("start") ? draftStart : draftEnd;
    const next = new Date(current);
    if (picker.endsWith("Date")) next.setFullYear(selected.getFullYear(), selected.getMonth(), selected.getDate());
    else next.setHours(selected.getHours(), selected.getMinutes(), 0, 0);
    if (picker.startsWith("start")) setDraftStart(next); else setDraftEnd(next);
  };

  const statusRows: Array<{ value: PresencePreference; title: string; detail: string; icon: keyof typeof Ionicons.glyphMap }> = [
    { value: "ONLINE", title: "Online", detail: "Available for enabled audio and video calls", icon: "checkmark-circle" },
    { value: "DO_NOT_DISTURB", title: "Do not disturb", detail: "Keep your profile, silence incoming calls", icon: "remove-circle" },
    { value: "OFFLINE", title: "Appear offline", detail: "Hide online presence and block incoming calls", icon: "ellipse" },
  ];

  return <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
    <View style={styles.scrim}>
      <Pressable accessibilityRole="button" accessibilityLabel="Close presence settings" onPress={onClose} style={StyleSheet.absoluteFill} />
      <View accessibilityViewIsModal style={styles.sheet}>
        <View style={styles.grabber} />
        <View style={styles.header}><View><Text style={styles.title}>Presence</Text><Text style={styles.subtitle}>Choose how people can reach you</Text></View><Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={onClose} style={styles.close}><Ionicons name="close" size={21} color={colors.textSecondary} /></Pressable></View>
        <View style={styles.current}><View style={[styles.currentDot, { backgroundColor: presenceColor(profile.presence) }]} /><View style={styles.currentCopy}><Text style={styles.currentLabel}>{presenceLabel(profile.presence)}</Text><Text style={styles.currentDetail}>{profile.presence === "BUSY" ? "You’re in a call" : profile.presence === "DO_NOT_DISTURB" ? "Incoming audio and video calls are blocked" : profile.presence === "OFFLINE" ? "You won’t appear available or receive calls" : profile.presence === "AWAY" ? "Calls are paused during your Away schedule" : "Your online status follows your availability"}</Text></View></View>
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.options}>
          {statusRows.map(option => <Pressable key={option.value} accessibilityRole="radio" accessibilityState={{ checked: profile.presencePreference === option.value, disabled: saving }} disabled={saving} onPress={() => void save(option.value)} style={[styles.option, profile.presencePreference === option.value && styles.optionSelected]}>
            <View style={[styles.optionIcon, { backgroundColor: `${presenceColor(option.value === "ONLINE" ? "AVAILABLE" : option.value === "OFFLINE" ? "OFFLINE" : "DO_NOT_DISTURB")}1A` }]}><Ionicons name={option.icon} size={21} color={presenceColor(option.value === "ONLINE" ? "AVAILABLE" : option.value === "OFFLINE" ? "OFFLINE" : "DO_NOT_DISTURB")} /></View><View style={styles.optionCopy}><Text style={styles.optionTitle}>{option.title}</Text><Text style={styles.optionDetail}>{option.detail}</Text></View>{profile.presencePreference === option.value ? <Ionicons name="checkmark-circle" size={20} color={presenceColor(option.value === "ONLINE" ? "AVAILABLE" : option.value === "OFFLINE" ? "OFFLINE" : "DO_NOT_DISTURB")} /> : null}
          </Pressable>)}
          <View style={[styles.awayCard, profile.presencePreference === "AWAY" && styles.optionSelected]}>
            <View style={styles.awayHeader}><View style={[styles.optionIcon, styles.awayIcon]}><Ionicons name="time" size={21} color={colors.presenceAway} /></View><View style={styles.optionCopy}><Text style={styles.optionTitle}>Away</Text><Text style={styles.optionDetail}>Pause incoming calls for a chosen period</Text></View>{profile.presencePreference === "AWAY" ? <View style={styles.awayActive}><Text style={styles.awayActiveText}>Active</Text></View> : null}</View>
            {!customAway ? <View style={styles.awayActions}><Pressable accessibilityRole="button" disabled={saving} onPress={() => void save("AWAY")} style={styles.awayPreset}><Text style={styles.awayPresetText}>Away for 2 days</Text></Pressable><Pressable accessibilityRole="button" disabled={saving} onPress={() => { setDraftStart(new Date()); setDraftEnd(new Date(Date.now() + 2 * DAY)); setCustomAway(true); }} style={styles.awayCustom}><Text style={styles.awayCustomText}>Set a time range</Text><Ionicons name="chevron-forward" size={16} color={colors.presenceAway} /></Pressable></View> : <>
              <View style={styles.timeRange}><Text style={styles.rangeLabel}>FROM</Text><View style={styles.rangeRow}><ScheduleButton icon="calendar-outline" value={formatDate(draftStart)} onPress={() => setPicker("startDate")} /><ScheduleButton icon="time-outline" value={formatTime(draftStart)} onPress={() => setPicker("startTime")} /></View><Text style={styles.rangeLabel}>UNTIL</Text><View style={styles.rangeRow}><ScheduleButton icon="calendar-outline" value={formatDate(draftEnd)} onPress={() => setPicker("endDate")} /><ScheduleButton icon="time-outline" value={formatTime(draftEnd)} onPress={() => setPicker("endTime")} /></View></View>
              {picker ? <View style={styles.picker}>{Platform.OS === "ios" ? <Text style={styles.pickerTitle}>{picker.startsWith("start") ? "Away starts" : "Away ends"} · {picker.endsWith("Date") ? "date" : "time"}</Text> : null}<DateTimePicker mode={picker.endsWith("Date") ? "date" : "time"} display={Platform.OS === "ios" ? "spinner" : "default"} value={picker.startsWith("start") ? draftStart : draftEnd} minimumDate={picker.endsWith("Date") ? now : undefined} maximumDate={picker.endsWith("Date") ? maxDate : undefined} onChange={changeDateTime} /></View> : null}
              <Text style={styles.scheduleHint}>Your status changes automatically at these local times. Max schedule: 30 days.</Text>
              {validationError ? <Text accessibilityRole="alert" style={styles.error}>{validationError}</Text> : null}
              {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
              <View style={styles.scheduleActions}><Pressable accessibilityRole="button" disabled={saving} onPress={() => { setCustomAway(false); setValidationError(""); }} style={styles.cancelRange}><Text style={styles.cancelText}>Cancel</Text></Pressable><Pressable accessibilityRole="button" accessibilityState={{ disabled: saving }} disabled={saving} onPress={() => void saveCustomAway()} style={[styles.saveRange, saving && styles.disabled]}><Text style={styles.saveText}>{saving ? "Saving…" : "Save Away schedule"}</Text></Pressable></View>
            </>}
            {!customAway && error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
          </View>
          {profile.presencePreference === "AWAY" && !customAway ? <Text style={styles.scheduleHint}>Current schedule: {formatPresenceSchedule(profile.presencePreferenceStartsAt) ?? "now"} to {formatPresenceSchedule(profile.presencePreferenceExpiresAt) ?? "in 2 days"}</Text> : null}
        </ScrollView>
        <Text style={styles.privacyNote}>Only Online members can receive new calls. Busy, Away, Do not disturb, Offline, and unknown status are not callable.</Text>
      </View>
    </View>
  </Modal>;
}

function ScheduleButton({ icon, value, onPress }: { icon: keyof typeof Ionicons.glyphMap; value: string; onPress: () => void }) {
  return <Pressable accessibilityRole="button" onPress={onPress} style={styles.scheduleButton}><Ionicons name={icon} size={16} color={colors.textSecondary} /><Text style={styles.scheduleValue}>{value}</Text></Pressable>;
}

function formatDate(value: Date) { return value.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }); }
function formatTime(value: Date) { return value.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" }); }

const styles = StyleSheet.create({
  scrim: { flex: 1, justifyContent: "flex-end", backgroundColor: colors.scrim },
  sheet: { maxHeight: "92%", paddingHorizontal: 18, paddingTop: 10, paddingBottom: 26, borderTopLeftRadius: 26, borderTopRightRadius: 26, backgroundColor: colors.background },
  grabber: { width: 38, height: 4, alignSelf: "center", marginBottom: 15, borderRadius: 3, backgroundColor: colors.border },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 15 },
  title: { color: colors.textPrimary, fontSize: 22, fontWeight: "800" },
  subtitle: { marginTop: 3, color: colors.textSecondary, fontSize: 13 },
  close: { width: 38, height: 38, alignItems: "center", justifyContent: "center", borderRadius: 20, backgroundColor: colors.white },
  current: { flexDirection: "row", alignItems: "center", gap: 11, marginBottom: 12, padding: 13, borderRadius: 15, backgroundColor: colors.white, ...shadows.card },
  currentDot: { width: 13, height: 13, borderRadius: 7 },
  currentCopy: { flex: 1, gap: 3 },
  currentLabel: { color: colors.textPrimary, ...typography.cardTitle },
  currentDetail: { color: colors.textSecondary, fontSize: 12, lineHeight: 17 },
  options: { gap: 8, paddingBottom: 12 },
  option: { minHeight: 68, flexDirection: "row", alignItems: "center", gap: 11, padding: 11, borderWidth: 1, borderColor: colors.border, borderRadius: 15, backgroundColor: colors.white },
  optionSelected: { borderColor: colors.primary, backgroundColor: colors.pinkSurface },
  optionIcon: { width: 40, height: 40, alignItems: "center", justifyContent: "center", borderRadius: 13 },
  optionCopy: { flex: 1, gap: 3 },
  optionTitle: { color: colors.textPrimary, fontSize: 15, fontWeight: "800" },
  optionDetail: { color: colors.textSecondary, fontSize: 11, lineHeight: 15 },
  awayCard: { gap: 10, padding: 11, borderWidth: 1, borderColor: colors.border, borderRadius: 15, backgroundColor: colors.white },
  awayHeader: { flexDirection: "row", alignItems: "center", gap: 11 },
  awayIcon: { backgroundColor: colors.busySurface },
  awayActive: { paddingHorizontal: 9, paddingVertical: 4, borderRadius: 20, backgroundColor: colors.busySurface },
  awayActiveText: { color: colors.presenceAway, fontSize: 10, fontWeight: "800" },
  awayActions: { flexDirection: "row", gap: 8, marginLeft: 51 },
  awayPreset: { minHeight: 38, alignItems: "center", justifyContent: "center", paddingHorizontal: 10, borderRadius: 11, backgroundColor: colors.primary },
  awayPresetText: { color: colors.white, fontSize: 11, fontWeight: "800" },
  awayCustom: { minHeight: 38, flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 3, borderRadius: 11, backgroundColor: colors.busySurface },
  awayCustomText: { color: colors.presenceAway, fontSize: 11, fontWeight: "800" },
  timeRange: { gap: 7, paddingTop: 2 },
  rangeLabel: { color: colors.textMuted, fontSize: 10, fontWeight: "800", letterSpacing: 0.8 },
  rangeRow: { flexDirection: "row", gap: 8, marginBottom: 4 },
  scheduleButton: { minHeight: 42, flex: 1, flexDirection: "row", alignItems: "center", gap: 7, paddingHorizontal: 9, borderWidth: 1, borderColor: colors.border, borderRadius: 11, backgroundColor: colors.background },
  scheduleValue: { flex: 1, color: colors.textPrimary, fontSize: 12, fontWeight: "700" },
  picker: { alignItems: "center", paddingVertical: 2 },
  pickerTitle: { color: colors.textSecondary, fontSize: 11, fontWeight: "700" },
  scheduleHint: { color: colors.textMuted, fontSize: 11, lineHeight: 16 },
  scheduleActions: { flexDirection: "row", justifyContent: "flex-end", gap: 8, paddingTop: 2 },
  cancelRange: { minHeight: 40, alignItems: "center", justifyContent: "center", paddingHorizontal: 14 },
  cancelText: { color: colors.textSecondary, fontSize: 13, fontWeight: "700" },
  saveRange: { minHeight: 42, alignItems: "center", justifyContent: "center", paddingHorizontal: 15, borderRadius: 12, backgroundColor: colors.primary },
  saveText: { color: colors.white, fontSize: 13, fontWeight: "800" },
  privacyNote: { paddingTop: 10, borderTopWidth: 1, borderTopColor: colors.border, color: colors.textSecondary, fontSize: 11, lineHeight: 16 },
  disabled: { opacity: 0.6 },
  error: { color: colors.error, fontSize: 12, lineHeight: 17 },
});
