import React, { useEffect, useState } from "react";
import { Ionicons } from "@expo/vector-icons";
import { Image, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { chooseAvatarImageSource, type ResolvedAvatarImage } from "./avatar-image";
import { DefaultAvatarArt } from "./DefaultAvatarArt";
import { parseAvatarIllustration, temporaryAvatarKey } from "./default-avatars";
import { bundledAvatarSource } from "./avatar-assets";
import { colors } from "./theme";
import type { UserGender } from "@uokay/contracts";

export type ProfileAvatarProps = {
  imageUri?: string | null;
  /** Persisted avatar used when the uploaded profile image is absent or fails. */
  fallbackImageUri?: string | null;
  displayName?: string | null;
  size?: number;
  online?: boolean;
  onlineDotSize?: number;
  gender?: UserGender | null;
  variant?: "circle" | "portrait";
  width?: number;
  height?: number;
  borderRadius?: number;
  style?: StyleProp<ViewStyle>;
};

/** Shared profile portrait with a stable, logo-free fallback for invalid or unavailable images. */
export function ProfileAvatar({ imageUri, fallbackImageUri, displayName, size = 56, online = false, onlineDotSize, gender, variant = "circle", width, height, borderRadius, style }: ProfileAvatarProps) {
  const frameWidth = width ?? size;
  const frameHeight = height ?? size;
  const frameRadius = borderRadius ?? (variant === "circle" ? Math.min(frameWidth, frameHeight) / 2 : 14);
  const [failedPrimaryUri, setFailedPrimaryUri] = useState<string | null>(null);
  const [failedFallbackUri, setFailedFallbackUri] = useState<string | null>(null);
  const [failedBundledKey, setFailedBundledKey] = useState<string | null>(null);
  const resolvedImage = chooseAvatarImageSource(imageUri, fallbackImageUri, failedPrimaryUri, failedFallbackUri);
  useEffect(() => {
    setFailedPrimaryUri(null);
    setFailedFallbackUri(null);
    setFailedBundledKey(null);
  }, [imageUri, fallbackImageUri, gender]);

  const label = displayName?.trim() || "UOkay member";
  const illustrationKey = parseAvatarIllustration(fallbackImageUri)?.assetKey ?? temporaryAvatarKey(gender);
  const localFallback = bundledAvatarSource(illustrationKey);
  const illustration = parseAvatarIllustration(illustrationKey);
  return (
    <View
      accessibilityLabel={`${label}${online ? ", online" : ""}`}
      accessibilityRole="image"
      style={[styles.avatar, { width: frameWidth, height: frameHeight, borderRadius: frameRadius }, variant === "portrait" && styles.portrait, style]}
    >
      {/* Keep the assigned illustration visible beneath network images. A stalled
          remote photo must never leave an empty avatar while Image is loading. */}
      {illustration ? <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.illustration]}><DefaultAvatarArt assetKey={illustrationKey} width={frameWidth} height={frameHeight} borderRadius={frameRadius} /></View> : null}
      {localFallback && failedBundledKey !== illustrationKey ? <Image
        accessible={!resolvedImage}
        accessibilityLabel={!resolvedImage ? `Profile avatar for ${label}` : undefined}
        onError={() => setFailedBundledKey(illustrationKey)}
        resizeMode="cover"
        source={localFallback}
        style={styles.bundledImage}
      /> : null}
      {resolvedImage ? <RemoteAvatarImage
        key={`${resolvedImage.role}:${resolvedImage.uri}`}
        image={resolvedImage}
        label={label}
        onError={() => resolvedImage.role === "primary"
          ? setFailedPrimaryUri(resolvedImage.uri)
          : setFailedFallbackUri(resolvedImage.uri)}
      /> : null}
      {!resolvedImage && !localFallback && !illustration ? <Ionicons accessibilityLabel={`Avatar artwork unavailable for ${label}`} name="person-circle-outline" size={Math.min(frameWidth, frameHeight) * 0.7} color={colors.textMuted} /> : null}
      {online ? <View accessibilityElementsHidden style={[styles.onlineDot, { width: onlineDotSize ?? Math.max(10, size * 0.19), height: onlineDotSize ?? Math.max(10, size * 0.19), borderRadius: size / 2, borderWidth: Math.max(1, size * 0.035) }]} /> : null}
    </View>
  );
}

// Readiness belongs to the keyed image, not to other profile metadata.
function RemoteAvatarImage({ image, label, onError }: { image: ResolvedAvatarImage; label: string; onError: () => void }) {
  const [loaded, setLoaded] = useState(false);
  return <Image
    accessible={loaded}
    accessibilityLabel={`Profile image for ${label}`}
    onLoad={() => setLoaded(true)}
    onError={onError}
    resizeMode="cover"
    source={{ uri: image.uri }}
    style={[StyleSheet.absoluteFill, { opacity: loaded ? 1 : 0 }]}
  />;
}

const styles = StyleSheet.create({
  avatar: { overflow: "hidden", alignItems: "center", justifyContent: "center", backgroundColor: colors.pinkSurface, borderWidth: 2, borderColor: colors.white },
  portrait: { borderWidth: 0 },
  // Bundled sources provide intrinsic dimensions; absolute offsets alone do
  // not override them. Fit the clipped circle or portrait frame instead.
  bundledImage: { ...StyleSheet.absoluteFill, width: "100%", height: "100%" },
  illustration: { alignItems: "center", justifyContent: "center" },
  onlineDot: { position: "absolute", right: 0, bottom: 1, backgroundColor: colors.success, borderColor: colors.white },
});
