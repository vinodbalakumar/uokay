import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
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
  const resolvedImage = chooseAvatarImageSource(imageUri, fallbackImageUri, failedPrimaryUri, failedFallbackUri);
  useEffect(() => {
    setFailedPrimaryUri(null);
    setFailedFallbackUri(null);
  }, [imageUri, fallbackImageUri, gender]);

  const label = displayName?.trim() || "UOkay member";
  const illustrationKey = parseAvatarIllustration(fallbackImageUri)?.assetKey ?? temporaryAvatarKey(gender);
  const localFallback = bundledAvatarSource(illustrationKey);
  const illustration = parseAvatarIllustration(illustrationKey);
  const originalArt = illustration
    ? <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.illustration]}><DefaultAvatarArt assetKey={illustrationKey} width={frameWidth} height={frameHeight} borderRadius={frameRadius} /></View>
    : <Ionicons accessibilityLabel={`Avatar artwork unavailable for ${label}`} name="person-circle-outline" size={Math.min(frameWidth, frameHeight) * 0.7} color={colors.textMuted} />;
  const fallback = localFallback
    ? <BundledAvatarImage key={illustrationKey} localFallback={localFallback} label={label}>{originalArt}</BundledAvatarImage>
    : originalArt;
  return (
    <View
      accessibilityLabel={`${label}${online ? ", online" : ""}`}
      accessibilityRole="image"
      style={[styles.avatar, { width: frameWidth, height: frameHeight, borderRadius: frameRadius }, variant === "portrait" && styles.portrait, style]}
    >
      {resolvedImage ? <RemoteAvatarImage
        key={`${resolvedImage.role}:${resolvedImage.uri}`}
        image={resolvedImage}
        label={label}
        onError={() => resolvedImage.role === "primary"
          ? setFailedPrimaryUri(resolvedImage.uri)
          : setFailedFallbackUri(resolvedImage.uri)}
      >{fallback}</RemoteAvatarImage> : fallback}
      {online ? <View accessibilityElementsHidden style={[styles.onlineDot, { width: onlineDotSize ?? Math.max(10, size * 0.19), height: onlineDotSize ?? Math.max(10, size * 0.19), borderRadius: size / 2, borderWidth: Math.max(1, size * 0.035) }]} /> : null}
    </View>
  );
}

// Readiness belongs to this keyed source. Loading layers are invisible, and
// once loaded the fallback unmounts so alpha cannot reveal another portrait.
function RemoteAvatarImage({ image, label, onError, children }: { image: ResolvedAvatarImage; label: string; onError: () => void; children: React.ReactNode }) {
  const [loaded, setLoaded] = useState(false);
  const mounted = useRef(false);
  useLayoutEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  return <>
    {!loaded ? children : null}
    <Image
      accessible={loaded}
      accessibilityLabel={`Profile image for ${label}`}
      onLoad={() => { if (mounted.current) setLoaded(true); }}
      onError={() => { if (mounted.current) { setLoaded(false); onError(); } }}
      resizeMode="cover"
      source={{ uri: image.uri }}
      style={[StyleSheet.absoluteFill, { opacity: loaded ? 1 : 0, backgroundColor: loaded ? colors.pinkSurface : "transparent" }]}
    />
  </>;
}

function BundledAvatarImage({ localFallback, label, children }: { localFallback: NonNullable<ReturnType<typeof bundledAvatarSource>>; label: string; children: React.ReactNode }) {
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  return <>
    {!loaded || failed ? children : null}
    {!failed ? <Image
      accessible={loaded}
      accessibilityLabel={loaded ? `Profile avatar for ${label}` : undefined}
      onLoad={() => setLoaded(true)}
      onError={() => { setLoaded(false); setFailed(true); }}
      resizeMode="cover"
      source={localFallback}
      style={[styles.bundledImage, { opacity: loaded ? 1 : 0, backgroundColor: loaded ? colors.pinkSurface : "transparent" }]}
    /> : null}
  </>;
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
