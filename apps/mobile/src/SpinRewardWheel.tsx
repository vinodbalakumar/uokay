import React, { useEffect, useMemo, useRef, useState } from "react";
import { AccessibilityInfo, Animated, Easing, StyleSheet, View, useWindowDimensions } from "react-native";
import Svg, { Circle, Defs, G, LinearGradient, Path, Stop, Text as SvgText, TSpan } from "react-native-svg";
import { colors } from "./theme";
import { getWheelTargetRotation, nextWheelRotation, orderedWheelRewards } from "./spin-wheel-target";
import { UOkayLogo } from "./UOkayLogo";

export type SpinRewardWheelOption = { id?: string; credits: number; weightBasisPoints: number; displayName?: string; color?: string; sortOrder?: number };
export type SpinWheelClaimResult = { id: string; rewardId?: string | null; credits: number };

type Props = {
  rewards: readonly SpinRewardWheelOption[];
  result: SpinWheelClaimResult | null;
  onAnimationComplete: () => void;
  maxSize?: number;
  testMode?: boolean;
};

const SEGMENT_COLORS = ["#F9DCE9", "#EAE1F7", "#FFF8FC", "#DDEAFF", "#F0E4FA", "#F9E8E2"];
export const SPIN_ANIMATION_MS = 4600;

/** Equal visual segments; probabilities are shown separately, never inferred from artwork. */
export function SpinRewardWheel({ rewards, result, onAnimationComplete, maxSize = 392, testMode = false }: Props) {
  const { width } = useWindowDimensions();
  const size = Math.max(1, Math.min(392, width - 36, maxSize));
  const center = size / 2;
  const outerRadius = size * 0.437;
  const labelRadius = outerRadius * 0.72;
  const rotation = useRef(new Animated.Value(0)).current;
  const currentRotation = useRef(0);
  const completed = useRef<string | null>(null);
  const completeRef = useRef(onAnimationComplete);
  completeRef.current = onAnimationComplete;
  const [reducedMotion, setReducedMotion] = useState(false);
  useEffect(() => {
    let active = true;
    void AccessibilityInfo.isReduceMotionEnabled().then(enabled => { if (active) setReducedMotion(enabled); });
    const subscription = AccessibilityInfo.addEventListener("reduceMotionChanged", setReducedMotion);
    return () => { active = false; subscription.remove(); };
  }, []);
  const safeRewards = useMemo(() => orderedWheelRewards(rewards), [rewards]);
  const targetOffset = result ? getWheelTargetRotation(safeRewards, result.rewardId, result.credits) : null;
  // Outcome ID is the animation identity; frequent countdown/status renders must not restart it.
  useEffect(() => {
    if (!result || completed.current === result.id) return;
    if (targetOffset === null) { completed.current = result.id; completeRef.current(); return; }
    const final = nextWheelRotation(currentRotation.current, targetOffset);
    if (reducedMotion) {
      rotation.setValue(final);
      currentRotation.current = final;
      completed.current = result.id;
      completeRef.current();
      return;
    }
    const animation = Animated.timing(rotation, {
      toValue: final,
      duration: SPIN_ANIMATION_MS,
      easing: Easing.bezier(0.20, 0.05, 0.14, 1),
      useNativeDriver: true,
    });
    animation.start(({ finished }) => {
      if (finished) {
        currentRotation.current = final;
        completed.current = result.id;
        completeRef.current();
      }
    });
    return () => animation.stop();
  }, [result?.id, targetOffset, rotation, reducedMotion]);

  const rotate = rotation.interpolate({ inputRange: [0, 360], outputRange: ["0deg", "360deg"], extrapolate: "extend" });
  const count = safeRewards.length;

  return <View style={[styles.container, { width: size, height: size + 20 }]}>
    <View pointerEvents="none" style={styles.pointerOuter} /><View pointerEvents="none" style={styles.pointer} />
    <Animated.View accessibilityRole="image" accessibilityLabel={testMode ? "Test-only wheel. No prizes or UCoins." : count ? `Prize wheel with ${count} server-configured rewards: ${safeRewards.map(reward => reward.displayName ?? segmentText(reward.credits)).join(", ")}. Actual chances are in Prizes and Rules.` : "Reward wheel unavailable until the server provides rewards"} style={[styles.wheel, { width: size, height: size, borderRadius: size / 2, transform: [{ rotate }] }]}>
      <Svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        <Defs>
          <LinearGradient id="premium-gold-rim" x1="0" y1="0" x2="1" y2="1"><Stop offset="0" stopColor="#FFF5CA" /><Stop offset="0.25" stopColor="#BE8533" /><Stop offset="0.47" stopColor="#FFEBA4" /><Stop offset="0.73" stopColor="#C48A2E" /><Stop offset="1" stopColor="#895A19" /></LinearGradient>
          <LinearGradient id="coin-metal" x1="0" y1="0" x2="1" y2="1"><Stop offset="0" stopColor="#FFED9C"/><Stop offset="0.52" stopColor="#EFB647"/><Stop offset="1" stopColor="#A66A20"/></LinearGradient>
          <LinearGradient id="center-hub" x1="0" y1="0" x2="1" y2="1"><Stop offset="0" stopColor="#FFFFFF"/><Stop offset="1" stopColor="#F7DCEA"/></LinearGradient>
        </Defs>
        <Circle cx={center} cy={center} r={size * 0.48} fill="url(#premium-gold-rim)" />
        {count === 0 ? <Circle cx={center} cy={center} r={outerRadius} fill={colors.pinkSurface} /> : safeRewards.map((reward, index) => {
          const sweep = 360 / count;
          const start = -90 + index * sweep;
          const end = start + sweep;
          const startPoint = point(outerRadius, start, center);
          const endPoint = point(outerRadius, end, center);
          const labelPoint = point(labelRadius, start + sweep / 2, center);
          const fill = SEGMENT_COLORS[index % SEGMENT_COLORS.length];
          const path = `M ${center} ${center} L ${startPoint.x} ${startPoint.y} A ${outerRadius} ${outerRadius} 0 ${sweep > 180 ? 1 : 0} 1 ${endPoint.x} ${endPoint.y} Z`;
          const labelLines = testMode ? ["TEST", reward.displayName ?? "-"] : reward.credits === 0 ? ["Better", "Luck"] : [String(reward.credits), "UCoins"];
          const labelFontSize = Math.max(8, Math.min(14, size * (count > 8 ? 0.032 : 0.043)));
          const coinRadius = size * 0.038;
          return <G key={reward.id ?? `${index}-${reward.credits}`}>
            {count === 1 ? <Circle cx={center} cy={center} r={outerRadius} fill={fill} /> : <Path d={path} fill={fill} stroke="#FFFFFF" strokeWidth={2} />}
            {reward.credits > 0 && count <= 10 ? <G>
              <Circle cx={labelPoint.x} cy={labelPoint.y - labelFontSize * 1.2} r={coinRadius} fill="url(#coin-metal)" stroke="#B67824" strokeWidth={1.1} />
              <Circle cx={labelPoint.x} cy={labelPoint.y - labelFontSize * 1.2} r={coinRadius * 0.75} fill="none" stroke="#FFF2B1" strokeWidth={1.2} />
              <SvgText x={labelPoint.x} y={labelPoint.y - labelFontSize * 1.2 + coinRadius * 0.4} fill="#8C551A" fontSize={coinRadius * 1.0} fontWeight="900" textAnchor="middle">U</SvgText>
            </G> : null}
            <SvgText x={labelPoint.x} y={labelPoint.y + (reward.credits > 0 && count <= 10 ? labelFontSize * 0.6 : -3)} fill="#221B38" fontSize={labelFontSize} fontWeight="900" textAnchor="middle">
              <TSpan x={labelPoint.x} dy={0}>{labelLines[0]}</TSpan>
              <TSpan x={labelPoint.x} dy={labelFontSize}>{labelLines[1]}</TSpan>
            </SvgText>
          </G>;
        })}
        <Circle cx={center} cy={center} r={outerRadius + size * 0.011} fill="none" stroke="#FFF0B2" strokeWidth={size * 0.009} />
        {Array.from({ length: 30 }, (_, index) => {
          const light = point(size * 0.462, -90 + index * 12, center);
          return <Circle key={`bulb-${index}`} cx={light.x} cy={light.y} r={size * 0.0085} fill={index % 3 === 0 ? "#FFFCE1" : "#FFE9A1"} stroke="#C98B35" strokeWidth={0.5} />;
        })}
        <Circle cx={center} cy={center} r={size * 0.14} fill="url(#premium-gold-rim)" />
        <Circle cx={center} cy={center} r={size * 0.118} fill="url(#center-hub)" stroke="#FFFFFF" strokeWidth={2} />
      </Svg>
    </Animated.View>
    <UOkayLogo variant="light" width={size * 0.19} height={size * 0.105} style={{ position: "absolute", left: size * 0.405, top: size * 0.447 + 10 }} />
  </View>;
}

function segmentText(credits: number) { return credits === 0 ? "Better Luck" : `${credits} UCoins`; }
function point(radius: number, degrees: number, center: number) {
  const radians = degrees * Math.PI / 180;
  return { x: center + radius * Math.cos(radians), y: center + radius * Math.sin(radians) };
}
const styles = StyleSheet.create({
  container: { alignItems: "center", justifyContent: "center", marginTop: 8, marginBottom: 0 },
  wheel: { backgroundColor: colors.background, elevation: 7, shadowColor: "#986A36", shadowOpacity: 0.22, shadowRadius: 13, shadowOffset: { width: 0, height: 6 } },
  pointerOuter: { position: "absolute", top: 0, left: "50%", transform: [{ translateX: -18 }], zIndex: 3, width: 0, height: 0, borderLeftWidth: 18, borderRightWidth: 18, borderTopWidth: 35, borderLeftColor: "transparent", borderRightColor: "transparent", borderTopColor: "#92581C" },
  pointer: { position: "absolute", top: 3, left: "50%", transform: [{ translateX: -13 }], zIndex: 4, width: 0, height: 0, borderLeftWidth: 13, borderRightWidth: 13, borderTopWidth: 27, borderLeftColor: "transparent", borderRightColor: "transparent", borderTopColor: "#FFDA7A" },
});
