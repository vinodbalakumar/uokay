import { Ionicons } from "@expo/vector-icons";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Alert, BackHandler, Linking, Platform, ScrollView, StyleSheet, Switch, useWindowDimensions, View } from "react-native";
import type { AuthSession, AuthenticatedUserProfile, DiscoveryPreference, UserGender } from "@uokay/contracts";
import { LocalizedPressable as LocalPressable, LocalizedText as Text, LocalizedTextInput } from "./localization";
import { getInterestCatalogue, getLanguageCatalogue, getV2Profile, updateProfile, updateV2Interests, updateV2Languages, updateV2Preferences, type InterestCatalogueCategory, type LanguageCatalogueEntry } from "./services/api";
import { formatPrivateDetectedLocation, refreshSavedLocation, resolveInterestSelection, resolveLanguageSelection, toggleSelectedId } from "./profile-settings";
import { colors, sizes, spacing, typography } from "./theme";
import { refreshForegroundApproximateLocation } from "./device-location";
import { CallRecordingConsentControl } from "./CallRecordingConsentControl";

export type ProfileSettingsView = "menu" | "gender" | "discovery" | "languages" | "location" | "interests" | "calls";

export type ProfileSettingsScreensProps = {
  session: AuthSession;
  currentProfile: AuthenticatedUserProfile;
  initialScreen?: Exclude<ProfileSettingsView, "menu">;
  onSaved: (updated: AuthenticatedUserProfile, stayOpen?: boolean) => void;
  onClose: () => void;
  onBack?: () => void;
};

const MENUS: { key: Exclude<ProfileSettingsView, "menu">; title: string; subtitle: string; icon: keyof typeof Ionicons.glyphMap }[] = [
  { key: "gender", title: "Gender", subtitle: "How you identify", icon: "person-outline" },
  { key: "discovery", title: "Show me", subtitle: "Who you would like to meet", icon: "compass-outline" },
  { key: "languages", title: "Languages", subtitle: "Languages you speak", icon: "chatbubble-ellipses-outline" },
  { key: "location", title: "Location", subtitle: "Approximate city and profile visibility", icon: "location-outline" },
  { key: "interests", title: "Interests", subtitle: "Topics you enjoy", icon: "heart-outline" },
  { key: "calls", title: "Call availability", subtitle: "Audio and video preferences", icon: "call-outline" },
];
const GENDER_OPTIONS: { value: UserGender; label: string; accent: string; icon: keyof typeof Ionicons.glyphMap }[] = [
  { value: "MALE", label: "Male", accent: colors.secondary, icon: "person-outline" },
  { value: "FEMALE", label: "Female", accent: colors.primary, icon: "person-outline" },
  { value: "OTHER", label: "Other", accent: colors.accent, icon: "people-outline" },
];
const DISCOVERY_OPTIONS: { value: DiscoveryPreference; label: string }[] = [
  { value: "WOMEN", label: "Women" }, { value: "MEN", label: "Men" }, { value: "EVERYONE", label: "Everyone" },
];

export function ProfileSettingsScreens({ session, currentProfile, initialScreen, onSaved, onClose, onBack }: ProfileSettingsScreensProps) {
  const { width } = useWindowDimensions();
  const [view, setView] = useState<ProfileSettingsView>(initialScreen ?? "menu");
  const [profile, setProfile] = useState(currentProfile);
  const [languages, setLanguages] = useState<LanguageCatalogueEntry[]>([]);
  const [interestCategories, setInterestCategories] = useState<InterestCatalogueCategory[]>([]);
  const [gender, setGender] = useState<UserGender | null>(currentProfile.gender);
  const [discovery, setDiscovery] = useState<DiscoveryPreference | null>(currentProfile.discoveryPreference);
  const [audio, setAudio] = useState(currentProfile.audioCallsEnabled);
  const [video, setVideo] = useState(currentProfile.videoCallsEnabled);
  const [selectedLanguageIds, setSelectedLanguageIds] = useState<string[]>([]);
  const [selectedInterestIds, setSelectedInterestIds] = useState<string[]>([]);
  const [initialLanguageIds, setInitialLanguageIds] = useState<string[]>([]);
  const [manualLocationName, setManualLocationName] = useState(currentProfile.manualLocationName ?? "");
  const [autoLocationEnabled, setAutoLocationEnabled] = useState(currentProfile.autoLocationEnabled);
  const [showLocation, setShowLocation] = useState(currentProfile.showLocation);
  const [initialInterestIds, setInitialInterestIds] = useState<string[]>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(false);
  const [catalogueLoading, setCatalogueLoading] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [saveError, setSaveError] = useState("");
  const [locationNotice, setLocationNotice] = useState("");
  const [retryKey, setRetryKey] = useState(0);
  const saveInFlight = useRef(false);
  const swipeStart = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setCatalogueLoading(view === "languages" || view === "interests");
    setLoadError("");
    void (async () => {
      try {
        const fresh = await getV2Profile(session);
        if (!active) return;
        setProfile(fresh);
        setManualLocationName(fresh.manualLocationName ?? "");
        setAutoLocationEnabled(fresh.autoLocationEnabled);
        setShowLocation(fresh.showLocation);
        setGender(fresh.gender);
        setDiscovery(fresh.discoveryPreference);
        setAudio(fresh.audioCallsEnabled);
        setVideo(fresh.videoCallsEnabled);
        if (view === "languages") {
          const catalogue = await getLanguageCatalogue(session);
          if (!active) return;
          setLanguages(catalogue);
          const selection = resolveLanguageSelection(fresh.languages, catalogue);
          setSelectedLanguageIds(selection); setInitialLanguageIds(selection);
        } else if (view === "interests") {
          const catalogue = await getInterestCatalogue(session);
          if (!active) return;
          setInterestCategories(catalogue);
          const selection = resolveInterestSelection(fresh.interests, catalogue.flatMap((category) => category.interests));
          setSelectedInterestIds(selection); setInitialInterestIds(selection);
        }
      } catch {
        if (active) setLoadError(view === "languages" || view === "interests"
          ? "We couldn’t load your profile or the list. Check your connection and retry."
          : "We couldn’t refresh your profile. Your saved details are still shown.");
      } finally {
        if (active) {
          setLoading(false);
          setCatalogueLoading(false);
        }
      }
    })();
    return () => { active = false; };
  }, [retryKey, session, view]);

  const flatInterests = useMemo(() => interestCategories.flatMap((category) => category.interests.map((interest) => ({ ...interest, categoryName: category.displayName }))), [interestCategories]);
  const query = search.trim().toLocaleLowerCase();
  const visibleLanguages = useMemo(() => languages.filter((entry) => !query || [entry.englishName, entry.nativeName, entry.code, ...(entry.aliases ?? [])].some((value) => value.toLocaleLowerCase().includes(query))), [languages, query]);
  const popularLanguages = useMemo(() => visibleLanguages.filter((entry) => entry.isPopular), [visibleLanguages]);
  const otherLanguages = useMemo(() => visibleLanguages.filter((entry) => !entry.isPopular), [visibleLanguages]);
  const visibleInterests = useMemo(() => flatInterests.filter((entry) => !query || entry.displayName.toLocaleLowerCase().includes(query) || entry.categoryName.toLocaleLowerCase().includes(query)), [flatInterests, query]);
  const dirty = view === "gender" ? gender !== profile.gender
    : view === "discovery" ? discovery !== profile.discoveryPreference
      : view === "calls" ? audio !== profile.audioCallsEnabled || video !== profile.videoCallsEnabled
      : view === "languages" ? !sameIds(selectedLanguageIds, initialLanguageIds)
        : view === "location" ? manualLocationName.trim() !== (profile.manualLocationName ?? "")
          || autoLocationEnabled !== profile.autoLocationEnabled
          || showLocation !== profile.showLocation
          : view === "interests" ? !sameIds(selectedInterestIds, initialInterestIds)
            : false;

  function open(next: ProfileSettingsView) {
    setSearch("");
    setLoadError("");
    setSaveError("");
    setLocationNotice("");
    setView(next);
  }

  const closeOrBack = useCallback(() => {
    if (!dirty) { (onBack ?? onClose)(); return; }
    Alert.alert("Discard changes?", "Your unsaved preference changes will be lost.", [
      { text: "Keep editing", style: "cancel" },
      { text: "Discard", style: "destructive", onPress: () => (onBack ?? onClose)() },
    ]);
  }, [dirty, onBack, onClose]);

  useEffect(() => {
    if (Platform.OS !== "android") return;
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => { closeOrBack(); return true; });
    return () => subscription.remove();
  }, [closeOrBack]);

  async function save() {
    if (saveInFlight.current || loading || catalogueLoading) return;
    saveInFlight.current = true;
    setLoading(true);
    setSaveError("");
    try {
      let updated: AuthenticatedUserProfile;
      if (view === "gender") {
        if (!gender) { setSaveError("Choose a gender to continue."); return; }
        updated = await updateV2Preferences(session, { gender });
      } else if (view === "discovery") {
        if (!discovery) { setSaveError("Choose a discovery preference."); return; }
        updated = await updateV2Preferences(session, { discoveryPreference: discovery });
      } else if (view === "languages") {
        if (selectedLanguageIds.length === 0 && !sameIds(selectedLanguageIds, initialLanguageIds)) { setSaveError("Choose at least one language."); return; }
        updated = await updateV2Languages(session, selectedLanguageIds);
      } else if (view === "location") {
        setLocationNotice("");
        // Save consent and visibility together first; only then may the API look up the connection.
        updated = await updateProfile(session, {
          manualLocationName: manualLocationName.trim() || null,
          autoLocationEnabled,
          showLocation,
        });
        // Show the saved preferences immediately while optional location lookup runs.
        setProfile(updated);
        setLocationNotice(updated.autoLocationEnabled ? "Preferences saved. Checking your approximate location..." : "Location preferences saved.");
        const lookup = await refreshSavedLocation(updated, () => refreshForegroundApproximateLocation(session, updated, !profile.autoLocationEnabled && updated.autoLocationEnabled));
        updated = lookup.profile;
        setLocationNotice(lookup.result === "disabled" ? "Location preferences saved."
          : lookup.result === "unavailable" ? "Preferences saved. Could not refresh the approximate location yet. Try again."
          : formatPrivateDetectedLocation(updated) ? "Preferences saved. Your saved location estimate is available."
          : "Preferences saved. No approximate location is available from this network yet. You can add a manual city instead.");
        setProfile(updated);
        setManualLocationName(updated.manualLocationName ?? "");
        setAutoLocationEnabled(updated.autoLocationEnabled);
        setShowLocation(updated.showLocation);
        onSaved(updated, true);
        return;
      } else if (view === "interests") {
        if (selectedInterestIds.length < 3) { setSaveError("Choose at least three interests."); return; }
        updated = await updateV2Interests(session, selectedInterestIds);
      } else if (view === "calls") {
        updated = await updateV2Preferences(session, { audioCallsEnabled: audio, videoCallsEnabled: video });
      } else return;
      setProfile(updated);
      onSaved(updated);
      setView("menu");
    } catch {
      setSaveError("Your changes weren’t saved. Your selections are still here. Please try again.");
    } finally {
      saveInFlight.current = false;
      setLoading(false);
    }
  }

  async function refreshLocation() {
    setSaveError("");
    setLocationNotice("");
    if (dirty || !profile.autoLocationEnabled) {
      setSaveError("Save your location preferences with automatic detection enabled, then refresh.");
      return;
    }
    setLoading(true);
    try {
      const updated = await refreshForegroundApproximateLocation(session, profile, true);
      setProfile(updated);
      setManualLocationName(updated.manualLocationName ?? "");
      onSaved(updated, true);
      const detected = formatPrivateDetectedLocation(updated);
      setLocationNotice(detected ? `Saved approximate location: ${detected}` : "Location is unavailable right now. You can enter a manual place instead.");
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : "Could not refresh your approximate location. Try again later.");
    } finally {
      setLoading(false);
    }
  }

  const detectedLocation = formatPrivateDetectedLocation(profile);
  const pageTitle = view === "menu" ? "Profile settings" : MENUS.find((item) => item.key === view)?.title ?? "Profile settings";
  const maxWidth = width >= 768 ? 680 : 600;
  return <View testID={view === "location" ? "profile-location-settings-screen" : undefined} style={styles.root}
    onTouchStart={(event) => { swipeStart.current = { x: event.nativeEvent.pageX, y: event.nativeEvent.pageY }; }}
    onTouchEnd={(event) => {
      const start = swipeStart.current; swipeStart.current = null;
      const { pageX, pageY } = event.nativeEvent;
      if (!start || start.x > 24 || pageX - start.x < 90 || Math.abs(pageY - start.y) > 60) return;
      event.stopPropagation(); closeOrBack();
    }}
  >
    <ScrollView contentContainerStyle={[styles.page, { maxWidth, paddingBottom: view === "menu" ? 36 : 112 }]} keyboardShouldPersistTaps="handled">
      <View style={styles.header}>
        <LocalPressable testID="profile-settings-back-navigation" accessibilityRole="button" accessibilityLabel="Go back" onPress={closeOrBack} style={styles.back}><Ionicons name="chevron-back" size={23} color={colors.textPrimary} /></LocalPressable>
        <View style={{ flex: 1 }}><Text style={styles.eyebrow}>YOUR PROFILE</Text><Text style={styles.title}>{pageTitle}</Text></View>
        <View style={styles.headerSpacer} />
      </View>
      {loading && view === "menu" ? <ActivityIndicator color={colors.primaryButton} style={styles.loader} /> : null}
      {loadError ? <InlineMessage text={loadError} retry={() => setRetryKey((key) => key + 1)} /> : null}
      {view === "menu" ? <View style={styles.card}>{MENUS.map((item) => <LocalPressable key={item.key} accessibilityRole="button" onPress={() => open(item.key)} style={styles.menuRow}><View style={styles.menuIcon}><Ionicons name={item.icon} size={20} color={colors.primaryButton} /></View><View style={{ flex: 1 }}><Text style={styles.rowTitle}>{item.title}</Text><Text style={styles.rowSubtitle}>{summaryFor(item.key, profile)}</Text></View><Ionicons name="chevron-forward" size={18} color={colors.textMuted} /></LocalPressable>)}</View> : null}

      {view === "gender" ? <View style={styles.card}>{GENDER_OPTIONS.map((option) => <SelectRow key={option.value} title={option.label} selected={gender === option.value} icon={option.icon} accent={option.accent} onPress={() => setGender(option.value)} />)}</View> : null}
      {view === "discovery" ? <View style={styles.card}>{DISCOVERY_OPTIONS.map((option) => <SelectRow key={option.value} title={option.label} selected={discovery === option.value} onPress={() => setDiscovery(option.value)} />)}</View> : null}
      {view === "location" ? <View testID="profile-location-controls" style={styles.card}>
        <Text style={styles.listHeading}>Your location</Text>
        <Text style={styles.rowSubtitle}>Optional and approximate. With permission, UOkay checks location while open; otherwise it tries internet location, then estimates country from your device timezone or region. Only place labels are saved.</Text>
        <LocalPressable accessibilityRole="link" onPress={() => void Linking.openURL("https://db-ip.com")}><Text style={styles.locationLookupText}>IP Geolocation by DB-IP</Text></LocalPressable>
        <PreferenceSwitch testID="profile-location-detect" title="Detect approximate location" detail="City, state and country when available. No background tracking, stored coordinates or IP address." icon="globe-outline" color={colors.secondary} value={autoLocationEnabled} onChange={(value) => { setAutoLocationEnabled(value); setLocationNotice(""); }} />
        <View style={styles.separator} />
        <PreferenceSwitch testID="profile-location-sharing" title="Show location on my profile" detail="Allow your approximate city, state, country or manual place name on profile cards" icon="location-outline" color={colors.primary} value={showLocation} onChange={(value) => { setShowLocation(value); setLocationNotice(""); }} />
        <Text style={styles.listHeading}>Manual city, state or country</Text>
        <LocalizedTextInput testID="profile-location-manual-entry" accessibilityLabel="Manual public city or region" value={manualLocationName} onChangeText={(value) => { setManualLocationName(value); setLocationNotice(""); }} placeholder="Optional manual location" placeholderTextColor={colors.textMuted} maxLength={120} style={styles.search} />
        <Text style={styles.rowSubtitle}>Use a city or region only, not an address or live location.</Text>
        {autoLocationEnabled ? <Text style={styles.rowSubtitle}>{detectedLocation ? (profile.locationSource === "DEVICE_REGION" ? detectedLocation : "Detected approximately: " + detectedLocation) : "No location estimate yet. Save and refresh, or enter a manual place."}</Text> : <Text style={styles.rowSubtitle}>Automatic detection is off. Your manual location is optional.</Text>}
        <Text style={styles.rowSubtitle}>{showLocation ? "Sharing enabled: cards can show your detected or manual city when available." : "Sharing off: other people cannot see your saved location."}</Text>
        <LocalPressable accessibilityRole="button" accessibilityState={{ disabled: loading || dirty || !profile.autoLocationEnabled, busy: loading }} disabled={loading || dirty || !profile.autoLocationEnabled} onPress={() => void refreshLocation()} style={[styles.locationLookup, (!profile.autoLocationEnabled || loading || dirty) && styles.buttonDisabled]}><Ionicons name="refresh-outline" size={19} color={colors.primaryButton} /><Text style={styles.locationLookupText}>{loading ? "Refreshing…" : "Refresh approximate location"}</Text></LocalPressable>
        {dirty ? <Text style={styles.rowSubtitle}>Save changes before refreshing.</Text> : null}
        {locationNotice ? <Text accessibilityRole="text" style={styles.locationNotice}>{locationNotice}</Text> : null}
      </View> : null}
      {view === "languages" ? <View style={styles.card}>
        <LocalizedTextInput accessibilityLabel="Search languages" value={search} onChangeText={setSearch} placeholder="Search languages, native names or aliases" placeholderTextColor={colors.textMuted} style={styles.search} />
        <Text style={styles.count}>Selected {selectedLanguageIds.length}</Text>
        {catalogueLoading ? <ActivityIndicator color={colors.primaryButton} style={styles.loader} /> : visibleLanguages.length ? <>
          {popularLanguages.length ? <><Text style={styles.listHeading}>Popular languages</Text>{popularLanguages.map((language) => <CheckRow key={language.id} title={language.englishName} detail={language.nativeName} selected={selectedLanguageIds.includes(language.id)} onPress={() => setSelectedLanguageIds((selected) => toggleSelectedId(selected, language.id))} />)}</> : null}
          {otherLanguages.length ? <><Text style={styles.listHeading}>All languages</Text>{otherLanguages.map((language) => <CheckRow key={language.id} title={language.englishName} detail={language.nativeName} selected={selectedLanguageIds.includes(language.id)} onPress={() => setSelectedLanguageIds((selected) => toggleSelectedId(selected, language.id))} />)}</> : null}
        </> : <Text style={styles.empty}>{languages.length ? "No languages match your search." : "No languages are available right now."}</Text>}
      </View> : null}
      {view === "interests" ? <View style={styles.card}>
        <LocalizedTextInput accessibilityLabel="Search interests" value={search} onChangeText={setSearch} placeholder="Search interests" placeholderTextColor={colors.textMuted} style={styles.search} />
        <Text style={styles.count}>Selected {selectedInterestIds.length} · at least 3</Text>
        {catalogueLoading ? <ActivityIndicator color={colors.primaryButton} style={styles.loader} /> : visibleInterests.length ? visibleInterests.map((interest) => <CheckRow key={interest.id} title={interest.displayName} detail={interest.categoryName} selected={selectedInterestIds.includes(interest.id)} onPress={() => setSelectedInterestIds((selected) => toggleSelectedId(selected, interest.id))} />) : <Text style={styles.empty}>{flatInterests.length ? "No interests match your search." : "No interests are available right now."}</Text>}
      </View> : null}
      {view === "calls" ? <View style={styles.card}>
        <PreferenceSwitch title="Audio calls" detail="Allow people to reach you by voice" icon="call-outline" color={colors.secondary} value={audio} onChange={setAudio} />
        <View style={styles.separator} />
        <PreferenceSwitch title="Video calls" detail="Allow people to reach you by video" icon="videocam-outline" color={colors.primary} value={video} onChange={setVideo} />
        {!audio && !video ? <Text style={styles.rowSubtitle}>You won’t receive audio or video calls while both are turned off.</Text> : null}
        <CallRecordingConsentControl session={session} context="settings" />
      </View> : null}

    </ScrollView>
    {view !== "menu" ? <View style={styles.footer}>
      {saveError ? <Text accessibilityRole="alert" style={styles.saveError}>{saveError}</Text> : null}
      <LocalPressable accessibilityRole="button" accessibilityState={{ disabled: loading || catalogueLoading || !dirty, busy: loading }} disabled={loading || catalogueLoading || !dirty} onPress={() => void save()} style={[styles.saveButton, (loading || catalogueLoading || !dirty) && styles.buttonDisabled]}>
        {loading ? <ActivityIndicator color={colors.white} /> : <Text style={styles.saveText}>Save changes</Text>}
        {!loading ? <Ionicons name="checkmark" size={19} color={colors.white} /> : null}
      </LocalPressable>
    </View> : null}
  </View>;
}

function summaryFor(key: Exclude<ProfileSettingsView, "menu">, profile: AuthenticatedUserProfile): string {
  if (key === "gender") return profile.gender ? titleCase(profile.gender) : "Choose your gender";
  if (key === "discovery") return profile.discoveryPreference ? titleCase(profile.discoveryPreference) : "Choose who you’d like to meet";
  if (key === "languages") return profile.languages.slice(0, 2).join(" · ") || "Add languages";
  if (key === "location") return profile.showLocation ? profile.locationName ?? "Location unavailable" : "Location hidden";
  if (key === "interests") return `${profile.interests.length} selected`;
  return `${profile.audioCallsEnabled ? "Audio" : ""}${profile.audioCallsEnabled && profile.videoCallsEnabled ? " · " : ""}${profile.videoCallsEnabled ? "Video" : ""}` || "Calls unavailable";
}

function titleCase(value: string) { return value.toLocaleLowerCase().replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toLocaleUpperCase()); }
function sameIds(left: string[], right: string[]) { return left.length === right.length && left.every((value) => right.includes(value)); }

function SelectRow({ title, selected, onPress, icon, accent = colors.primaryButton }: { title: string; selected: boolean; onPress: () => void; icon?: keyof typeof Ionicons.glyphMap; accent?: string }) {
  return <LocalPressable accessibilityRole="radio" accessibilityState={{ checked: selected }} onPress={onPress} style={[styles.selectRow, selected && { borderColor: accent, backgroundColor: accent + "0D" }]}>{icon ? <Ionicons name={icon} size={21} color={accent} /> : null}<Text style={[styles.rowTitle, { flex: 1 }]}>{title}</Text><Ionicons name={selected ? "radio-button-on" : "radio-button-off"} size={21} color={selected ? accent : colors.textMuted} /></LocalPressable>;
}

function CheckRow({ title, detail, selected, onPress }: { title: string; detail: string; selected: boolean; onPress: () => void }) {
  return <LocalPressable accessibilityRole="checkbox" accessibilityState={{ checked: selected }} onPress={onPress} style={styles.checkRow}><View style={{ flex: 1 }}><Text style={styles.rowTitle}>{title}</Text><Text style={styles.rowSubtitle}>{detail}</Text></View><Ionicons name={selected ? "checkbox" : "square-outline"} size={22} color={selected ? colors.primaryButton : colors.textMuted} /></LocalPressable>;
}

function PreferenceSwitch({ title, detail, icon, color, value, onChange, testID }: { title: string; detail: string; icon: keyof typeof Ionicons.glyphMap; color: string; value: boolean; onChange: (next: boolean) => void; testID?: string }) {
  return <LocalPressable testID={testID} accessibilityRole="switch" accessibilityLabel={title} accessibilityHint={detail} accessibilityState={{ checked: value }} onPress={() => onChange(!value)} style={styles.preference}>
    <Ionicons name={icon} size={22} color={color} />
    <View style={{ flex: 1 }}><Text style={styles.rowTitle}>{title}</Text><Text style={styles.rowSubtitle}>{detail}</Text></View>
    {/* Preserve the native switch appearance but expose one accessible, full-row target. */}
    <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants"><Switch accessible={false} value={value} trackColor={{ false: colors.inputBorder, true: colors.primary }} thumbColor={colors.white} /></View>
  </LocalPressable>;
}

function InlineMessage({ text, retry }: { text: string; retry: () => void }) {
  return <View style={styles.inlineMessage}><Text style={styles.rowSubtitle}>{text}</Text><LocalPressable accessibilityRole="button" onPress={retry}><Text style={styles.retryText}>Retry</Text></LocalPressable></View>;
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  page: { width: "100%", alignSelf: "center", paddingHorizontal: spacing.large, paddingTop: spacing.medium, paddingBottom: 36, gap: spacing.medium },
  footer: { paddingHorizontal: spacing.large, paddingTop: spacing.small, paddingBottom: spacing.large, borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: colors.white, gap: spacing.small },
  header: { flexDirection: "row", alignItems: "center", gap: spacing.medium, marginBottom: spacing.small },
  back: { width: 48, height: 48, borderRadius: 24, alignItems: "center", justifyContent: "center", backgroundColor: colors.pinkSurface },
  headerSpacer: { width: 12 },
  eyebrow: { color: colors.primaryButton, ...typography.sectionLabel },
  title: { color: colors.textPrimary, ...typography.sectionTitle },
  card: { padding: spacing.large, borderRadius: 20, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.border, gap: spacing.small },
  menuRow: { minHeight: 66, alignItems: "center", flexDirection: "row", gap: spacing.medium, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.divider },
  menuIcon: { width: 40, height: 40, alignItems: "center", justifyContent: "center", borderRadius: 20, backgroundColor: colors.pinkSurface },
  rowTitle: { color: colors.textPrimary, ...typography.fieldLabel },
  rowSubtitle: { color: colors.textMuted, ...typography.supportingText },
  selectRow: { minHeight: 56, alignItems: "center", flexDirection: "row", gap: spacing.medium, paddingHorizontal: spacing.medium, borderWidth: 1, borderColor: colors.border, borderRadius: 14 },
  search: { minHeight: 48, borderWidth: 1, borderColor: colors.inputBorder, borderRadius: 13, paddingHorizontal: spacing.medium, color: colors.textPrimary, ...typography.inputText },
  locationLookup: { minHeight: sizes.touchTarget, alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: spacing.small, paddingHorizontal: spacing.medium, borderRadius: 13, backgroundColor: colors.pinkSurface },
  locationLookupText: { color: colors.primaryButton, ...typography.fieldLabel },
  locationNotice: { color: colors.success, ...typography.caption, fontWeight: "700" },
  count: { color: colors.textMuted, ...typography.caption, fontWeight: "700", paddingTop: spacing.small },
  listHeading: { color: colors.textPrimary, fontSize: 14, fontWeight: "800", paddingTop: spacing.medium },
  checkRow: { minHeight: 58, flexDirection: "row", alignItems: "center", gap: spacing.medium, paddingVertical: spacing.small, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.divider },
  empty: { color: colors.textMuted, ...typography.supportingText, paddingVertical: spacing.large, textAlign: "center" },
  preference: { minHeight: Math.max(64, sizes.touchTarget), flexDirection: "row", alignItems: "center", gap: spacing.medium },
  separator: { height: 1, backgroundColor: colors.divider },
  loader: { marginVertical: spacing.large },
  saveButton: { minHeight: 54, borderRadius: 15, backgroundColor: colors.primaryButton, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: spacing.small },
  buttonDisabled: { opacity: 0.65 },
  saveText: { color: colors.white, ...typography.button },
  saveError: { color: colors.error, ...typography.supportingText },
  inlineMessage: { padding: spacing.medium, borderRadius: 14, backgroundColor: colors.errorSurface, gap: spacing.small },
  retryText: { color: colors.primaryButton, ...typography.fieldLabel, textDecorationLine: "underline" },
});
