import { Ionicons } from "@expo/vector-icons";
import type { AuthSession } from "@uokay/contracts";
import React, { useState } from "react";
import { ActivityIndicator, Share, StyleSheet, View } from "react-native";
import { LocalizedPressable as Pressable, LocalizedText as Text } from "./localization";
import { ApiRequestError, deleteMyAccount, exportMyData } from "./services/api";
import { colors } from "./theme";

export function AccountPrivacy({ session, onDeleted }: { session: AuthSession; onDeleted: () => Promise<void> | void }) {
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [exportFallback, setExportFallback] = useState("");

  async function exportAccount() {
    setBusy(true); setError(""); setNotice(""); setExportFallback("");
    try {
      const exported = await exportMyData(session);
      const content = JSON.stringify(exported, null, 2);
      try {
        await Share.share({ title: "UOkay account data export", message: content });
        setNotice("Your data export is ready. Choose where to save it in the share sheet.");
      } catch {
        setExportFallback(content);
        setNotice("The share sheet is unavailable. Your export is shown below so you can copy it.");
      }
    } catch (cause) { setError(cause instanceof ApiRequestError ? cause.message : "Could not export your account data."); }
    finally { setBusy(false); }
  }

  async function deleteAccount() {
    setBusy(true); setError("");
    try { await deleteMyAccount(session); await onDeleted(); }
    catch (cause) { setError(cause instanceof ApiRequestError ? cause.message : "Could not delete your account."); }
    finally { setBusy(false); }
  }

  return <View style={styles.card}>
    <View style={styles.header}><View style={styles.icon}><Ionicons name="shield-checkmark-outline" size={19} color={colors.primaryButton} /></View><View style={{ flex: 1 }}><Text style={styles.title}>Privacy & account</Text><Text style={styles.caption}>YOUR DATA · SESSION CONTROL</Text></View></View>
    <Text style={styles.note}>Your export includes your phone number, date of birth, profile, and stored activity. Review it before choosing a share destination.</Text>
    {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
    {notice ? <Text style={styles.notice}>{notice}</Text> : null}
    {exportFallback ? <Text selectable style={styles.exportText}>{exportFallback}</Text> : null}
    <Action label="Export my data" icon="download-outline" disabled={busy} onPress={() => void exportAccount()} busy={busy} />
    {!confirmDelete ? <Action label="Delete account and data" icon="trash-outline" disabled={busy} danger onPress={() => { setConfirmDelete(true); setNotice(""); setError(""); }} /> : <View style={styles.confirmBox}>
      <Text style={styles.confirmTitle}>Delete this account now?</Text>
      <Text style={styles.note}>This permanently deletes your account, sessions, profile, messages, room activity, and local wallet records. This cannot be undone.</Text>
      <View style={styles.confirmActions}><Action label="Keep account" icon="arrow-back-outline" disabled={busy} onPress={() => setConfirmDelete(false)} /><Action label={busy ? "Deleting…" : "Confirm deletion"} icon="trash-outline" disabled={busy} danger onPress={() => void deleteAccount()} busy={busy} /></View>
    </View>}
  </View>;
}

function Action({ label, icon, disabled, danger = false, busy = false, onPress }: { label: string; icon: keyof typeof Ionicons.glyphMap; disabled: boolean; danger?: boolean; busy?: boolean; onPress: () => void }) {
  return <Pressable accessibilityRole="button" accessibilityState={{ disabled }} disabled={disabled} onPress={onPress} style={[styles.action, danger && styles.danger, disabled && styles.disabled]}>{busy ? <ActivityIndicator size="small" color={danger ? colors.error : colors.textPrimary} /> : <Ionicons name={icon} size={16} color={danger ? colors.error : colors.textPrimary} />}<Text style={[styles.actionText, danger && styles.dangerText]}>{label}</Text></Pressable>;
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: 18, padding: 14, gap: 10 },
  header: { flexDirection: "row", alignItems: "center", gap: 10 },
  icon: { width: 36, height: 36, borderRadius: 12, backgroundColor: colors.pinkSurface, alignItems: "center", justifyContent: "center" },
  title: { color: colors.textPrimary, fontSize: 15, fontWeight: "800" },
  caption: { color: colors.textMuted, fontSize: 9, fontWeight: "700", marginTop: 2 },
  note: { color: colors.textMuted, fontSize: 10, lineHeight: 15 },
  error: { color: colors.error, fontSize: 11 },
  notice: { color: colors.primaryButton, fontSize: 10, lineHeight: 15 },
  action: { minHeight: 40, alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: 7, borderWidth: 1, borderColor: colors.border, borderRadius: 11, backgroundColor: colors.white, paddingHorizontal: 12, paddingVertical: 8 },
  actionText: { color: colors.textPrimary, fontSize: 10, fontWeight: "800" },
  danger: { borderColor: colors.errorBorder, backgroundColor: colors.errorSurface },
  dangerText: { color: colors.error },
  disabled: { opacity: 0.5 },
  confirmBox: { borderTopWidth: 1, borderColor: colors.border, paddingTop: 10, gap: 9 },
  confirmTitle: { color: colors.error, fontSize: 12, fontWeight: "900" },
  confirmActions: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  exportText: { maxHeight: 240, borderWidth: 1, borderColor: colors.border, borderRadius: 10, padding: 8, color: colors.textSecondary, fontSize: 9, lineHeight: 13 },
});
