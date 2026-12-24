import React from "react";
import { StyleSheet, useWindowDimensions, View } from "react-native";
import Svg, { Circle, Defs, Ellipse, LinearGradient, Path, Stop } from "react-native-svg";
import { LocalizedPressable as Pressable, LocalizedText as Text } from "./localization";
import { colors } from "./theme";

const wheelFills = [colors.primary, colors.secondary, colors.coins, colors.accent, colors.spinSegmentRose, colors.secondaryPressed, colors.spinGoldLight, colors.primaryButton];
const point = (angle: number) => ({ x: 29 + 22 * Math.cos(angle * Math.PI / 180), y: 29 + 22 * Math.sin(angle * Math.PI / 180) });

// Compact decorative wheel only: no prize denomination or promise.
function RewardWheelArt() {
  return <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.art}>
    <Svg width={58} height={58} viewBox="0 0 58 58">
      <Defs><LinearGradient id="home-reward-rim" x1="0" y1="0" x2="1" y2="1"><Stop offset="0" stopColor={colors.spinGoldHighlight} /><Stop offset=".5" stopColor={colors.coins} /><Stop offset="1" stopColor={colors.spinGoldDark} /></LinearGradient></Defs>
      <Circle cx={29} cy={30} r={26} fill={colors.primaryButton} opacity={0.14} />
      <Circle cx={29} cy={29} r={25} fill={colors.white} stroke="url(#home-reward-rim)" strokeWidth={3} />
      {wheelFills.map((fill, i) => { const a = point(-90 + i * 45), b = point(-90 + (i + 1) * 45); return <Path key={i} d={`M29 29L${a.x} ${a.y}A22 22 0 0 1 ${b.x} ${b.y}Z`} fill={fill} stroke={colors.white} strokeWidth={1.1} />; })}
      <Circle cx={29} cy={29} r={7} fill={colors.white} stroke={colors.spinGold} strokeWidth={1.5} />
      <Path d="M29 24 L30.5 27.5 L34 29 L30.5 30.5 L29 34 L27.5 30.5 L24 29 L27.5 27.5Z" fill={colors.primary} />
      <Path d="M23 2 Q29 0 35 2 L29 13Z" fill={colors.primaryButton} stroke={colors.white} strokeWidth={1.2} strokeLinejoin="round" />
    </Svg>
  </View>;
}

function RewardGiftArt({ compact = false }: { compact?: boolean }) {
  const width = compact ? 48 : 74;
  const height = compact ? 46 : 64;
  return <View accessibilityElementsHidden style={[styles.rewardArt, compact && styles.compactRewardArt]}>
    <Svg width={width} height={height} viewBox="0 0 74 64">
      <Defs>
        <LinearGradient id="gift-front" x1="0" y1="0" x2="0.9" y2="1"><Stop offset="0" stopColor={colors.primary} /><Stop offset="1" stopColor={colors.primaryButton} /></LinearGradient>
        <LinearGradient id="gift-side" x1="0" y1="0" x2="1" y2="1"><Stop offset="0" stopColor={colors.primaryButton} /><Stop offset="1" stopColor={colors.primaryPressed} /></LinearGradient>
        <LinearGradient id="gift-gold" x1="0" y1="0" x2="0.8" y2="1"><Stop offset="0" stopColor={colors.warning} /><Stop offset="0.5" stopColor={colors.coins} /><Stop offset="1" stopColor={colors.coinText} /></LinearGradient>
      </Defs>
      <Path d="M7 53 L13 50 L15 54 L9 57Z M62 49 L68 46 L70 50 L64 53Z" fill={colors.coins} />
      <Path d="M13 13 L14.5 17 L18.5 18.5 L14.5 20 L13 24 L11.5 20 L7.5 18.5 L11.5 17Z" fill={colors.warning} />
      <Path d="M64 8 L65.5 12 L69.5 13.5 L65.5 15 L64 19 L62.5 15 L58.5 13.5 L62.5 12Z" fill={colors.accent} />
      <Ellipse cx="18" cy="48" rx="11" ry="4" fill="url(#gift-gold)" />
      <Path d="M7 48 V51 C7 53.2 29 53.2 29 51 V48" fill={colors.coins} stroke={colors.warning} strokeWidth="1" />
      <Ellipse cx="18" cy="47" rx="11" ry="4" fill={colors.warning} stroke={colors.coins} strokeWidth="1" />
      <Path d="M15.5 47 H20.5 M18 44.8 V49.2" stroke={colors.coinText} strokeWidth="1" strokeLinecap="round" />
      <Ellipse cx="59" cy="49" rx="9" ry="3.5" fill={colors.coins} stroke={colors.warning} strokeWidth="1" />
      <Path d="M50 49 V51.5 C50 53.5 68 53.5 68 51.5 V49" fill={colors.warning} />
      <Ellipse cx="59" cy="48" rx="9" ry="3.5" fill={colors.warning} stroke={colors.coins} strokeWidth="1" />
      <Path d="M55 48 H63 M59 45.8 V50.2" stroke={colors.coinText} strokeWidth="1" strokeLinecap="round" />
      <Path d="M20 28 L48 28 L61 23 L34 23Z" fill="url(#gift-gold)" stroke={colors.coinText} strokeWidth="0.6" />
      <Path d="M20 28 L48 28 L48 52 L20 52Z" fill="url(#gift-front)" />
      <Path d="M48 28 L61 23 L61 46 L48 52Z" fill="url(#gift-side)" />
      <Path d="M31 28 H37 V52 H31Z" fill={colors.coins} />
      <Path d="M48 28 L54 25.7 V49.7 L48 52Z" fill={colors.warning} />
      <Path d="M18 24 L48 24 L63 19 L34 19Z" fill="url(#gift-gold)" stroke={colors.coinText} strokeWidth="0.7" />
      <Path d="M18 24 L48 24 L48 30 L18 30Z" fill={colors.primary} />
      <Path d="M48 24 L63 19 L63 25 L48 30Z" fill={colors.primaryButton} />
      <Path d="M30 24 H36 V30 H30Z" fill={colors.coins} />
      <Path d="M48 24 L54 22 L54 28 L48 30Z" fill={colors.warning} />
      <Path d="M33 20 C27 17 25 12 28 10 C32 8 36 13 37 20 C38 12 43 8 46 11 C49 14 44 18 37 21Z" fill="url(#gift-gold)" stroke={colors.coinText} strokeWidth="0.7" />
      <Path d="M35 18 C30 16 27 13 29 12 C31 11 34 14 37 20 M39 19 C41 14 45 12 46 14 C47 16 42 18 38 21" fill="none" stroke={colors.warning} strokeWidth="1.4" strokeLinecap="round" />
      <Circle cx="37" cy="21" r="2.4" fill={colors.primaryButton} stroke={colors.coins} strokeWidth="1" />
    </Svg>
  </View>;
}

export function HomeSpinBanner({ subtitle, actionLabel, onOpen }: { subtitle: string; actionLabel: string; onOpen: () => void }) {
  const { width } = useWindowDimensions();
  return <Pressable testID="home-spin-navigation" accessibilityRole="button" accessibilityLabel={`Open Spin and Win. ${subtitle}`} onPress={onOpen} style={styles.banner}>
    <RewardWheelArt />
    <View style={styles.copy}><Text style={styles.title}>Spin &amp; Win</Text><Text numberOfLines={1} style={styles.subtitle}>{subtitle}</Text></View>
    {width >= 350 ? <RewardGiftArt compact={width < 390} /> : null}
    <View style={styles.action}><View style={styles.actionPill}><Text style={styles.actionLabel}>{actionLabel}</Text></View></View>
  </Pressable>;
}

const styles = StyleSheet.create({
  banner: { width: "100%", minHeight: 82, flexDirection: "row", alignItems: "center", gap: 9, paddingHorizontal: 12, paddingVertical: 10, borderRadius: 18, backgroundColor: colors.pinkSurface },
  art: { width: 58, height: 58, alignItems: "center", justifyContent: "center", borderRadius: 29, backgroundColor: colors.white },
  copy: { flex: 1, minWidth: 0, gap: 3 },
  title: { color: colors.textPrimary, fontSize: 16, fontWeight: "800" },
  subtitle: { color: colors.textMuted, fontSize: 12, lineHeight: 17 },
  action: { minHeight: 44, minWidth: 44, alignItems: "center", justifyContent: "center" },
  actionPill: { minHeight: 28, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, alignItems: "center", justifyContent: "center", backgroundColor: colors.primaryButton },
  actionLabel: { color: colors.white, fontSize: 11, fontWeight: "700" },
  rewardArt: { width: 74, height: 64, alignItems: "center", justifyContent: "center" },
  compactRewardArt: { width: 48, height: 46 },
});
