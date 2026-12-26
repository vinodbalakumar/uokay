import React from "react";
import { View, type StyleProp, type ViewStyle } from "react-native";
import Svg, { Circle, Defs, G, LinearGradient, Path, Rect, Stop } from "react-native-svg";
import { colors } from "./theme";

/** Original editorial category artwork. Abstract symbols, never profile photos or live participant claims. */
export function RoomFeatureArtwork({ kind, style }: { kind: "flirt" | "spotlight"; style?: StyleProp<ViewStyle> }) {
  return <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={style}>
    <Svg width="100%" height="100%" viewBox="0 0 160 128" preserveAspectRatio="xMidYMid slice" accessible={false}>
      <Defs>
        <LinearGradient id="roomBackground" x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor={kind === "flirt" ? colors.roomFeature.flirtHero : colors.textPrimary} />
          <Stop offset="1" stopColor={kind === "flirt" ? colors.roomFeature.flirtGradientEnd : colors.roomFeature.spotlightIndigo} />
        </LinearGradient>
        <LinearGradient id="roomAccent" x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor={kind === "flirt" ? colors.roomFeature.flirtPeach : colors.blueSurface} />
          <Stop offset="1" stopColor={kind === "flirt" ? colors.roomFeature.flirtRose : colors.roomFeature.spotlightBlue} />
        </LinearGradient>
        <LinearGradient id="spotlightBeam" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={colors.roomFeature.spotlightBeam} stopOpacity={0.65} />
          <Stop offset="1" stopColor={colors.roomFeature.spotlightBeam} stopOpacity={0.08} />
        </LinearGradient>
      </Defs>
      <Rect width={160} height={128} fill="url(#roomBackground)" />
      {kind === "flirt" ? <>
        <Circle cx={13} cy={105} r={56} fill="none" stroke={colors.roomFeature.flirtPeach} strokeOpacity={0.11} strokeWidth={1.2} />
        <Circle cx={146} cy={12} r={45} fill="none" stroke={colors.roomFeature.flirtPeach} strokeOpacity={0.18} strokeWidth={1.2} />
        <Circle cx={146} cy={12} r={57} fill="none" stroke={colors.roomFeature.flirtPeach} strokeOpacity={0.11} strokeWidth={1.2} />
        <Path d="M18 44 Q25 35 32 44 M14 39 Q25 25 36 39 M124 83 Q131 74 138 83 M120 78 Q131 64 142 78" stroke={colors.coins} strokeWidth={1.6} strokeLinecap="round" fill="none" opacity={0.78} />
        <G transform="rotate(-8 58 54)">
          <Path d="M30 33 H77 Q87 33 87 44 V61 Q87 72 77 72 H54 L42 84 V72 H40 Q30 72 30 61 Z" fill={colors.textPrimary} opacity={0.3} transform="translate(2 4)" />
          <Path d="M30 33 H77 Q87 33 87 44 V61 Q87 72 77 72 H54 L42 84 V72 H40 Q30 72 30 61 Z" fill="url(#roomAccent)" stroke={colors.roomFeature.flirtBubbleBorder} strokeWidth={1.4} />
          <Path d="M43 54 L47 54 L51 45 L55 62 L60 48 L64 54 H74" stroke={colors.roomFeature.flirtAudioStroke} fill="none" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" />
        </G>
        <G transform="rotate(7 99 78)">
          <Path d="M74 57 H121 Q131 57 131 68 V86 Q131 96 121 96 H115 V108 L101 96 H84 Q74 96 74 86 Z" fill={colors.roomFeature.flirtBubbleShadow} opacity={0.36} transform="translate(3 4)" />
          <Path d="M74 57 H121 Q131 57 131 68 V86 Q131 96 121 96 H115 V108 L101 96 H84 Q74 96 74 86 Z" fill={colors.roomFeature.flirtBubbleSurface} stroke={colors.roomFeature.flirtPeach} strokeWidth={1.3} />
          <Path d="M103 88 C99 84 90 79 90 73 C90 67 98 65 103 71 C108 65 116 67 116 73 C116 79 107 84 103 88 Z" fill={colors.primaryButton} opacity={0.9} />
        </G>
        <Circle cx={106} cy={26} r={2.5} fill={colors.coins} />
        <Circle cx={50} cy={108} r={2} fill={colors.coins} />
      </> : <>
        <Circle cx={80} cy={58} r={51} stroke={colors.blueBorder} strokeWidth={1} fill="none" opacity={0.13} />
        <Circle cx={80} cy={58} r={41} stroke={colors.blueBorder} strokeWidth={1} fill="none" opacity={0.2} />
        <Path d="M27 7 H47 L102 107 H18 Z" fill="url(#spotlightBeam)" />
        <Path d="M112 7 H132 L142 107 H62 Z" fill="url(#spotlightBeam)" />
        <Path d="M17 104 H143 L153 117 H7 Z" fill={colors.roomFeature.spotlightStage} opacity={0.8} />
        <Rect x={63} y={36} width={34} height={51} rx={17} fill="url(#roomAccent)" stroke={colors.blueSurface} strokeWidth={1.3} />
        <Path d="M70 46 H90 M70 54 H90 M70 62 H90" stroke={colors.roomFeature.spotlightIndigo} strokeWidth={2.3} strokeLinecap="round" opacity={0.8} />
        <Path d="M55 66 V70 A25 25 0 0 0 105 70 V66 M80 95 V105 M67 105 H93" fill="none" stroke={colors.roomFeature.spotlightMicStand} strokeWidth={3.4} strokeLinecap="round" />
        <Path d="M124 42 L127 50 L135 53 L127 56 L124 64 L121 56 L113 53 L121 50 Z M40 74 L42 80 L48 82 L42 84 L40 90 L38 84 L32 82 L38 80 Z" fill={colors.roomFeature.goldHighlight} />
        <Circle cx={111} cy={28} r={2} fill={colors.roomFeature.goldHighlight} />
        <Circle cx={52} cy={30} r={1.6} fill={colors.roomFeature.goldHighlight} />
      </>}
    </Svg>
  </View>;
}
