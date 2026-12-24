import { Ionicons } from "@expo/vector-icons";
import React from "react";
import { StyleSheet, View, useWindowDimensions } from "react-native";
import { LocalizedPressable as Pressable, LocalizedText as Text } from "./localization";
import { UOkayLogo } from "./UOkayLogo";
import { colors, sizes } from "./theme";

type Props = {
  balance?: number;
  onBack: () => void;
  onHistory?: () => void;
  onRules?: () => void;
  close?: boolean;
};

export function SpinTopBar({ balance, onBack, onHistory, onRules, close = false }: Props) {
  const { width } = useWindowDimensions();
  const actionsWidth = 45 + (onHistory ? sizes.touchTarget : 0) + (onRules ? sizes.touchTarget : 0) + (onHistory && onRules ? 6 : 0);
  const logoWidth = Math.max(42, Math.min(72, width - actionsWidth - 74));
  return <View style={styles.row}>
    <Pressable testID="spin-back-navigation" accessibilityRole="button" accessibilityLabel={close ? "Close Spin and Win" : "Back"} hitSlop={8} onPress={onBack} style={styles.button}>
      <Ionicons name={close ? "close" : "chevron-back"} size={23} color={colors.textPrimary} />
    </Pressable>
    <View pointerEvents="none" style={styles.logo}>
      <UOkayLogo width={logoWidth} />
    </View>
    <View style={styles.actions}>
      <View accessible accessibilityLabel={balance === undefined ? "UCoin balance loading" : `UCoin balance ${balance}`} style={styles.balance}>
        <View style={styles.coin}><Text style={styles.coinText}>U</Text></View>
        <Text numberOfLines={1} style={styles.balanceText}>{balance === undefined ? "—" : balance.toLocaleString()}</Text>
      </View>
      {onHistory ? <Pressable testID="spin-history-action" accessibilityRole="button" accessibilityLabel="Spin history" hitSlop={6} onPress={onHistory} style={styles.button}>
        <Ionicons name="time-outline" size={20} color={colors.primaryButton} />
      </Pressable> : null}
      {onRules ? <Pressable testID="spin-rules-action" accessibilityRole="button" accessibilityLabel="Prizes and rules" hitSlop={6} onPress={onRules} style={styles.button}>
        <Ionicons name="information-circle-outline" size={20} color={colors.primaryButton} />
      </Pressable> : null}
    </View>
  </View>;
}

const styles = StyleSheet.create({
  row: { minHeight: 46, width: "100%", flexDirection: "row", alignItems: "center", gap: 4 },
  button: { width: sizes.touchTarget, height: sizes.touchTarget, alignItems: "center", justifyContent: "center", borderRadius: 12, backgroundColor: colors.white },
  logo: { flex: 1, minWidth: 0, alignItems: "center", justifyContent: "center" },
  actions: { flexDirection: "row", alignItems: "center", gap: 2 },
  balance: { height: 32, minWidth: 45, maxWidth: 86, flexShrink: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 3, paddingHorizontal: 4, borderRadius: 12, backgroundColor: colors.white },
  coin: { width: 20, height: 20, alignItems: "center", justifyContent: "center", borderRadius: 10, borderWidth: 1, borderColor: colors.white, backgroundColor: colors.coins },
  coinText: { color: colors.coinText, fontSize: 13, fontWeight: "900", fontStyle: "italic" },
  balanceText: { flexShrink: 1, minWidth: 0, color: colors.textPrimary, fontSize: 11, fontWeight: "900" },
});
