import React from "react";
import { StyleSheet, View } from "react-native";
import Svg, { Circle, Ellipse, G, Path, Rect } from "react-native-svg";
import { colors } from "./theme";

export function SpinCrown() {
  return <Svg accessibilityLabel="Gold crown" width={44} height={34} viewBox="0 0 44 34">
    <Path d="M5 26 2.5 8 12 15 22 3l10 12 9.5-7L39 26Z" fill={colors.coins} stroke={colors.warning} strokeWidth={1.8} strokeLinejoin="round" />
    <Path d="M7.5 27h29a1.5 1.5 0 0 1 1.5 1.5v1a1.5 1.5 0 0 1-1.5 1.5h-29A1.5 1.5 0 0 1 6 30v-1a1.5 1.5 0 0 1 1.5-1Z" fill={colors.coins} stroke={colors.warning} strokeWidth={1.5} />
    <Circle cx={3.5} cy={7} r={2.2} fill={colors.primary} />
    <Circle cx={22} cy={3} r={2.2} fill={colors.primary} />
    <Circle cx={40.5} cy={7} r={2.2} fill={colors.primary} />
  </Svg>;
}

function GiftBox({ x, y, scale = 1 }: { x: number; y: number; scale?: number }) {
  return <G transform={`translate(${x} ${y}) scale(${scale})`}>
    <Ellipse cx="24" cy="39" rx="23" ry="4" fill={colors.pinkSurface} opacity=".75" />
    <Rect x="3" y="16" width="42" height="23" rx="4" fill={colors.primary} />
    <Rect x="21" y="16" width="7" height="23" fill={colors.coins} />
    <Rect x="1" y="12" width="46" height="8" rx="3" fill={colors.primary} />
    <Rect x="21" y="12" width="7" height="8" fill={colors.coins} />
    <Path d="M24 12C13 12 10 2 16 2c4 0 7 5 8 10Zm0 0c11 0 14-10 8-10-4 0-7 5-8 10Z" fill={colors.pinkSurface} stroke={colors.primaryButton} strokeWidth="1.6" />
  </G>;
}

export function SpinGiftCoins({ compact = false }: { compact?: boolean }) {
  const width = compact ? 70 : 88;
  const height = compact ? 52 : 63;
  const scale = compact ? 0.72 : 0.9;
  return <View accessible accessibilityLabel="Pink gift box and gold UCoins" style={[styles.art, { width, height }]}>
    <Svg width={width} height={height} viewBox="0 0 94 68">
      <Ellipse cx="47" cy="61" rx="43" ry="5" fill={colors.lavenderSurface} />
      <GiftBox x={23} y={17} scale={scale} />
      <Ellipse cx="68" cy="54" rx="13" ry="4" fill={colors.warning} />
      <Ellipse cx="68" cy="51" rx="13" ry="4" fill={colors.coins} stroke={colors.warning} strokeWidth={1.4} />
      <Ellipse cx="11" cy="57" rx="10" ry="3.5" fill={colors.warning} />
      <Ellipse cx="11" cy="54" rx="10" ry="3.5" fill={colors.coins} stroke={colors.warning} strokeWidth={1.2} />
      <Circle cx="11" cy="54" r="2.7" fill={colors.coinText} />
    </Svg>
  </View>;
}

const styles = StyleSheet.create({ art: { alignItems: "center", justifyContent: "center" } });
