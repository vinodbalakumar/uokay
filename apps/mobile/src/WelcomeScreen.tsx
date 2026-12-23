import { Ionicons } from "@expo/vector-icons";
import React, { useRef } from "react";
import { ScrollView, StyleSheet, View, useWindowDimensions, type LayoutChangeEvent, type LayoutRectangle } from "react-native";
import { LocalizedPressable as Pressable, LocalizedText as Text } from "./localization";
import { colors, radius, spacing, typography } from "./theme";
import { UOkayLogo } from "./UOkayLogo";
import { fitLogoWithinBounds, LOGO_ASPECT_RATIO, LOGO_IMAGE_HEIGHT, LOGO_IMAGE_WIDTH } from "./splash-layout";
import { AgeIndicator } from "./OnboardingHeader";
import type { LegalDocument } from "./LegalDocumentSheet";

const WELCOME_LOGO_SIZE = fitLogoWithinBounds(120, 44);

type Props = {
  onGetStarted: () => void;
  onAbout: () => void;
  onLegal: (document: LegalDocument) => void;
  startupError?: string | null;
  retryingStartup?: boolean;
  onRetryStartup?: () => void;
};

function WelcomeHeader({ onHeaderLayout, onLogoLayout, onAgeLayout }: {
  onHeaderLayout?: (event: LayoutChangeEvent) => void;
  onLogoLayout?: (event: LayoutChangeEvent) => void;
  onAgeLayout?: (event: LayoutChangeEvent) => void;
}) {
  return (
    <View onLayout={onHeaderLayout} style={styles.header}>
      <View style={styles.headerLogo}>
        <UOkayLogo width={WELCOME_LOGO_SIZE.width} height={WELCOME_LOGO_SIZE.height} onLayout={onLogoLayout} />
      </View>
      <AgeIndicator onLayout={onAgeLayout} />
    </View>
  );
}

function WelcomeIllustration({ compact }: { compact: boolean }) {
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[styles.illustration, compact && styles.illustrationCompact]}
    >
      <View style={styles.illustrationHalo} />
      <View style={styles.pinkBubble}>
        <Ionicons name="chatbubble-ellipses" size={compact ? 58 : 68} color={colors.primary} />
      </View>
      <View style={styles.blueBubble}>
        <Ionicons name="chatbubble" size={compact ? 48 : 56} color={colors.secondary} />
      </View>
      <View style={styles.audioBadge}>
        <Ionicons name="call" size={15} color={colors.primaryPressed} />
      </View>
      <View style={styles.videoBadge}>
        <Ionicons name="videocam" size={16} color={colors.secondaryPressed} />
      </View>
      <Ionicons name="heart" size={15} color={colors.accent} style={styles.heart} />
    </View>
  );
}

function FeatureHighlight({ icon, label, tone }: { icon: keyof typeof Ionicons.glyphMap; label: string; tone: "pink" | "blue" | "lavender" }) {
  const toneStyle = tone === "pink" ? styles.featurePink : tone === "blue" ? styles.featureBlue : styles.featureLavender;
  const iconColor = tone === "blue" ? colors.secondaryPressed : tone === "lavender" ? colors.accent : colors.primaryPressed;
  return (
    <View style={[styles.featureHighlight, toneStyle]}>
      <Ionicons name={icon} size={17} color={iconColor} />
      <Text style={styles.featureText}>{label}</Text>
    </View>
  );
}

export function WelcomeScreen({ onGetStarted, onAbout, onLegal, startupError, retryingStartup = false, onRetryStartup }: Props) {
  const { width: deviceWidth, height: deviceHeight } = useWindowDimensions();
  const compact = deviceWidth < 375;
  const tablet = deviceWidth >= 768;
  const getStartedLock = useRef(false);
  const welcomeLayoutLogged = useRef(false);
  const [headerBounds, setHeaderBounds] = React.useState<LayoutRectangle | null>(null);
  const [logoBounds, setLogoBounds] = React.useState<LayoutRectangle | null>(null);
  const [ageBounds, setAgeBounds] = React.useState<LayoutRectangle | null>(null);

  React.useEffect(() => {
    if (!headerBounds || !logoBounds || !ageBounds || welcomeLayoutLogged.current) return;
    welcomeLayoutLogged.current = true;
    if (__DEV__) console.info("[uokay:welcome-layout]", {
      timestamp: Date.now(),
      deviceLogicalSize: { width: deviceWidth, height: deviceHeight },
      headerContainer: headerBounds,
      logoRenderedBounds: logoBounds,
      ageBadgeBounds: ageBounds,
      logoSourcePixels: { width: LOGO_IMAGE_WIDTH, height: LOGO_IMAGE_HEIGHT },
      logoAspectRatio: LOGO_ASPECT_RATIO,
    });
  }, [headerBounds, logoBounds, ageBounds, deviceWidth, deviceHeight]);

  const handleGetStarted = () => {
    if (getStartedLock.current) return;
    getStartedLock.current = true;
    onGetStarted();
  };

  return (
    <ScrollView
      testID="welcome-screen"
      style={styles.scroll}
      contentContainerStyle={[styles.page, tablet && styles.pageTablet]}
      showsVerticalScrollIndicator={false}
    >
      <View style={[styles.content, tablet && styles.contentTablet]}>
        <WelcomeHeader
          onHeaderLayout={event => setHeaderBounds(event.nativeEvent.layout)}
          onLogoLayout={event => setLogoBounds(event.nativeEvent.layout)}
          onAgeLayout={event => setAgeBounds(event.nativeEvent.layout)}
        />

        {startupError ? (
          <View style={styles.startupRecovery}>
            <Text accessibilityRole="alert" style={styles.startupRecoveryText}>{startupError}</Text>
            {onRetryStartup && (
              <Pressable accessibilityRole="button" disabled={retryingStartup} onPress={onRetryStartup} style={styles.startupRetry}>
                <Text style={styles.startupRetryText}>{retryingStartup ? "Retrying…" : "Retry"}</Text>
              </Pressable>
            )}
          </View>
        ) : null}

        <View style={styles.hero}>
          <WelcomeIllustration compact={compact} />
          <Text style={[styles.heroTitle, compact && styles.heroTitleCompact]}>
            A little less scrolling.{"\n"}
            A lot more <Text style={styles.heroAccent}>talking.</Text>
          </Text>
          <Text style={styles.heroDescription}>
            Meet someone new, share a moment, and leave the day a little brighter.
          </Text>
        </View>

        <View style={styles.featuresRow}>
          <FeatureHighlight icon="call-outline" label="Audio Calls" tone="pink" />
          <FeatureHighlight icon="videocam-outline" label="Video Calls" tone="blue" />
          <FeatureHighlight icon="people-outline" label="Group Rooms" tone="lavender" />
        </View>

        <View style={styles.actionSection}>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ disabled: getStartedLock.current }}
            disabled={getStartedLock.current}
            onPress={handleGetStarted}
            style={({ pressed }) => [styles.primaryButton, pressed && !getStartedLock.current && styles.primaryButtonPressed]}
          >
            <Ionicons name="call-outline" size={19} color={colors.surface} />
            <Text style={styles.primaryButtonText}>Let’s Go</Text>
          </Pressable>
          <Pressable accessibilityRole="button" onPress={onAbout} style={styles.aboutLink}>
            <Text style={styles.aboutLinkText}>Get to know UOkay</Text>
            <Ionicons name="arrow-forward" size={17} color={colors.secondaryPressed} />
          </Pressable>
        </View>

        <View style={styles.footer}>
          <View style={styles.adultNotice}>
            <Ionicons name="shield-checkmark-outline" size={17} color={colors.primaryPressed} />
            <Text style={styles.adultText}>Adults only · Your pace, your choice.</Text>
          </View>
          <Text style={styles.safetyNote}>Verify your phone and confirm you’re 18 or older.</Text>
          <View style={styles.legalLinks}>
            <Pressable accessibilityRole="link" onPress={() => onLegal("terms")}>
              <Text style={styles.legalLink}>Terms of Use</Text>
            </Pressable>
            <Text style={styles.legalSeparator}>·</Text>
            <Pressable accessibilityRole="link" onPress={() => onLegal("privacy")}>
              <Text style={styles.legalLink}>Privacy Policy</Text>
            </Pressable>
          </View>
          <Text style={styles.safetyNote}>Report or block at any time.</Text>
        </View>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1, backgroundColor: colors.background },
  page: { flexGrow: 1, paddingHorizontal: spacing.large, paddingTop: spacing.small, paddingBottom: spacing.large },
  pageTablet: { justifyContent: "center" },
  content: { width: "100%", maxWidth: 600, alignSelf: "center", gap: spacing.medium },
  contentTablet: { maxWidth: 760, gap: spacing.large },
  header: { height: 60, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  headerLogo: { width: 120, height: 44, alignItems: "flex-start", justifyContent: "center" },
  hero: { alignItems: "center", gap: spacing.small, paddingTop: spacing.xsmall },
  illustration: { width: 196, height: 184, alignItems: "center", justifyContent: "center" },
  illustrationCompact: { width: 160, height: 150 },
  illustrationHalo: { position: "absolute", width: "92%", height: "86%", borderRadius: radius.pill, backgroundColor: colors.lavenderSurface, transform: [{ rotate: "-18deg" }] },
  pinkBubble: { position: "absolute", left: 22, top: 30, transform: [{ rotate: "-6deg" }] },
  blueBubble: { position: "absolute", right: 20, bottom: 28, transform: [{ rotate: "7deg" }] },
  audioBadge: { position: "absolute", left: 22, bottom: 16, width: 34, height: 34, alignItems: "center", justifyContent: "center", borderRadius: radius.pill, backgroundColor: colors.pinkSurface, borderWidth: 1, borderColor: colors.surface },
  videoBadge: { position: "absolute", right: 18, top: 18, width: 34, height: 34, alignItems: "center", justifyContent: "center", borderRadius: radius.pill, backgroundColor: colors.blueSurface, borderWidth: 1, borderColor: colors.surface },
  heart: { position: "absolute", right: 54, top: 6 },
  heroTitle: { width: "100%", maxWidth: 520, color: colors.textPrimary, ...typography.heroTitle, textAlign: "center", fontSize: 30, lineHeight: 36 },
  heroTitleCompact: { fontSize: 26, lineHeight: 32 },
  heroAccent: { color: colors.primary },
  heroDescription: { width: "100%", maxWidth: 450, color: colors.textSecondary, ...typography.body, textAlign: "center" },
  featuresRow: { flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: spacing.xsmall, marginTop: spacing.xsmall },
  featureHighlight: { minHeight: 38, minWidth: 100, flexGrow: 1, flexBasis: 100, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 5, paddingHorizontal: spacing.small, paddingVertical: 6, borderRadius: radius.pill },
  featurePink: { backgroundColor: colors.pinkSurface },
  featureBlue: { backgroundColor: colors.blueSurface },
  featureLavender: { backgroundColor: colors.lavenderSurface },
  featureText: { color: colors.textSecondary, ...typography.caption, fontWeight: "600" },
  actionSection: { gap: spacing.xsmall, paddingTop: spacing.small },
  primaryButton: { minHeight: 56, width: "100%", flexDirection: "row", alignItems: "center", justifyContent: "center", gap: spacing.small, borderRadius: 16, backgroundColor: colors.primaryButton, paddingHorizontal: spacing.large },
  primaryButtonPressed: { backgroundColor: colors.primaryPressed, opacity: 0.96 },
  primaryButtonText: { color: colors.surface, ...typography.button },
  aboutLink: { minHeight: 42, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: spacing.xsmall },
  aboutLinkText: { color: colors.secondaryPressed, ...typography.label, fontWeight: "700" },
  footer: { alignItems: "center", gap: spacing.xsmall, paddingTop: spacing.small },
  adultNotice: { minHeight: 34, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: spacing.small },
  adultText: { color: colors.textPrimary, ...typography.label },
  safetyNote: { color: colors.textMuted, ...typography.caption, textAlign: "center" },
  legalLinks: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: spacing.small, minHeight: 30 },
  legalLink: { color: colors.primaryPressed, ...typography.caption, fontWeight: "700", textDecorationLine: "underline" },
  legalSeparator: { color: colors.textMuted, ...typography.caption },
  startupRecovery: { alignItems: "center", gap: spacing.xsmall, borderRadius: radius.card, backgroundColor: colors.pinkSurface, padding: spacing.small },
  startupRecoveryText: { color: colors.textPrimary, ...typography.caption, textAlign: "center" },
  startupRetry: { minHeight: 36, justifyContent: "center", paddingHorizontal: spacing.large },
  startupRetryText: { color: colors.secondaryPressed, ...typography.label, fontWeight: "700" },
});
