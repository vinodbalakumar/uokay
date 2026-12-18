import { Ionicons } from "@expo/vector-icons";
import React from "react";
import { ScrollView, StyleSheet, View, useWindowDimensions } from "react-native";
import { LocalizedPressable as Pressable, LocalizedText as Text } from "./localization";
import { colors, radius, shadows, spacing, typography } from "./theme";
import { UOkayLogo } from "./UOkayLogo";

type Props = { onBack: () => void };

const features = [
  {
    icon: "call-outline" as const,
    title: "One to One Conversations",
    body: "Find someone new and enjoy private audio or video calls.",
    tone: "pink" as const,
  },
  {
    icon: "people-outline" as const,
    title: "Group Rooms",
    body: "Join themed rooms, talk with like-minded people and have fun.",
    tone: "blue" as const,
  },
  {
    icon: "videocam-outline" as const,
    title: "Audio & Video Calls",
    body: "Connect face to face or by voice anytime, anywhere.",
    tone: "pink" as const,
  },
];

function AppHeader({ onBack }: { onBack: () => void }) {
  return (
    <View style={styles.header}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Go back"
        hitSlop={4}
        onPress={onBack}
        style={({ pressed }) => [styles.backButton, pressed && styles.pressed]}
      >
        <Ionicons name="arrow-back" size={24} color={colors.textPrimary} />
      </Pressable>

      <View pointerEvents="none" style={styles.wordmark}>
        <UOkayLogo width={92} />
      </View>

      <View accessible accessibilityLabel="Adults 18 and older" style={styles.ageBadge}>
        <Text style={styles.ageText}>18+</Text>
      </View>
    </View>
  );
}

function ConversationIllustration({ compact }: { compact: boolean }) {
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[styles.illustration, compact && styles.illustrationCompact]}
    >
      <View style={styles.illustrationHalo} />
      <View style={styles.blueBubble}>
        <Ionicons name="chatbubble" size={compact ? 45 : 53} color={colors.secondary} />
      </View>
      <View style={styles.pinkBubble}>
        <Ionicons name="chatbubble-ellipses" size={compact ? 58 : 68} color={colors.primary} />
      </View>
      <Ionicons name="sparkles" size={compact ? 24 : 28} color={colors.primary} style={styles.sparkle} />
    </View>
  );
}

function SectionHeading({ children }: { children: string }) {
  return (
    <View style={styles.sectionHeading}>
      <Text style={styles.sectionTitle}>{children}</Text>
      <View style={styles.sectionUnderline} />
    </View>
  );
}

function FeatureCard({ item }: { item: (typeof features)[number] }) {
  const iconColor = item.tone === "pink" ? colors.primary : colors.secondary;
  const iconBackground = item.tone === "pink" ? colors.pinkSurface : colors.blueSurface;
  return (
    <View style={styles.featureCard}>
      <View style={[styles.featureIcon, { backgroundColor: iconBackground }]}>
        <Ionicons name={item.icon} size={26} color={iconColor} />
      </View>
      <View style={styles.featureCopy}>
        <Text style={styles.featureTitle}>{item.title}</Text>
        <Text style={styles.featureDescription}>{item.body}</Text>
      </View>
    </View>
  );
}

export function AboutUOkay({ onBack }: Props) {
  const { width } = useWindowDimensions();
  const compact = width < 375;

  return (
    <ScrollView
      contentContainerStyle={styles.page}
      showsVerticalScrollIndicator={false}
    >
      <View style={styles.content}>
        <AppHeader onBack={onBack} />

        <View style={styles.hero}>
          <View style={styles.heroLabel}>
            <Text style={styles.heroLabelText}>Get to Know UOkay</Text>
          </View>
          <View style={[styles.heroRow, compact && styles.heroRowCompact]}>
            <View style={styles.heroCopy}>
              <Text style={styles.heroTitle}>
                A little more about<Text style={styles.heroAccent}> UOkay</Text>
              </Text>
              <Text style={styles.heroDescription}>
                UOkay is a social communication app to meet new people, talk freely and build real connections.
              </Text>
            </View>
            <ConversationIllustration compact={compact} />
          </View>
        </View>

        <View style={styles.brandBanner}>
          <Ionicons name="heart-outline" size={27} color={colors.primary} />
          <Text style={styles.brandBannerText}>Come as you are. Talk at your pace.</Text>
        </View>

        <View style={styles.featuresSection}>
          <SectionHeading>What You Can Do</SectionHeading>
          <View style={styles.featureList}>
            {features.map(item => <FeatureCard key={item.title} item={item} />)}
          </View>
        </View>

        <View style={styles.safetyCard}>
          <View style={styles.safetyIcon}>
            <Ionicons name="shield-checkmark-outline" size={30} color={colors.secondary} />
          </View>
          <View style={styles.safetyDivider} />
          <View style={styles.safetyCopy}>
            <Text style={styles.safetyTitle}>A Safe & Respectful Community</Text>
            <Text style={styles.safetyDescription}>
              We’re committed to keeping UOkay a friendly, respectful and secure space for everyone.
            </Text>
          </View>
        </View>

        <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.bottomWaves}>
          <View style={styles.wavePink} />
          <View style={styles.waveLavender} />
          <View style={styles.waveBlue} />
        </View>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: {
    flexGrow: 1,
    width: "100%",
    backgroundColor: colors.background,
    paddingHorizontal: spacing.large,
    paddingBottom: spacing.medium,
  },
  content: {
    width: "100%",
    maxWidth: 760,
    alignSelf: "center",
    gap: spacing.large,
  },
  header: {
    height: 68,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  backButton: {
    width: 48,
    height: 48,
    borderRadius: radius.pill,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.pinkSurface,
  },
  wordmark: {
    position: "absolute",
    left: 64,
    right: 64,
    height: 68,
    alignItems: "center",
    justifyContent: "center",
  },
  ageBadge: {
    minWidth: 56,
    height: 32,
    paddingHorizontal: spacing.small,
    borderWidth: 1,
    borderColor: colors.primary,
    borderRadius: radius.pill,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.surface,
  },
  ageText: { color: colors.primary, ...typography.label, fontWeight: "700" },
  hero: { gap: spacing.medium },
  heroLabel: {
    alignSelf: "flex-start",
    minHeight: 34,
    justifyContent: "center",
    paddingHorizontal: spacing.medium,
    borderRadius: radius.pill,
    backgroundColor: colors.pinkSurface,
  },
  heroLabelText: { color: colors.primaryPressed, ...typography.label },
  heroRow: { minHeight: 190, flexDirection: "row", alignItems: "center", gap: spacing.small },
  heroRowCompact: { flexDirection: "column", alignItems: "stretch", gap: spacing.xsmall },
  heroCopy: { flex: 1, minWidth: 0, gap: spacing.medium },
  heroTitle: { color: colors.textPrimary, ...typography.heroTitle },
  heroAccent: { color: colors.primary },
  heroDescription: { color: colors.textSecondary, ...typography.body },
  illustration: { width: 132, height: 154, alignItems: "center", justifyContent: "center" },
  illustrationCompact: { width: 100, height: 116, alignSelf: "flex-end", marginTop: -spacing.xsmall },
  illustrationHalo: {
    position: "absolute",
    width: "100%",
    height: "100%",
    borderRadius: radius.pill,
    backgroundColor: colors.lavenderSurface,
    opacity: 0.8,
    transform: [{ rotate: "-20deg" }],
  },
  blueBubble: { position: "absolute", right: 4, bottom: 22, transform: [{ rotate: "7deg" }] },
  pinkBubble: { position: "absolute", left: 1, top: 23, transform: [{ rotate: "-5deg" }] },
  sparkle: { position: "absolute", right: 5, top: 1, transform: [{ rotate: "12deg" }] },
  brandBanner: {
    minHeight: 58,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.medium,
    paddingHorizontal: spacing.large,
    paddingVertical: spacing.medium,
    borderRadius: radius.large,
    backgroundColor: colors.pinkSurface,
  },
  brandBannerText: { flex: 1, color: colors.textPrimary, ...typography.cardTitle },
  featuresSection: { gap: spacing.medium },
  sectionHeading: { alignItems: "flex-start", gap: spacing.xsmall },
  sectionTitle: { color: colors.textPrimary, ...typography.sectionTitle },
  sectionUnderline: { width: 42, height: 3, borderRadius: radius.pill, backgroundColor: colors.primary },
  featureList: { gap: spacing.medium },
  featureCard: {
    minHeight: 112,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.medium,
    padding: spacing.medium,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 20,
    backgroundColor: colors.surface,
    ...shadows.card,
  },
  featureIcon: { width: 52, height: 52, flexShrink: 0, alignItems: "center", justifyContent: "center", borderRadius: 17 },
  featureCopy: { flex: 1, minWidth: 0, gap: spacing.xsmall },
  featureTitle: { color: colors.textPrimary, ...typography.cardTitle },
  featureDescription: { color: colors.textSecondary, ...typography.supportingText },
  safetyCard: {
    minHeight: 112,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.medium,
    padding: spacing.large,
    borderRadius: 22,
    backgroundColor: colors.blueSurface,
  },
  safetyIcon: { width: 56, height: 56, alignItems: "center", justifyContent: "center" },
  safetyDivider: { alignSelf: "stretch", width: 1, backgroundColor: colors.divider },
  safetyCopy: { flex: 1, minWidth: 0, gap: spacing.xsmall },
  safetyTitle: { color: colors.textPrimary, ...typography.cardTitle },
  safetyDescription: { color: colors.textSecondary, ...typography.supportingText },
  bottomWaves: { height: 72, marginHorizontal: -spacing.large, overflow: "hidden" },
  wavePink: {
    position: "absolute",
    left: -30,
    bottom: -50,
    width: "58%",
    height: 96,
    borderTopLeftRadius: 100,
    borderTopRightRadius: 100,
    backgroundColor: colors.pinkSurface,
    transform: [{ rotate: "-8deg" }],
  },
  waveLavender: {
    position: "absolute",
    left: "28%",
    bottom: -54,
    width: "50%",
    height: 100,
    borderTopLeftRadius: 100,
    borderTopRightRadius: 100,
    backgroundColor: colors.lavenderSurface,
    transform: [{ rotate: "-4deg" }],
  },
  waveBlue: {
    position: "absolute",
    right: -32,
    bottom: -52,
    width: "54%",
    height: 96,
    borderTopLeftRadius: 100,
    borderTopRightRadius: 100,
    backgroundColor: colors.blueSurface,
    transform: [{ rotate: "7deg" }],
  },
  pressed: { opacity: 0.72 },
});
