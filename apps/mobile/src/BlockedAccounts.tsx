import { Ionicons } from "@expo/vector-icons";
import type { BlockedAccountView } from "@uokay/contracts";
import React, { useState } from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";
import { LocalizedPressable as Pressable, LocalizedText as Text } from "./localization";
import { colors } from "./theme";

interface BlockedAccountsProps {
  accounts: BlockedAccountView[];
  loading: boolean;
  error?: string;
  unblockingId?: string | null;
  onRefresh: () => void;
  onUnblock: (account: BlockedAccountView) => void;
}

export function BlockedAccounts({
  accounts,
  loading,
  error = "",
  unblockingId = null,
  onRefresh,
  onUnblock,
}: BlockedAccountsProps) {
  const [confirmingId, setConfirmingId] = useState<string | null>(null);

  return <View style={styles.card}>
    <View style={styles.header}>
      <View style={styles.icon}><Ionicons name="ban-outline" size={18} color={colors.primaryButton} /></View>
      <View style={styles.heading}>
        <Text accessibilityRole="header" style={styles.title}>Blocked accounts</Text>
        <Text style={styles.caption}>ONLY YOU CAN SEE THIS LIST</Text>
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Refresh blocked accounts"
        accessibilityState={{ disabled: loading || Boolean(unblockingId) }}
        disabled={loading || Boolean(unblockingId)}
        onPress={onRefresh}
        style={styles.iconButton}
      >
        <Ionicons name="refresh-outline" size={18} color={colors.primaryButton} />
      </Pressable>
    </View>

    <Text style={styles.intro}>Blocked people cannot contact you or appear in your discovery. You can unblock someone at any time.</Text>

    {error ? <View style={styles.state}>
      <Text accessibilityRole="alert" style={styles.error}>{error}</Text>
      <Pressable accessibilityRole="button" onPress={onRefresh} style={styles.retry}>
        <Text style={styles.retryText}>Try again</Text>
      </Pressable>
    </View> : null}
    {error && accounts.length === 0 ? null : loading && accounts.length === 0 ? <View style={styles.state}>
      <ActivityIndicator color={colors.primaryButton} />
      <Text accessibilityLiveRegion="polite" style={styles.stateText}>Loading blocked accounts…</Text>
    </View> : accounts.length === 0 ? <View style={styles.state}>
      <Ionicons name="shield-checkmark-outline" size={26} color={colors.primaryButton} />
      <Text style={styles.stateText}>No blocked accounts</Text>
      <Text style={styles.stateHint}>People you unblock can appear in discovery again and you can contact each other.</Text>
    </View> : <View style={styles.list}>
      {accounts.map((account) => {
        const date = new Date(account.blockedAt);
        const blockedDate = Number.isNaN(date.getTime()) ? "Blocked" : `Blocked ${date.toLocaleDateString()}`;
        const isUnblocking = unblockingId === account.id;
        return <View key={account.id} style={styles.accountRow}>
          <View style={styles.row}>
            <View style={styles.avatar}>
              <Text accessibilityLabel={`${account.nickname} avatar`} style={styles.avatarText}>
                {account.nickname.trim().slice(0, 1).toUpperCase() || "U"}
              </Text>
            </View>
            <View style={styles.rowContent}>
              <Text numberOfLines={1} style={styles.name}>{account.nickname}</Text>
              <Text style={styles.date}>{blockedDate}</Text>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Unblock ${account.nickname}`}
              accessibilityState={{ disabled: Boolean(unblockingId) }}
              disabled={Boolean(unblockingId)}
              onPress={() => setConfirmingId(account.id)}
              style={[styles.unblockButton, Boolean(unblockingId) && styles.disabled]}
            >
              {isUnblocking ? <ActivityIndicator size="small" color={colors.primaryButton} /> : <Text style={styles.unblockText}>Unblock</Text>}
            </Pressable>
          </View>
          {confirmingId === account.id ? <View style={styles.confirmation}>
            <Text accessibilityRole="alert" style={styles.confirmationText}>Unblocking {account.nickname} lets them appear in your discovery again and allows future contact. They will not be notified.</Text>
            <View style={styles.confirmationActions}>
              <Pressable accessibilityRole="button" accessibilityLabel="Keep this account blocked" disabled={Boolean(unblockingId)} onPress={() => setConfirmingId(null)} style={styles.keepButton}>
                <Text style={styles.keepText}>Keep blocked</Text>
              </Pressable>
              <Pressable accessibilityRole="button" accessibilityLabel={`Confirm unblock ${account.nickname}`} accessibilityState={{ disabled: Boolean(unblockingId) }} disabled={Boolean(unblockingId)} onPress={() => onUnblock(account)} style={[styles.confirmButton, Boolean(unblockingId) && styles.disabled]}>
                {isUnblocking ? <ActivityIndicator size="small" color={colors.white} /> : <Text style={styles.confirmText}>Confirm unblock</Text>}
              </Pressable>
            </View>
          </View> : null}
        </View>;
      })}
    </View>}
  </View>;
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: 18, padding: 14, gap: 12 },
  header: { flexDirection: "row", alignItems: "center", gap: 10 },
  icon: { width: 36, height: 36, borderRadius: 12, backgroundColor: colors.pinkSurface, alignItems: "center", justifyContent: "center" },
  heading: { flex: 1 },
  title: { color: colors.textPrimary, fontSize: 15, fontWeight: "800" },
  caption: { color: colors.textMuted, fontSize: 9, fontWeight: "700", marginTop: 2, letterSpacing: 0.5 },
  iconButton: { minWidth: 40, minHeight: 40, borderRadius: 12, backgroundColor: colors.background, alignItems: "center", justifyContent: "center" },
  intro: { color: colors.textSecondary, fontSize: 12, lineHeight: 18 },
  list: { gap: 1 },
  accountRow: { borderBottomWidth: 1, borderBottomColor: colors.border },
  row: { minHeight: 68, flexDirection: "row", alignItems: "center", gap: 11, paddingVertical: 10 },
  avatar: { width: 42, height: 42, borderRadius: 21, alignItems: "center", justifyContent: "center", backgroundColor: colors.pinkSurface },
  avatarText: { color: colors.primaryButton, fontSize: 17, fontWeight: "800" },
  rowContent: { flex: 1, minWidth: 0, gap: 3 },
  name: { color: colors.textPrimary, fontSize: 13, fontWeight: "800" },
  date: { color: colors.textMuted, fontSize: 10 },
  unblockButton: { minWidth: 76, minHeight: 40, alignItems: "center", justifyContent: "center", paddingHorizontal: 11, borderWidth: 1, borderColor: colors.border, borderRadius: 11, backgroundColor: colors.white },
  unblockText: { color: colors.primaryButton, fontSize: 11, fontWeight: "800" },
  confirmation: { gap: 10, marginBottom: 11, padding: 11, borderRadius: 12, backgroundColor: colors.background },
  confirmationText: { color: colors.textSecondary, fontSize: 11, lineHeight: 16 },
  confirmationActions: { flexDirection: "row", justifyContent: "flex-end", flexWrap: "wrap", alignItems: "center", gap: 8 },
  keepButton: { minHeight: 40, justifyContent: "center", paddingHorizontal: 12, borderRadius: 10 },
  keepText: { color: colors.textSecondary, fontSize: 11, fontWeight: "700" },
  confirmButton: { minHeight: 40, minWidth: 120, flexDirection: "row", justifyContent: "center", alignItems: "center", paddingHorizontal: 12, borderRadius: 10, backgroundColor: colors.primaryButton },
  confirmText: { color: colors.white, fontSize: 11, fontWeight: "800" },
  disabled: { opacity: 0.5 },
  state: { minHeight: 112, alignItems: "center", justifyContent: "center", paddingVertical: 16, paddingHorizontal: 8, gap: 8 },
  stateText: { color: colors.textSecondary, fontSize: 12, fontWeight: "700", textAlign: "center" },
  stateHint: { color: colors.textMuted, fontSize: 10, lineHeight: 15, textAlign: "center" },
  error: { color: colors.error, fontSize: 11, textAlign: "center" },
  retry: { minHeight: 38, alignItems: "center", justifyContent: "center", paddingHorizontal: 14, borderWidth: 1, borderColor: colors.border, borderRadius: 10 },
  retryText: { color: colors.primaryButton, fontSize: 11, fontWeight: "800" },
});
