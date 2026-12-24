import React from "react";
import { StyleSheet, View, useWindowDimensions } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { LocalizedPressable as Pressable, LocalizedText as Text } from "./localization";
import { colors, sizes } from "./theme";
import { getUCoinHeaderMetrics } from "./ucoin-header-layout";

export type UCoinHeaderBadgeProps = {
  balance: number | null;
  balanceLoading: boolean;
  balanceError: string;
  compact: boolean;
  testID?: string;
  showAddIcon?: boolean;
  onOpenWallet: () => void;
  onRetryBalance: () => void;
};

export function UCoinIcon({ size }: { size: number }) {
  return <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ width: size, height: size, flexShrink: 0, alignItems: "center", justifyContent: "center" }}><Ionicons name="ellipse" size={size} color={colors.coins} /><Text style={{ position: "absolute", color: colors.coinText, fontSize: Math.max(7, size * 0.48), lineHeight: size, fontWeight: "900" }}>U</Text></View>;
}


export function UCoinHeaderBadge({ balance, balanceLoading, balanceError, compact, testID, showAddIcon = true, onOpenWallet, onRetryBalance }: UCoinHeaderBadgeProps) {

  const { fontScale } = useWindowDimensions();
  const metrics = getUCoinHeaderMetrics(balance, balanceLoading, balanceError, compact, fontScale, showAddIcon);
  const targetStyle = [styles.target, { width: metrics.badgeWidth }];
  const amount = <Text testID={testID ? `${testID}-balance` : undefined} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85} maxFontSizeMultiplier={1.5} style={[styles.balanceAmount, compact && styles.compactBalanceAmount, { width: metrics.amountWidth }]}>{metrics.display}</Text>;
  const plus = <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.addCoinsButton}><Ionicons name="add" size={compact ? 19 : 20} color={colors.white} /></View>;
  const pillStyle = [styles.pill, compact && styles.compactPill];
  if (metrics.unavailable) return <View style={targetStyle}>
    <View style={pillStyle}>
      <Pressable testID={showAddIcon ? undefined : testID} accessibilityRole="button" accessibilityLabel={balanceLoading ? "Loading UCoin balance" : "Retry UCoin balance"} accessibilityHint={balanceError || "UCoin balance is not available"} accessibilityState={{ disabled: balanceLoading }} disabled={balanceLoading} onPress={onRetryBalance} style={styles.balanceValue}>
        <Ionicons name={balanceLoading ? "time-outline" : "refresh-outline"} size={metrics.iconSize} color={balanceError ? colors.error : colors.textMuted} />
        {amount}
      </Pressable>
      {showAddIcon ? <Pressable testID={testID} accessibilityRole="button" accessibilityLabel="Open UCoin options" onPress={onOpenWallet} hitSlop={8}>{plus}</Pressable> : null}
    </View>
  </View>;
  return <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={`Open UCoin options. Balance: ${metrics.exact} UCoins, no cash value.`} onPress={onOpenWallet} style={targetStyle}>
    <View style={pillStyle}>
      <View style={styles.balanceValue}><UCoinIcon size={metrics.iconSize} />{amount}</View>
      {showAddIcon ? plus : null}
    </View>
  </Pressable>;
}

const styles = StyleSheet.create({
  target: { minHeight: sizes.touchTarget, maxWidth: "100%", flexShrink: 0, justifyContent: "center" },
  pill: { minHeight: 36, flexShrink: 0, flexDirection: "row", alignItems: "center", gap: 3, paddingLeft: 7, paddingRight: 4, borderRadius: 19, backgroundColor: colors.pinkSurface },
  compactPill: { gap: 4, paddingLeft: 5 },
  balanceValue: { minHeight: 34, flexDirection: "row", alignItems: "center", gap: 3, flexShrink: 0 },
  balanceAmount: { color: colors.textPrimary, fontSize: 12, fontWeight: "800", flexShrink: 0, textAlign: "center", fontVariant: ["tabular-nums"] },
  compactBalanceAmount: { fontSize: 11 },
  addCoinsButton: { width: 26, height: 26, flexShrink: 0, alignItems: "center", justifyContent: "center", borderRadius: 13, backgroundColor: colors.primary },
});
