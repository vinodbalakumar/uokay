import React, { useEffect, useRef, useState } from "react";
import { AccessibilityInfo, Animated, StyleSheet, View } from "react-native";
import { LocalizedText as Text } from "./localization";
import { colors } from "./theme";

export function useReducedMotion(active: boolean) {
  const [reduced, setReduced] = useState(true);
  useEffect(() => {
    if (!active) return;
    let mounted = true;
    let changed = false;
    setReduced(true);
    const subscription = AccessibilityInfo.addEventListener("reduceMotionChanged", value => { changed = true; setReduced(value); });
    void AccessibilityInfo.isReduceMotionEnabled().then(value => {
      if (mounted && !changed) setReduced(value);
    }).catch(() => undefined);
    return () => { mounted = false; subscription.remove(); };
  }, [active]);
  return reduced;
}

/** An app-generated availability indicator, never a message actually sent by the member. */
export function FavouriteReadyBadge({ reducedMotion, compact = false }: { reducedMotion: boolean; compact?: boolean }) {
  const wave = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    wave.setValue(0);
    if (reducedMotion) return;
    // A brief greeting on appearance and a quiet replay after a long pause, so a
    // below-fold Home favorite still visibly waves when the owner scrolls to it.
    const greeting = Animated.sequence([1, -0.65, 1, -0.65, 0].map(toValue =>
      Animated.timing(wave, { toValue, duration: 155, useNativeDriver: true, isInteraction: false })));
    greeting.start();
    const replay = setInterval(() => { greeting.reset(); greeting.start(); }, 6500);
    return () => { clearInterval(replay); greeting.stop(); wave.stopAnimation(); wave.setValue(0); };
  }, [wave, reducedMotion]);
  const rotation = wave.interpolate({ inputRange: [-1, 0, 1], outputRange: ["-20deg", "0deg", "25deg"] });
  return <View testID="favourite-ready-badge" style={[styles.badge, compact && styles.compact]}>
    <Animated.View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ transform: [{ rotate: rotation }] }}><Text translateContent={false} style={styles.hand}>👋</Text></Animated.View>
    <Text style={styles.label}>Ready to talk</Text>
  </View>;
}
const styles = StyleSheet.create({
  badge: { alignSelf: "flex-start", maxWidth: "100%", flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 6, paddingVertical: 4, borderRadius: 9, backgroundColor: colors.pinkSurfaceSoft, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.pinkBorder },
  compact: { alignSelf: "center", paddingHorizontal: 5, gap: 3 },
  hand: { fontSize: 17 },
  label: { flexShrink: 1, color: colors.primaryButton, fontSize: 11, fontWeight: "700" },
});
