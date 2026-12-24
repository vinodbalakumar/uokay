import React from "react";
import { StyleSheet, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import Svg, { Circle, Defs, LinearGradient, Path, Stop } from "react-native-svg";
import { LocalizedPressable as Pressable, LocalizedText as Text } from "./localization";
import { colors, radius, sizes, spacing } from "./theme";

const wheelFills = [colors.spinSegmentRose, colors.spinSegmentBlue, colors.spinSegmentLavender, colors.spinSegmentBlush, colors.spinSegmentPink, colors.blueSurface, colors.spinSegmentLilac, colors.spinSegmentBlush];
const point = (angle: number) => ({ x: 36 + 24 * Math.cos(angle * Math.PI / 180), y: 36 + 24 * Math.sin(angle * Math.PI / 180) });

// A single, restrained prize-wheel motif; no monetary amounts or implied prizes.
function RewardWheelArt() {
  return <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.art}>
    <Svg width={72} height={72} viewBox="0 0 72 72">
      <Defs><LinearGradient id="home-reward-rim" x1="0" y1="0" x2="1" y2="1"><Stop offset="0" stopColor={colors.spinGoldLight} /><Stop offset="1" stopColor={colors.spinGold} /></LinearGradient></Defs>
      <Circle cx={36} cy={38} r={30} fill={colors.pinkBorder} opacity={0.38} />
      <Circle cx={36} cy={36} r={29} fill={colors.white} stroke="url(#home-reward-rim)" strokeWidth={3} />
      {wheelFills.map((fill, i) => { const a = point(-90 + i * 45), b = point(-90 + (i + 1) * 45); return <Path key={i} d={`M36 36L${a.x} ${a.y}A24 24 0 0 1 ${b.x} ${b.y}Z`} fill={fill} stroke={colors.white} strokeWidth={1.4} />; })}
      <Circle cx={36} cy={36} r={8} fill={colors.primaryButton} stroke={colors.white} strokeWidth={2} />
      <Path d="M29 5 Q36 0 43 5 L36 16Z" fill={colors.primaryButton} stroke={colors.white} strokeWidth={1.4} strokeLinejoin="round" />
      <Path d="M8 13 L9.5 17 L14 19 L9.5 20.5 L8 25 L6.5 20.5 L2 19 L6.5 17Z M65 45 L66 48 L69 49 L66 50 L65 53 L64 50 L61 49 L64 48Z" fill={colors.spinGold} />
    </Svg>
  </View>;
}

export function HomeSpinBanner({ subtitle, actionLabel, onOpen }: { subtitle: string; actionLabel: string; onOpen: () => void }) {
  return <Pressable testID="home-spin-navigation" accessibilityRole="button" accessibilityLabel={`Open Spin and Win. ${subtitle}`} onPress={onOpen} style={styles.banner}>
    <RewardWheelArt />
    <View style={styles.copy}><Text style={styles.eyebrow}>DAILY REWARDS</Text><Text style={styles.title}>Spin &amp; Win</Text><Text style={styles.subtitle}>{subtitle}</Text></View>
    <View style={styles.action}><Text style={styles.actionLabel}>{actionLabel}</Text><Ionicons name="chevron-forward" size={15} color={colors.white} /></View>
  </Pressable>;
}

const styles = StyleSheet.create({
  banner: { width: "100%", minHeight: 94, flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: spacing.small, padding: spacing.medium, borderWidth: 1, borderColor: colors.pinkBorderSoft, borderRadius: radius.card, backgroundColor: colors.pinkSurfaceSoft },
  art: { width: 72, height: 72, alignItems: "center", justifyContent: "center" },
  copy: { flex: 1, minWidth: 80, gap: 2 },
  eyebrow: { color: colors.primaryPressed, fontSize: 9, fontWeight: "800", letterSpacing: 0.8 },
  title: { color: colors.textPrimary, fontSize: 18, fontWeight: "900" },
  subtitle: { color: colors.textSecondary, fontSize: 12, lineHeight: 17 },
  action: { minHeight: sizes.touchTarget, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: spacing.xsmall, paddingHorizontal: spacing.small, borderRadius: radius.small, backgroundColor: colors.primaryButton },
  actionLabel: { color: colors.white, fontSize: 12, fontWeight: "800" },
});
