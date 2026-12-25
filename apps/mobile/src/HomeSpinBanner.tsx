import React, { useState } from "react";
import { Image, StyleSheet, useWindowDimensions, View } from "react-native";
import Svg, { Circle, Defs, Ellipse, LinearGradient, Path, Stop } from "react-native-svg";
import { LocalizedPressable as Pressable, LocalizedText as Text } from "./localization";
import { colors } from "./theme";
import { getHomeSpinBannerLayout } from "./home-spin-banner-layout";

// Exact owner-supplied decorative artwork: not the interactive outcome wheel.
function RewardWheelArt() {
  return <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.art}>
    <Image source={require("../assets/home-spin-wheel.png")} resizeMode="contain" accessible={false} style={styles.wheelImage} />
  </View>;
}

function RewardGiftArt({ compact = false }: { compact?: boolean }) {
  const width = compact ? 32 : 48;
  const height = compact ? 28 : 42;
  return <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[styles.rewardArt, compact && styles.compactRewardArt]}>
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
  const { width, fontScale } = useWindowDimensions();
  const [measuredWidth, setMeasuredWidth] = useState(0);
  const availableWidth = Math.min(width, measuredWidth || Math.min(width, width >= 840 ? 760 : 600) - 36);
  const layout = getHomeSpinBannerLayout(availableWidth, fontScale);
  return <Pressable testID="home-spin-navigation" accessibilityRole="button" accessibilityLabel={`Open Spin and Win. ${subtitle}`} onPress={onOpen} onLayout={event => setMeasuredWidth(event.nativeEvent.layout.width)} style={[styles.banner, layout.stacked && styles.bannerStacked]}>
    <View style={[styles.content, layout.stacked && styles.contentStacked]}>
      <RewardWheelArt />
      <View style={styles.copy}>
        <View style={styles.titleRow}>
          <Text style={styles.title}>Spin &amp; Win</Text>
          <RewardGiftArt compact={layout.gift === "compact"} />
        </View>
        <Text testID="home-spin-subtitle" style={styles.subtitle}>{subtitle}</Text>
      </View>
    </View>
    <View style={[styles.action, layout.stacked && styles.actionStacked]}><View style={styles.actionPill}><Text style={styles.actionLabel}>{actionLabel}</Text></View></View>
  </Pressable>;
}

const styles = StyleSheet.create({
  banner: { width: "100%", minHeight: 82, flexDirection: "row", alignItems: "center", gap: 9, paddingHorizontal: 12, paddingVertical: 10, borderRadius: 18, backgroundColor: colors.pinkSurface },
  bannerStacked: { flexDirection: "column", alignItems: "stretch", gap: 4 },
  content: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 9 },
  contentStacked: { flex: 0, width: "100%" },
  art: { width: 58, height: 58, alignItems: "center", justifyContent: "center", borderRadius: 29, backgroundColor: colors.white, flexShrink: 0 },
  wheelImage: { width: 58, height: 58 },
  copy: { flex: 1, minWidth: 0, gap: 3 },
  titleRow: { flexDirection: "row", alignItems: "center", minWidth: 0, gap: 4 },
  title: { color: colors.textPrimary, fontSize: 16, fontWeight: "800", flexShrink: 1, minWidth: 0 },
  subtitle: { color: colors.textMuted, fontSize: 12 },
  action: { minHeight: 44, minWidth: 44, alignItems: "center", justifyContent: "center", maxWidth: "40%", flexShrink: 1 },
  actionStacked: { alignSelf: "flex-end", maxWidth: "100%" },
  actionPill: { minHeight: 34, paddingHorizontal: 12, paddingVertical: 5, borderRadius: 999, alignItems: "center", justifyContent: "center", backgroundColor: colors.primaryButton },
  actionLabel: { color: colors.white, fontSize: 13, fontWeight: "800", textAlign: "center" },
  rewardArt: { width: 48, height: 42, alignItems: "center", justifyContent: "center", flexShrink: 0 },
  compactRewardArt: { width: 32, height: 28 },
});
