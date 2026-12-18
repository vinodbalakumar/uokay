import React, { useEffect, useMemo, useRef } from "react";
import { Animated, Easing, StyleSheet, View, useWindowDimensions } from "react-native";
import Svg, { Circle, Line, Path, Text as SvgText, TSpan } from "react-native-svg";
import { colors } from "./theme";

export type SpinRewardWheelOption = { id?: string; credits: number; weightBasisPoints: number; displayName?: string; color?: string; sortOrder?: number };
export type SpinWheelClaimResult = { id: string; rewardId?: string | null; credits: number };

type Props = {
  rewards: readonly SpinRewardWheelOption[];
  result: SpinWheelClaimResult | null;
  onAnimationComplete: () => void;
  maxSize?: number;
};

const SEGMENT_COLORS = [colors.primary, colors.accent, colors.secondary, colors.warning, colors.success, colors.lavenderSurface];

/** A probability weighted wheel: the displayed segments and their odds always come from SpinStatus. */
export function SpinRewardWheel({ rewards, result, onAnimationComplete, maxSize = 392 }: Props) {
  const { width } = useWindowDimensions();
  const size = Math.max(1, Math.min(392, width - 100, maxSize));
  const center = size / 2;
  const outerRadius = size / 2 - 20;
  const labelRadius = outerRadius * 0.61;
  const rotation = useRef(new Animated.Value(0)).current;
  const safeRewards = useMemo(
    () => rewards.filter(reward => Number.isFinite(reward.credits) && reward.credits >= 0 && Number.isInteger(reward.weightBasisPoints) && reward.weightBasisPoints > 0).sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0)),
    [rewards],
  );

  useEffect(() => {
    if (!result || safeRewards.length === 0) return;
    // Credits are the server-authorized result. If the configuration has duplicate values,
    // stop on the first matching configured outcome rather than inventing an outcome.
    const selectedIndex = result.rewardId
      ? safeRewards.findIndex(reward => reward.id === result.rewardId)
      : safeRewards.findIndex(reward => reward.credits === result.credits);
    if (selectedIndex < 0) { onAnimationComplete(); return; }
    const totalWeight = safeRewards.reduce((sum, reward) => sum + reward.weightBasisPoints, 0);
    const before = safeRewards.slice(0, selectedIndex).reduce((sum, reward) => sum + reward.weightBasisPoints, 0);
    const selected = safeRewards[selectedIndex];
    const selectedCenter = ((before + selected.weightBasisPoints / 2) / totalWeight) * 360;
    const finalOffset = (360 - selectedCenter % 360) % 360;
    rotation.setValue(0);
    const animation = Animated.timing(rotation, {
      toValue: 360 * 5 + finalOffset,
      duration: 4500,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    });
    animation.start(({ finished }) => { if (finished) onAnimationComplete(); });
    return () => animation.stop();
  }, [result?.id, result?.credits, safeRewards, rotation, onAnimationComplete]);

  const rotate = rotation.interpolate({ inputRange: [0, 2160 + 360], outputRange: ["0deg", "2520deg"] });
  const totalWeight = safeRewards.reduce((sum, reward) => sum + reward.weightBasisPoints, 0);
  const count = safeRewards.length;

  return <View style={[styles.container, { width: size, height: size + 20 }]}>
    <View style={styles.pointerOuter} /><View style={styles.pointer} />
    <Animated.View accessibilityRole="image" accessibilityLabel={count ? `Prize wheel with ${count} configured reward segments` : "Reward wheel unavailable until the server provides rewards"} style={[styles.wheel, { width: size, height: size, borderRadius: size / 2, transform: [{ rotate }] }]}>
      <Svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        {count === 0 ? <Circle cx={center} cy={center} r={outerRadius} fill={colors.pinkSurface} /> : count === 1 ? <>
          <Circle cx={center} cy={center} r={outerRadius} fill={SEGMENT_COLORS[0]} />
          <SvgText x={center} y={center - labelRadius} fill={colors.white} fontSize={14} fontWeight="900" textAnchor="middle">{segmentText(safeRewards[0].credits)}</SvgText>
        </> : safeRewards.map((reward, index) => {
          const before = safeRewards.slice(0, index).reduce((sum, option) => sum + option.weightBasisPoints, 0);
          const sweep = (reward.weightBasisPoints / totalWeight) * 360;
          const start = -90 + (before / totalWeight) * 360;
          const end = start + sweep;
          const startPoint = point(outerRadius, start, center);
          const endPoint = point(outerRadius, end, center);
          const labelPoint = point(labelRadius, start + sweep / 2, center);
          const fill = safeColor(reward.color) ?? SEGMENT_COLORS[index % SEGMENT_COLORS.length];
          const path = `M ${center} ${center} L ${startPoint.x} ${startPoint.y} A ${outerRadius} ${outerRadius} 0 ${sweep > 180 ? 1 : 0} 1 ${endPoint.x} ${endPoint.y} Z`;
          const labelLines = reward.credits === 0 ? ["Better", "Luck"] : [String(reward.credits), "UCoins"];
          const labelFontSize = Math.max(8, Math.min(11, size * 0.034));
          return <React.Fragment key={`${index}-${reward.credits}`}>
            <Path d={path} fill={fill} stroke={colors.white} strokeWidth={3} />
            {sweep > 26 ? <>
              {reward.credits > 0 && sweep > 34 ? <>
                <Circle cx={labelPoint.x} cy={labelPoint.y - 11} r={size * 0.035} fill={colors.coins} stroke={colors.white} strokeWidth={2} />
                <SvgText x={labelPoint.x} y={labelPoint.y - 8} fill={colors.coinText} fontSize={size * 0.035} fontWeight="900" textAnchor="middle">U</SvgText>
              </> : null}
              <SvgText x={labelPoint.x} y={labelPoint.y + (reward.credits > 0 && sweep > 34 ? 17 : -1)} fill={colors.white} fontSize={labelFontSize} fontWeight="900" textAnchor="middle" alignmentBaseline="middle">
                <TSpan x={labelPoint.x} dy={0}>{labelLines[0]}</TSpan>
                <TSpan x={labelPoint.x} dy={labelFontSize + 1}>{labelLines[1]}</TSpan>
              </SvgText>
            </> : null}
          </React.Fragment>;
        })}
        {count > 1 ? Array.from({ length: count }, (_, index) => {
          const before = safeRewards.slice(0, index).reduce((sum, reward) => sum + reward.weightBasisPoints, 0);
          const edge = point(outerRadius, -90 + (before / totalWeight) * 360, center);
          return <Line key={`divider-${index}`} x1={center} y1={center} x2={edge.x} y2={edge.y} stroke={colors.white} strokeWidth={2} />;
        }) : null}
        <Circle cx={center} cy={center} r={outerRadius + 9} fill="none" stroke={colors.coins} strokeWidth={size * 0.035} />
        <Circle cx={center} cy={center} r={outerRadius + 14} fill="none" stroke={colors.coinText} strokeWidth={2} />
        {Array.from({ length: 24 }, (_, index) => {
          const light = point(outerRadius + 9, -90 + index * 15, center);
          return <Circle key={`bulb-${index}`} cx={light.x} cy={light.y} r={index % 2 === 0 ? size * 0.013 : size * 0.009} fill={index % 2 === 0 ? colors.white : colors.coins} />;
        })}
        <Circle cx={center} cy={center} r={size * 0.13} fill={colors.white} stroke={colors.coins} strokeWidth={size * 0.018} />
        <Circle cx={center} cy={center} r={size * 0.105} fill={colors.primaryButton} stroke={colors.white} strokeWidth={2} />
        <SvgText x={center} y={center + size * 0.027} fill={colors.white} fontSize={size * 0.074} fontWeight="900" textAnchor="middle">SPIN</SvgText>
      </Svg>
    </Animated.View>
  </View>;
}

function segmentText(credits: number) { return credits === 0 ? "Better Luck" : `${credits} UCoins`; }
function safeColor(value?: string) {
  return value && /^#[0-9a-f]{6}$/i.test(value) ? value : undefined;
}
function point(radius: number, degrees: number, center: number) {
  const radians = degrees * Math.PI / 180;
  return { x: center + radius * Math.cos(radians), y: center + radius * Math.sin(radians) };
}

const styles = StyleSheet.create({
  container: { alignItems: "center", justifyContent: "center", marginTop: 6, marginBottom: 0 },
  wheel: { backgroundColor: colors.background, borderWidth: 5, borderColor: colors.white, overflow: "hidden", elevation: 9, shadowColor: colors.primaryButton, shadowOpacity: 0.22, shadowRadius: 15, shadowOffset: { width: 0, height: 7 } },
  pointerOuter: { position: "absolute", top: -4, left: "50%", transform: [{ translateX: -17 }], zIndex: 3, width: 0, height: 0, borderLeftWidth: 17, borderRightWidth: 17, borderTopWidth: 31, borderLeftColor: "transparent", borderRightColor: "transparent", borderTopColor: colors.white },
  pointer: { position: "absolute", top: -1, left: "50%", transform: [{ translateX: -12 }], zIndex: 4, width: 0, height: 0, borderLeftWidth: 12, borderRightWidth: 12, borderTopWidth: 24, borderLeftColor: "transparent", borderRightColor: "transparent", borderTopColor: colors.primary },
});
