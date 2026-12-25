import React from "react";
import type { UserPresence } from "@uokay/contracts";
import { StyleSheet, View } from "react-native";
import { LocalizedText as Text } from "./localization";
import { presenceColor, presenceLabel } from "./presence";

/** A single geometry and typographic baseline for every server presence state. */
export function CardPresenceLabel({ presence, label }: { presence: UserPresence; label?: string }) {
  const copy = label ?? presenceLabel(presence);
  const color = presenceColor(presence);
  return <View accessibilityRole="text" accessibilityLabel={`Status: ${copy}`} style={styles.row}>
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[styles.dot, { backgroundColor: color }]} />
    <Text style={[styles.label, { color }]}>{copy}</Text>
  </View>;
}
const styles = StyleSheet.create({
  row: { minHeight: 20, minWidth: 0, maxWidth: "100%", flexShrink: 1, flexDirection: "row", alignItems: "center", gap: 4 },
  dot: { width: 7, height: 7, borderRadius: 4, flexShrink: 0 },
  label: { fontSize: 11, lineHeight: 16, fontWeight: "700", flexShrink: 1, minWidth: 0 },
});
