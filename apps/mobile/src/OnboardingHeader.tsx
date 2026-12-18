import { Ionicons } from "@expo/vector-icons";
import React from "react";
import { StyleSheet, View, type LayoutChangeEvent } from "react-native";
import { LocalizedPressable as Pressable, LocalizedText as Text } from "./localization";
import { fitLogoWithinBounds } from "./splash-layout";
import { UOkayLogo } from "./UOkayLogo";
import { colors, radius, spacing, typography } from "./theme";

const logoSize = fitLogoWithinBounds(120, 44);

export function BackButton({ onPress }: { onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel="Go back" hitSlop={4} onPress={onPress} style={styles.backTarget}>
      <View pointerEvents="none" style={styles.backCircle}>
        <Ionicons name="chevron-back" size={24} color={colors.textPrimary} />
      </View>
    </Pressable>
  );
}

export function AgeIndicator({ onLayout }: { onLayout?: (event: LayoutChangeEvent) => void } = {}) {
  return (
    <View accessible accessibilityLabel="Adults 18 and older" onLayout={onLayout} style={styles.ageBadge}>
      <Text style={styles.ageText}>18+</Text>
    </View>
  );
}

export function OnboardingHeader({ onBack }: { onBack: () => void }) {
  return (
    <View style={styles.header}>
      <BackButton onPress={onBack} />
      <View style={styles.logoSlot}><UOkayLogo width={logoSize.width} height={logoSize.height} /></View>
      <AgeIndicator />
    </View>
  );
}

const styles = StyleSheet.create({
  header: { width: "100%", minHeight: 52, flexDirection: "row", alignItems: "center", gap: spacing.small },
  backTarget: { width: 48, height: 48, alignItems: "center", justifyContent: "center", borderRadius: radius.pill },
  backCircle: { width: 40, height: 40, alignItems: "center", justifyContent: "center", borderRadius: radius.pill, backgroundColor: colors.pinkSurface },
  logoSlot: { flex: 1, minWidth: 0, height: 48, alignItems: "flex-start", justifyContent: "center" },
  ageBadge: { minWidth: 54, minHeight: 32, alignItems: "center", justifyContent: "center", paddingHorizontal: spacing.small, borderWidth: 1, borderColor: colors.primary, borderRadius: radius.pill, backgroundColor: colors.white },
  ageText: { color: colors.primaryPressed, ...typography.label, fontWeight: "700" },
});
