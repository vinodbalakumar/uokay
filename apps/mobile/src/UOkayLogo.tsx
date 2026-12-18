import React from "react";
import { Image, type ImageStyle, type LayoutChangeEvent, type StyleProp } from "react-native";
import { LOGO_ASPECT_RATIO } from "./splash-layout";

type Props = {
  variant?: "light" | "dark" | "neon";
  width: number;
  height?: number;
  style?: StyleProp<ImageStyle>;
  onLoad?: () => void;
  onLayout?: (event: LayoutChangeEvent) => void;
};

const LIGHT_LOGO = require("../assets/uokay-logo-light.png");
const DARK_LOGO = require("../assets/uokay-logo-dark.png");

export function UOkayLogo({ variant = "light", width, height = width / LOGO_ASPECT_RATIO, style, onLoad, onLayout }: Props) {
  return (
    <Image
      accessible
      accessibilityLabel="UOkay"
      fadeDuration={0}
      onLoad={onLoad}
      onLayout={onLayout}
      resizeMode="contain"
      source={variant === "dark" || variant === "neon" ? DARK_LOGO : LIGHT_LOGO}
      style={[{ width, height }, style]}
    />
  );
}

export { LOGO_ASPECT_RATIO } from "./splash-layout";
