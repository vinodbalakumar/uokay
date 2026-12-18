import { StatusBar } from "expo-status-bar";
import React, { useEffect, useRef, useState } from "react";
import { Image, StyleSheet, View, useWindowDimensions, type LayoutChangeEvent } from "react-native";
import { colors } from "./theme";
import { UOkayLogo } from "./UOkayLogo";
import { getSplashLogoSize, LOGO_IMAGE_HEIGHT, LOGO_IMAGE_WIDTH } from "./splash-layout";

const BACKGROUND = require("../assets/splash-background.png");

type Props = { onVisible: (timestamp: number) => void };

export function SplashScreenView({ onVisible }: Props) {
  const { width: deviceWidth, height: deviceHeight } = useWindowDimensions();
  const [bounds, setBounds] = useState({ width: 0, height: 0 });
  const [backgroundLoaded, setBackgroundLoaded] = useState(false);
  const [logoLoaded, setLogoLoaded] = useState(false);
  const [logoLayout, setLogoLayout] = useState<{ x: number; y: number; width: number; height: number } | null>(null);
  const shown = useRef(false);
  const logoSize = getSplashLogoSize(bounds.width, bounds.height);

  useEffect(() => {
    if (shown.current) return;
    const reveal = () => {
      if (shown.current) return;
      shown.current = true;
      const timestamp = Date.now();
      if (__DEV__) {
        console.info("[uokay:splash-visible]", {
          timestamp,
          deviceLogicalSize: { width: deviceWidth, height: deviceHeight },
          parentSize: bounds,
          sourceImagePixels: { width: LOGO_IMAGE_WIDTH, height: LOGO_IMAGE_HEIGHT },
          renderedLogoBounds: logoLayout,
          logoCenter: logoLayout ? { x: logoLayout.x + logoLayout.width / 2, y: logoLayout.y + logoLayout.height / 2 } : null,
          aspectRatio: LOGO_IMAGE_WIDTH / LOGO_IMAGE_HEIGHT,
          imageAssetsLoaded: { background: backgroundLoaded, logo: logoLoaded },
        });
      }
      onVisible(timestamp);
    };

    // Root layout is enough to reveal the app. Waiting for both Image onLoad
    // callbacks can strand native devices on a blank launch screen if an image
    // event is skipped by the OS or an asset decoder.
    if (bounds.width > 0 && bounds.height > 0) {
      const frame = requestAnimationFrame(reveal);
      return () => cancelAnimationFrame(frame);
    }

    const timeout = setTimeout(reveal, 1800);
    return () => clearTimeout(timeout);
  }, [backgroundLoaded, logoLoaded, logoLayout, deviceWidth, deviceHeight, bounds, onVisible]);

  const onParentLayout = (event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    setBounds({ width, height });
  };

  return (
    <View onLayout={onParentLayout} style={styles.root}>
      <Image
        accessibilityElementsHidden
        importantForAccessibility="no"
        fadeDuration={0}
        onLoad={() => setBackgroundLoaded(true)}
        resizeMode="cover"
        source={BACKGROUND}
        style={StyleSheet.absoluteFill}
      />
      <View pointerEvents="none" style={styles.logoCenter}>
        {bounds.width > 0 && bounds.height > 0 && (
          <UOkayLogo
            variant="dark"
            width={logoSize.width}
            height={logoSize.height}
            onLoad={() => setLogoLoaded(true)}
            onLayout={(event) => setLogoLayout(event.nativeEvent.layout)}
          />
        )}
      </View>
      <StatusBar style="light" />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.splashBackground },
  logoCenter: { flex: 1, alignItems: "center", justifyContent: "center" },
});
