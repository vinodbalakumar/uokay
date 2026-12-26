import { Ionicons } from "@expo/vector-icons";
import Constants from "expo-constants";
import React, { useEffect, useState } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, View } from "react-native";
import { LocalizedPressable as Pressable, LocalizedText as Text } from "./localization";
import { fetchReleaseNotes } from "./services/api";
import type { ReleaseNote, ReleaseNotePlatform } from "./release-notes";
import { colors } from "./theme";

type Props = { onBack: () => void };

export function ReleaseNotesScreen({ onBack }: Props) {
  const version = Constants.expoConfig?.version;
  const [attempt, setAttempt] = useState(0);
  const [sections, setSections] = useState<Partial<Record<ReleaseNotePlatform, readonly ReleaseNote[]>>>({});
  const [failed, setFailed] = useState<readonly ReleaseNotePlatform[]>([]);

  useEffect(() => {
    const controller = new AbortController();
    const platforms = ["IOS", "ANDROID"] as const;
    setSections({});
    setFailed([]);
    for (const platform of platforms) {
      void fetchReleaseNotes(platform, controller.signal).then(notes => {
        if (!controller.signal.aborted) setSections(current => ({ ...current, [platform]: notes }));
      }).catch(() => {
        if (!controller.signal.aborted) setFailed(current => [...current, platform]);
      });
    }
    return () => controller.abort();
  }, [attempt]);

  return <ScrollView contentContainerStyle={styles.page}>
    <View style={styles.navigation}>
      <Pressable accessibilityRole="button" accessibilityLabel="Back to Settings" onPress={onBack} style={styles.back}>
        <Ionicons name="chevron-back" size={24} color={colors.textPrimary} />
      </Pressable>
      <Text accessibilityRole="header" style={styles.navigationTitle}>Release notes</Text>
      <View style={styles.navigationSpacer} />
    </View>

    <View style={styles.versionCard}>
      <View style={styles.versionIcon}><Ionicons name="sparkles-outline" size={20} color={colors.primaryButton} /></View>
      <View style={styles.versionCopy}>
        <Text style={styles.versionLabel}>CURRENT APP</Text>
        <Text style={styles.versionValue}>{version ? `Version ${version}` : "Version unavailable"}</Text>
      </View>
    </View>

    {(["IOS", "ANDROID"] as const).map(platform => {
      const label = platform === "IOS" ? "iOS" : "Android";
      const notes = sections[platform];
      return <React.Fragment key={platform}>
        <Text accessibilityRole="header" style={styles.eyebrow}>{label} releases</Text>
        {failed.includes(platform) ? <View style={styles.emptyCard}>
          <View style={styles.stateIcon}><Ionicons name="cloud-offline-outline" size={20} color={colors.primaryButton}/></View>
          <Text style={styles.emptyTitle}>Release notes unavailable</Text>
          <Text style={styles.emptyCopy}>Check your connection and try again.</Text>
          <Pressable accessibilityRole="button" onPress={() => setAttempt(value => value + 1)} style={styles.retry}><Ionicons name="refresh-outline" size={16} color={colors.primaryButton}/><Text style={styles.retryText}>Try again</Text></Pressable>
        </View> : !notes ? <View style={styles.emptyCard}>
          <ActivityIndicator color={colors.primaryButton} accessibilityLabel={"Loading " + label + " release notes"} />
          <Text style={styles.emptyCopy}>Loading published release notes…</Text>
        </View> : notes.length === 0 ? <View style={styles.emptyCard}>
          <View style={styles.stateIcon}><Ionicons name="document-text-outline" size={20} color={colors.primaryButton}/></View>
          <Text style={styles.emptyTitle}>No published releases yet</Text>
        </View> : notes.map(note => <View key={[platform, note.appVersion, note.buildId].join(":")} style={styles.releaseCard}>
          <View style={styles.releaseHeading}>
            <View style={styles.releaseIdentity}>
              <Text style={styles.releasePlatform}>{label.toUpperCase()} RELEASE</Text>
              <Text accessibilityRole="header" style={styles.releaseTitle}>{note.appVersion} <Text style={styles.buildId}>({note.buildId})</Text></Text>
            </View>
            <View style={styles.dateBlock}><Ionicons name="calendar-outline" size={14} color={colors.secondary}/><Text style={styles.date}>{releaseDateLabel(note.releasedAt)}</Text></View>
          </View>
          <NoteList title="Fixes" items={note.fixes} />
          <NoteList title="Improvements" items={note.improvements} />
        </View>)}
      </React.Fragment>;
    })}
  </ScrollView>;
}

function releaseDateLabel(value: string): string {
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" }) : "Date unavailable";
}

function NoteList({ title, items }: { title: string; items: readonly string[] }) {
  if (!items.length) return null;
  return <View style={styles.noteGroup}>
    <Text style={styles.noteTitle}>{title}</Text>
    {items.map((item, index) => <View key={`${title}-${index}`} style={styles.noteRow}>
      <View style={styles.bullet} />
      <Text style={styles.note}>{item}</Text>
    </View>)}
  </View>;
}

const styles = StyleSheet.create({
  page: { flexGrow: 1, width: "100%", maxWidth: 820, alignSelf: "center", paddingHorizontal: 20, paddingTop: 16, paddingBottom: 32, gap: 13 },
  navigation: { width: "100%", flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 8 },
  back: { width: 42, height: 42, alignItems: "flex-start", justifyContent: "center" },
  navigationTitle: { color: colors.textPrimary, fontSize: 19, fontWeight: "800" },
  navigationSpacer: { width: 42 },
  versionCard: { flexDirection: "row", alignItems: "center", gap: 12, padding: 15, borderRadius: 18, borderWidth: 1, borderColor: colors.callStageBadgeBorder, backgroundColor: colors.callHeroHaloSurface },
  versionIcon: { width: 42, height: 42, alignItems: "center", justifyContent: "center", borderRadius: 14, backgroundColor: colors.pinkSurface },
  versionCopy: { flex: 1, gap: 3 },
  versionLabel: { color: colors.textMuted, fontSize: 10, fontWeight: "800", letterSpacing: 0.8 },
  versionValue: { color: colors.textPrimary, fontSize: 16, fontWeight: "700" },
  eyebrow: { marginTop: 4, color: colors.textSecondary, fontSize: 11, fontWeight: "800", letterSpacing: 0.8 },
  releaseCard: { gap: 13, padding: 16, borderRadius: 18, borderWidth: 1, borderColor: colors.callStageBadgeBorder, backgroundColor: colors.callHeroHaloSurface },
  releaseHeading: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 10, paddingBottom: 11, borderBottomWidth: 1, borderBottomColor: colors.border },
  releaseIdentity: { flex: 1, minWidth: 160, gap: 3 },
  releasePlatform: { color: colors.primaryButton, fontSize: 9, fontWeight: "900", letterSpacing: 0.8 },
  releaseTitle: { color: colors.textPrimary, fontSize: 17, fontWeight: "800", flexShrink: 1 },
  buildId: { color: colors.textMuted, fontSize: 11, fontWeight: "600" },
  dateBlock: { maxWidth: "100%", minHeight: 32, flexDirection: "row", alignItems: "center", gap: 6, borderRadius: 10, borderWidth: 1, borderColor: colors.callButtonVideoBorder, backgroundColor: colors.blueSurface, paddingHorizontal: 9, paddingVertical: 6 },
  date: { flexShrink: 1, color: colors.textSecondary, fontSize: 11, fontWeight: "700" },
  noteGroup: { gap: 8 },
  noteTitle: { color: colors.primaryButton, fontSize: 12, fontWeight: "800" },
  noteRow: { flexDirection: "row", alignItems: "flex-start", gap: 9 },
  bullet: { width: 6, height: 6, marginTop: 7, borderRadius: 3, backgroundColor: colors.primary },
  note: { flex: 1, color: colors.textSecondary, fontSize: 14, lineHeight: 20 },
  emptyCard: { alignItems: "center", gap: 8, paddingHorizontal: 20, paddingVertical: 25, borderRadius: 18, borderWidth: 1, borderColor: colors.callStageBadgeBorder, backgroundColor: colors.callHeroHaloSurface },
  stateIcon: { width: 40, height: 40, alignItems: "center", justifyContent: "center", borderRadius: 13, backgroundColor: colors.pinkSurface },
  emptyTitle: { color: colors.textPrimary, fontSize: 15, fontWeight: "800" },
  emptyCopy: { color: colors.textMuted, fontSize: 13, lineHeight: 19, textAlign: "center" },
  retry: { minHeight: 40, flexDirection: "row", alignItems: "center", gap: 6, marginTop: 3, borderRadius: 11, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 12 },
  retryText: { color: colors.primaryButton, fontSize: 12, fontWeight: "800" },
});
