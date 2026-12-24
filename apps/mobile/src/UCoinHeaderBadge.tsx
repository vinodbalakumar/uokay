import React from "react";
import { StyleSheet, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { LocalizedPressable as Pressable, LocalizedText as Text } from "./localization";
import { colors, sizes } from "./theme";

export type UCoinHeaderBadgeProps = {
  balance: number | null;
  balanceLoading: boolean;
  balanceError: string;
  compact: boolean;
  testID?: string;
  onOpenWallet: () => void;
  onRetryBalance: () => void;
};

function UCoinIcon({ size }: { size: number }) {
  return <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ width: size, height: size, alignItems: "center", justifyContent: "center" }}><Ionicons name="ellipse" size={size} color={colors.coins} /><Text style={{ position: "absolute", color: colors.coinText, fontSize: Math.max(7, size * 0.48), lineHeight: size, fontWeight: "900" }}>U</Text></View>;
}

function formatCompactUCoins(value: number) {
  return new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 }).format(value);
}

export function UCoinHeaderBadge({ balance, balanceLoading, balanceError, compact, testID, onOpenWallet, onRetryBalance }: UCoinHeaderBadgeProps) {

  const plus = <View style={styles.addCoinsButton}><Ionicons name="add" size={compact ? 19 : 20} color={colors.white} /></View>;
  const pillStyle = [styles.pill, compact && styles.compactPill];
  if (balanceError || balance === null) return <View style={styles.target}>
    <View style={pillStyle}>
      <Pressable accessibilityRole="button" accessibilityLabel="Retry UCoin balance" accessibilityHint={balanceError || "QA UCoin balance is not available"} accessibilityState={{ disabled: balanceLoading }} disabled={balanceLoading} onPress={onRetryBalance} style={styles.balanceValue}>
        <Ionicons name={balanceLoading ? "time-outline" : "refresh-outline"} size={compact ? 14 : 15} color={balanceError ? colors.error : colors.textMuted} />
        {!compact ? <Text style={styles.balanceAmount}>{balanceLoading ? "Loading" : "Retry"}</Text> : null}
      </Pressable>
      <Pressable testID={testID} accessibilityRole="button" accessibilityLabel="Open UCoin options" onPress={onOpenWallet} hitSlop={8}>{plus}</Pressable>
    </View>
  </View>;
  const exact = balance.toLocaleString();
  return <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={`Open UCoin options. Demo UCoin balance: ${exact}. QA credits, not cash.`} onPress={onOpenWallet} style={styles.target}>
    <View style={pillStyle}>
      <View style={styles.balanceValue}><UCoinIcon size={compact ? 14 : 16} /><Text numberOfLines={1} style={[styles.balanceAmount, compact && styles.compactBalanceAmount]}>{compact ? formatCompactUCoins(balance) : exact}</Text></View>
      {plus}
    </View>
  </Pressable>;
}

const styles = StyleSheet.create({
  target: { minHeight: sizes.touchTarget, maxWidth: "100%", flexShrink: 1, justifyContent: "center" },
  pill: { minHeight: 36, flexDirection: "row", alignItems: "center", gap: 3, paddingLeft: 7, paddingRight: 4, borderRadius: 19, backgroundColor: colors.pinkSurface },
  compactPill: { gap: 4, paddingLeft: 5 },
  balanceValue: { minHeight: 34, flexDirection: "row", alignItems: "center", gap: 3, flexShrink: 1, minWidth: 0 },
  balanceAmount: { color: colors.textPrimary, fontSize: 12, fontWeight: "800", flexShrink: 1 },
  compactBalanceAmount: { fontSize: 11 },
  addCoinsButton: { width: 26, height: 26, alignItems: "center", justifyContent: "center", borderRadius: 13, backgroundColor: colors.primary },
});
