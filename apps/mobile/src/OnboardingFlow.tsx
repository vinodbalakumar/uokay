import { Ionicons } from "@expo/vector-icons";
import React, { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, BackHandler, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Switch, TextInput, useWindowDimensions, View } from "react-native";
import type { AuthSession, AuthenticatedUserProfile } from "@uokay/contracts";
import { LocalizedText as Text } from "./localization";
import { OnboardingHeader } from "./OnboardingHeader";
import { CallRecordingConsentControl } from "./CallRecordingConsentControl";
import { DateOfBirthField } from "./DateOfBirthField";
import { isAdult } from "./age-eligibility";
import { getAdultDateLimit } from "./date-only";
import { defaultDiscoveryPreference, FALLBACK_MINIMUM_INTERESTS, isCatalogSelectionComplete, ONBOARDING_V2_STEP_COUNT, onboardingProgressPercent, resolveCatalogSelection } from "./onboarding-v2";
import { colors, radius, spacing, typography } from "./theme";
import { initialNickname } from "./onboarding";
import {
  completeOnboarding,
  getInterestCatalogue,
  getLanguageCatalogue,
  getOnboardingStatus,
  getV2Profile,
  saveOnboardingProgress,
  updateV2Interests,
  updateV2Languages,
  updateV2Preferences,
  updateV2Profile,
  saveOnboardingDateOfBirth,
  ApiRequestError,
  type DiscoveryPreference,
  type InterestCatalogueCategory,
  type LanguageCatalogueEntry,
  type OnboardingGender,
} from "./services/api";

type Props = {
  session: AuthSession;
  initialProfile: AuthenticatedUserProfile;
  onComplete: (profile: AuthenticatedUserProfile) => void;
  onBack?: () => void;
  onChoosePhoto?: () => void;
  photoUri?: string | null;
};

const STEPS = ["Gender", "Who you’ll see", "Languages", "Interests", "Profile", "Calls"] as const;
const GENDERS: { value: OnboardingGender; label: string; detail: string; color: string; icon: keyof typeof Ionicons.glyphMap }[] = [
  { value: "MALE", label: "Male", detail: "I identify as a man", color: colors.secondary, icon: "person-outline" },
  { value: "FEMALE", label: "Female", detail: "I identify as a woman", color: colors.primary, icon: "person-outline" },
  { value: "OTHER", label: "Other", detail: "I identify another way", color: colors.accent, icon: "people-outline" },
];
const PREFERENCES: { value: DiscoveryPreference; label: string }[] = [
  { value: "WOMEN", label: "Women" }, { value: "MEN", label: "Men" }, { value: "EVERYONE", label: "Everyone" },
];
const MIN_INTERESTS = FALLBACK_MINIMUM_INTERESTS;

export function OnboardingFlow({ session, initialProfile, onComplete, onBack, onChoosePhoto, photoUri }: Props) {
  const { width } = useWindowDimensions();
  const wide = width >= 768;
  const [step, setStep] = useState(1);
  const extendedProfile = initialProfile as AuthenticatedUserProfile & { gender?: OnboardingGender; discoveryPreference?: DiscoveryPreference | null; audioCallsEnabled?: boolean; videoCallsEnabled?: boolean };
  const [gender, setGender] = useState<OnboardingGender | null>(extendedProfile.gender ?? null);
  const [discovery, setDiscovery] = useState<DiscoveryPreference | null>(extendedProfile.discoveryPreference ?? null);
  const [discoveryChosen, setDiscoveryChosen] = useState(Boolean(extendedProfile.discoveryPreference));
  const [languages, setLanguages] = useState<LanguageCatalogueEntry[]>([]);
  const [selectedLanguages, setSelectedLanguages] = useState<string[]>(initialProfile.languages ?? []);
  const [interestCategories, setInterestCategories] = useState<InterestCatalogueCategory[]>([]);
  const [selectedInterests, setSelectedInterests] = useState<string[]>(initialProfile.interests ?? []);
  const [fullName, setFullName] = useState(initialProfile.fullName ?? "");
  const [nickname, setNickname] = useState(initialNickname(initialProfile.nickname));
  const [bio, setBio] = useState(initialProfile.bio ?? "");
  const [dateOfBirth, setDateOfBirth] = useState(initialProfile.dateOfBirth ?? "");
  const [dateOfBirthTouched, setDateOfBirthTouched] = useState(false);
  const [dateOfBirthSubmitAttempted, setDateOfBirthSubmitAttempted] = useState(false);
  const [audioEnabled, setAudioEnabled] = useState(extendedProfile.audioCallsEnabled ?? true);
  const [videoEnabled, setVideoEnabled] = useState(extendedProfile.videoCallsEnabled ?? false);
  // Offer approximate location during onboarding; do not grant consent or visibility by default.
  const [autoLocationEnabled, setAutoLocationEnabled] = useState(initialProfile.autoLocationEnabled === true);
  const [showLocation, setShowLocation] = useState(initialProfile.showLocation === true);
  const [languageSearch, setLanguageSearch] = useState("");
  const [interestSearch, setInterestSearch] = useState("");
  const [loading, setLoading] = useState(false);
  const [catalogueLoading, setCatalogueLoading] = useState(false);
  const [catalogueError, setCatalogueError] = useState("");
  const [catalogueRetry, setCatalogueRetry] = useState(0);
  const [error, setError] = useState("");

  useEffect(() => {
    let mounted = true;
    void getOnboardingStatus(session).then((status) => {
      if (mounted && !status.onboardingCompleted && status.onboardingStep >= 1) setStep(Math.min(status.onboardingStep, STEPS.length));
    }).catch(() => undefined);
    return () => { mounted = false; };
  }, [session]);

  useEffect(() => {
    if (step !== 3 && step !== 4) return;
    let mounted = true;
    setCatalogueLoading(true);
    setCatalogueError("");
    const load = step === 3
      ? getLanguageCatalogue(session).then((catalogue) => { if (mounted) setLanguages(catalogue); })
      : getInterestCatalogue(session).then((catalogue) => { if (mounted) setInterestCategories(catalogue); });
    void load.catch(() => { if (mounted) setCatalogueError("We couldn’t load this list. Check your connection and try again."); })
      .finally(() => { if (mounted) setCatalogueLoading(false); });
    return () => { mounted = false; };
  }, [catalogueRetry, session, step]);

  const filteredLanguages = useMemo(() => {
    const query = languageSearch.trim().toLocaleLowerCase();
    return languages.filter((entry) => !query || [entry.englishName, entry.nativeName, entry.code, ...(entry.aliases ?? [])].some((item) => item.toLocaleLowerCase().includes(query)));
  }, [languageSearch, languages]);
  const flattenedInterests = useMemo(() => interestCategories.flatMap((category) => category.interests.map((interest) => ({ ...interest, categoryName: category.displayName }))), [interestCategories]);
  const filteredInterests = useMemo(() => {
    const query = interestSearch.trim().toLocaleLowerCase();
    return flattenedInterests.filter((interest) => !query || interest.displayName.toLocaleLowerCase().includes(query) || interest.categoryName.toLocaleLowerCase().includes(query));
  }, [flattenedInterests, interestSearch]);

  useEffect(() => {
    if (languages.length) setSelectedLanguages((current) => resolveCatalogSelection(current, languages));
  }, [languages]);
  useEffect(() => {
    if (flattenedInterests.length) setSelectedInterests((current) => resolveCatalogSelection(current, flattenedInterests));
  }, [flattenedInterests]);

  const toggle = (current: string[], value: string, set: (next: string[]) => void) => {
    setError("");
    set(current.includes(value) ? current.filter((item) => item !== value) : [...current, value]);
  };

  const continueDisabled = loading || ((step === 3 || step === 4) && catalogueLoading);

  async function saveCurrentStep() {
    if (continueDisabled) return;
    setError("");
    if (step === 1 && !gender) return setError("Choose an option to continue.");
    if (step === 2 && !discovery) return setError("Choose who you’d like to meet.");
    if (step === 3 && !isCatalogSelectionComplete(selectedLanguages)) return setError("Choose at least one language.");
    if (step === 4 && !isCatalogSelectionComplete(selectedInterests, MIN_INTERESTS)) return setError(`Choose at least ${MIN_INTERESTS} interests.`);
    if (step === 5) {
      if (!dateOfBirth || !isAdult(dateOfBirth)) {
        setDateOfBirthTouched(true);
        setDateOfBirthSubmitAttempted(true);
        return;
      }
      if (fullName.trim().length < 2 || fullName.trim().length > 120) return setError("Enter your name using 2 to 120 characters.");
      if (nickname.trim().length > 32) return setError("Keep your nickname under 32 characters, or leave it blank and we’ll choose one for you.");
      if (!bio.trim()) return setError("Add a short introduction in About you to continue.");
      if (bio.trim().length > 280) return setError("Keep your introduction under 280 characters.");
    }
    setLoading(true);
    try {
      if (step === 1 && gender) await updateV2Preferences(session, { gender });
      if (step === 2 && discovery) await updateV2Preferences(session, { discoveryPreference: discovery });
      if (step === 3) await updateV2Languages(session, selectedLanguages);
      if (step === 4) await updateV2Interests(session, selectedInterests);
      if (step === 5) {
        await saveOnboardingDateOfBirth(session, dateOfBirth);
        await updateV2Profile(session, {
          fullName: fullName.trim(), nickname: nickname.trim(), avatarUrl: photoUri ?? initialProfile.avatarUrl, bio: bio.trim() || null,
          autoLocationEnabled, showLocation,
        });
        // After onboarding completes the foreground hook offers native permission and detects best-effort.
      }
      if (step === 6) {
        await updateV2Preferences(session, { audioCallsEnabled: audioEnabled, videoCallsEnabled: videoEnabled });
        await saveOnboardingProgress(session, STEPS.length);
        await completeOnboarding(session);
        const profile = await getV2Profile(session);
        onComplete(profile);
        return;
      }
      await saveOnboardingProgress(session, step + 1);
      setStep((current) => Math.min(STEPS.length, current + 1));
    } catch (caught) {
      const incompleteStep = caught instanceof ApiRequestError
        ? ({
          GENDER_REQUIRED: 1,
          DISCOVERY_PREFERENCE_REQUIRED: 2,
          LANGUAGE_REQUIRED: 3,
          INTERESTS_REQUIRED: 4,
          PROFILE_INCOMPLETE: 5,
        } as const)[caught.code as "GENDER_REQUIRED" | "DISCOVERY_PREFERENCE_REQUIRED" | "LANGUAGE_REQUIRED" | "INTERESTS_REQUIRED" | "PROFILE_INCOMPLETE"]
        : undefined;
      if (step === 6 && incompleteStep) {
        setStep(incompleteStep);
        setError(incompleteStep === 5
          ? "Your profile introduction is missing. Add a short introduction in About you, then finish your profile."
          : incompleteStep === 1 ? "Choose how you identify to continue."
            : incompleteStep === 2 ? "Choose who you’d like to meet to continue."
              : incompleteStep === 3 ? "Choose at least one language to continue."
                : `Choose at least ${MIN_INTERESTS} interests to continue.`);
        return;
      }
      setError("We couldn’t save that yet. Your entries are still here. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  function previous() {
    setError("");
    setDateOfBirthSubmitAttempted(false);
    if (step > 1) setStep(step - 1);
    else onBack?.();
  }

  useEffect(() => {
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => { previous(); return true; });
    return () => subscription.remove();
  }, [step, onBack]);

  function pickGender(value: OnboardingGender) {
    setError("");
    setGender(value);
    if (!discoveryChosen) setDiscovery(defaultDiscoveryPreference(value));
  }

  const dateOfBirthError = (dateOfBirthTouched || dateOfBirthSubmitAttempted)
    ? !dateOfBirth ? "Select your date of birth to continue." : !isAdult(dateOfBirth) ? "You must be at least 18 years old to use UOkay." : null
    : null;
  const stickyError = (step === 5 && dateOfBirthSubmitAttempted && dateOfBirthError) || error;
  const showStickyDateError = step === 5 && dateOfBirthSubmitAttempted && Boolean(dateOfBirthError);

  return <KeyboardAvoidingView style={styles.root} behavior={Platform.OS === "ios" ? "padding" : "height"}>
    <ScrollView style={{ flex: 1 }} keyboardShouldPersistTaps="handled" contentContainerStyle={[styles.page, wide && styles.tabletPage]}>
      <OnboardingHeader onBack={previous} />
      <View style={styles.progressRow}><Text style={styles.progressText}>STEP {step} OF {STEPS.length}</Text><Text style={styles.progressText}>{STEPS[step - 1]}</Text></View>
      <View style={styles.progressTrack}><View style={[styles.progressValue, { width: `${onboardingProgressPercent(step, STEPS.length)}%` }]} /></View>
      <Text style={styles.eyebrow}>LET’S GET TO KNOW YOU</Text>
      <Text style={styles.title}>{["How do you identify?", "Who would you like to meet?", "What languages do you speak?", "What are you into?", "Create your profile.", "How do you like to connect?"][step - 1]}</Text>
      <Text style={styles.body}>{["Choose the option that feels right for you.", "You can update your discovery preferences anytime.", "Choose at least one. People can connect with you in these languages.", `Choose at least ${MIN_INTERESTS} interests to help us find good conversations.`, "Your full name stays private. Your nickname is shown to others.", "Choose audio and video availability independently. You can change these later."][step - 1]}</Text>

      <View style={styles.card}>
        {step === 1 ? <View style={styles.options}>{GENDERS.map((option) => <Option key={option.value} selected={gender === option.value} icon={option.icon} color={option.color} title={option.label} subtitle={option.detail} onPress={() => pickGender(option.value)} />)}</View> : null}
        {step === 2 ? <View style={styles.options}>{PREFERENCES.map((option) => <Choice key={option.value} selected={discovery === option.value} label={option.label} onPress={() => { setDiscovery(option.value); setDiscoveryChosen(true); setError(""); }} />)}</View> : null}
        {step === 3 ? <>
          <TextInput accessibilityLabel="Search languages" value={languageSearch} onChangeText={setLanguageSearch} placeholder="Search language or native name" placeholderTextColor={colors.textMuted} style={styles.search} />
          {selectedLanguages.length > 0 ? <Text style={styles.helper}>Selected {selectedLanguages.length}</Text> : null}
          {catalogueLoading ? <ActivityIndicator color={colors.primaryButton} style={styles.loader} /> : catalogueError ? <RetryMessage text={catalogueError} onRetry={() => setCatalogueRetry((value) => value + 1)} /> : filteredLanguages.length ? filteredLanguages.map((language) => <ListChoice key={language.id} title={language.englishName} detail={language.nativeName} selected={selectedLanguages.includes(language.id)} onPress={() => toggle(selectedLanguages, language.id, setSelectedLanguages)} />) : <Text style={styles.helper}>No matching languages found.</Text>}
        </> : null}
        {step === 4 ? <>
          <TextInput accessibilityLabel="Search interests" value={interestSearch} onChangeText={setInterestSearch} placeholder="Search interests" placeholderTextColor={colors.textMuted} style={styles.search} />
          <Text style={styles.helper}>Selected {selectedInterests.length} · choose at least {MIN_INTERESTS}</Text>
          {catalogueLoading ? <ActivityIndicator color={colors.primaryButton} style={styles.loader} /> : catalogueError ? <RetryMessage text={catalogueError} onRetry={() => setCatalogueRetry((value) => value + 1)} /> : filteredInterests.map((interest) => <ListChoice key={interest.id} title={interest.displayName} detail={interest.categoryName} selected={selectedInterests.includes(interest.id)} onPress={() => toggle(selectedInterests, interest.id, setSelectedInterests)} />)}
        </> : null}
        {step === 5 ? <>
          <Pressable accessibilityRole="button" onPress={onChoosePhoto} style={styles.photoAction}><Ionicons name="camera-outline" size={20} color={colors.primaryButton} /><Text style={styles.photoText}>{photoUri || initialProfile.avatarUrl ? "Change profile photo" : "Add a profile photo"}</Text><Ionicons name="chevron-forward" size={18} color={colors.textMuted} /></Pressable>
          <DateOfBirthField value={dateOfBirth} onChange={(value) => { setDateOfBirth(value); setDateOfBirthTouched(true); setDateOfBirthSubmitAttempted(false); setError(""); }} maximumDate={getAdultDateLimit()} error={showStickyDateError ? null : dateOfBirthError} disabled={loading} />
          {showStickyDateError ? <Text accessibilityElementsHidden importantForAccessibility="no" style={styles.error}>{dateOfBirthError}</Text> : null}
          <Text style={styles.helper}>Your date of birth is private and won’t appear on your profile.</Text>
          <Text style={styles.label}>Your name · private</Text><TextInput accessibilityLabel="Your name, private" value={fullName} onChangeText={(value) => { setFullName(value); setError(""); }} autoCapitalize="words" maxLength={120} style={styles.input} placeholder="First and last name" placeholderTextColor={colors.textMuted} />
          <Text style={styles.label}>Nickname · shown to others</Text><TextInput accessibilityLabel="Nickname" value={nickname} onChangeText={(value) => { setNickname(value); setError(""); }} autoCapitalize="words" maxLength={32} style={styles.input} placeholder={gender === "FEMALE" ? "Leave blank for a sweet nickname" : gender === "MALE" ? "Leave blank for a friendly nickname" : "Leave blank and we’ll choose one for you"} placeholderTextColor={colors.textMuted} />
          <Text style={styles.label}>About you · required</Text><TextInput accessibilityLabel="About you, required" value={bio} onChangeText={(value) => { setBio(value); setError(""); }} multiline maxLength={280} style={[styles.input, styles.bio]} placeholder="Share a little about yourself" placeholderTextColor={colors.textMuted} />
          <Text style={styles.helper}>{bio.length}/280</Text>
          <Text style={styles.label}>Location (optional)</Text>
          <PreferenceSwitch title="Detect approximate location" detail="With permission, use approximate location while open; otherwise use the internet or estimate your country from device region. Only place names are saved." icon="globe-outline" color={colors.secondary} value={autoLocationEnabled} onChange={setAutoLocationEnabled} />
          <View style={styles.separator} />
          <PreferenceSwitch title="Show location on my profile" detail="Separate choice: let people see an approximate city, region or country, or your manual place name." icon="location-outline" color={colors.primary} value={showLocation} onChange={setShowLocation} />
          <Text style={styles.helper}>You can leave both off and change these anytime in Profile settings under Location.</Text>
        </> : null}
        {step === 6 ? <>
          <PreferenceSwitch title="Audio calls" detail="Let people reach you by voice" icon="call-outline" color={colors.secondary} value={audioEnabled} onChange={(value) => { setAudioEnabled(value); setError(""); }} />
          <View style={styles.separator} />
          <PreferenceSwitch title="Video calls" detail="Let people reach you by video" icon="videocam-outline" color={colors.primary} value={videoEnabled} onChange={(value) => { setVideoEnabled(value); setError(""); }} />
          <CallRecordingConsentControl session={session} context="onboarding" />
        </> : null}
      </View>
      <Text style={styles.footer}>Your profile and preferences are saved to your UOkay account.</Text>
    </ScrollView>
    <View style={[styles.stickyAction, wide && styles.stickyActionWide]}>
      {stickyError ? <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={[styles.error, styles.stickyError]}>{stickyError}</Text> : null}
      <Pressable accessibilityRole="button" accessibilityState={{ disabled: continueDisabled, busy: loading }} disabled={continueDisabled} onPress={() => void saveCurrentStep()} style={({ pressed }) => [styles.primaryButton, (loading || pressed) && { opacity: loading ? 0.75 : 0.88 }]}>
        {loading ? <ActivityIndicator color={colors.white} /> : <Text style={styles.primaryButtonText}>{step === STEPS.length ? "Finish profile" : "Continue"}</Text>}
        {!loading ? <Ionicons name="arrow-forward" size={19} color={colors.white} /> : null}
      </Pressable>
    </View>
  </KeyboardAvoidingView>;
}

function Option({ selected, icon, color, title, subtitle, onPress }: { selected: boolean; icon: keyof typeof Ionicons.glyphMap; color: string; title: string; subtitle: string; onPress: () => void }) {
  return <Pressable accessibilityRole="radio" accessibilityState={{ checked: selected }} onPress={onPress} style={[styles.option, selected && { borderColor: color, backgroundColor: color + "0D" }]}><View style={[styles.optionIcon, { backgroundColor: color + "18" }]}><Ionicons name={icon} size={22} color={color} /></View><View style={{ flex: 1 }}><Text style={styles.optionTitle}>{title}</Text><Text style={styles.optionDetail}>{subtitle}</Text></View><Ionicons name={selected ? "radio-button-on" : "radio-button-off"} size={21} color={selected ? color : colors.textMuted} /></Pressable>;
}

function Choice({ selected, label, onPress }: { selected: boolean; label: string; onPress: () => void }) {
  return <Pressable accessibilityRole="radio" accessibilityState={{ checked: selected }} onPress={onPress} style={[styles.choice, selected && styles.choiceSelected]}><Text style={[styles.optionTitle, selected && { color: colors.primaryButton }]}>{label}</Text><Ionicons name={selected ? "radio-button-on" : "radio-button-off"} size={21} color={selected ? colors.primaryButton : colors.textMuted} /></Pressable>;
}

function ListChoice({ title, detail, selected, onPress }: { title: string; detail: string; selected: boolean; onPress: () => void }) {
  return <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: selected }} onPress={onPress} style={styles.listChoice}><View style={{ flex: 1 }}><Text style={styles.optionTitle}>{title}</Text><Text style={styles.optionDetail}>{detail}</Text></View><Ionicons name={selected ? "checkbox" : "square-outline"} size={22} color={selected ? colors.primaryButton : colors.textMuted} /></Pressable>;
}

function PreferenceSwitch({ title, detail, icon, color, value, onChange }: { title: string; detail: string; icon: keyof typeof Ionicons.glyphMap; color: string; value: boolean; onChange: (value: boolean) => void }) {
  return <View style={styles.preference}><Ionicons name={icon} size={22} color={color} /><View style={{ flex: 1 }}><Text style={styles.optionTitle}>{title}</Text><Text style={styles.optionDetail}>{detail}</Text></View><Switch value={value} onValueChange={onChange} trackColor={{ false: colors.inputBorder, true: colors.primary }} thumbColor={colors.white} accessibilityLabel={title} /></View>;
}

function RetryMessage({ text, onRetry }: { text: string; onRetry: () => void }) {
  return <View style={styles.retry}><Text style={styles.helper}>{text}</Text><Pressable accessibilityRole="button" onPress={onRetry}><Text style={styles.retryText}>Retry</Text></Pressable></View>;
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  page: { paddingHorizontal: spacing.large, paddingTop: spacing.small, paddingBottom: 22, gap: spacing.medium, width: "100%", maxWidth: 640, alignSelf: "center" },
  tabletPage: { maxWidth: 720, paddingHorizontal: 32 },
  progressRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: spacing.small },
  progressText: { color: colors.textMuted, ...typography.caption, fontWeight: "700", letterSpacing: 0.5 },
  progressTrack: { height: 5, borderRadius: radius.pill, backgroundColor: colors.pinkSurface, overflow: "hidden" },
  progressValue: { height: "100%", backgroundColor: colors.primary, borderRadius: radius.pill },
  eyebrow: { color: colors.primaryButton, ...typography.sectionLabel, marginTop: spacing.small },
  title: { color: colors.textPrimary, ...typography.sectionTitle, fontSize: 26, lineHeight: 32 },
  body: { color: colors.textSecondary, ...typography.body, marginTop: -spacing.small },
  card: { backgroundColor: colors.white, borderRadius: 20, borderWidth: 1, borderColor: colors.border, padding: spacing.large, gap: spacing.medium },
  options: { gap: spacing.small },
  option: { minHeight: 72, borderRadius: 16, borderWidth: 1, borderColor: colors.border, paddingHorizontal: spacing.medium, paddingVertical: spacing.small, alignItems: "center", flexDirection: "row", gap: spacing.medium },
  optionIcon: { width: 42, height: 42, borderRadius: 21, alignItems: "center", justifyContent: "center" },
  optionTitle: { color: colors.textPrimary, ...typography.fieldLabel },
  optionDetail: { color: colors.textMuted, ...typography.supportingText },
  choice: { minHeight: 54, borderRadius: 14, borderWidth: 1, borderColor: colors.border, paddingHorizontal: spacing.medium, alignItems: "center", flexDirection: "row", justifyContent: "space-between" },
  choiceSelected: { borderColor: colors.primary, backgroundColor: colors.pinkSurface },
  search: { minHeight: 48, borderWidth: 1, borderColor: colors.inputBorder, borderRadius: 13, paddingHorizontal: spacing.medium, color: colors.textPrimary, ...typography.inputText },
  loader: { margin: spacing.large },
  helper: { color: colors.textMuted, ...typography.supportingText },
  listChoice: { minHeight: 58, flexDirection: "row", alignItems: "center", gap: spacing.medium, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.divider, paddingVertical: spacing.small },
  retry: { alignItems: "center", gap: spacing.small, paddingVertical: spacing.large },
  retryText: { color: colors.primaryButton, ...typography.fieldLabel, textDecorationLine: "underline" },
  photoAction: { minHeight: 50, flexDirection: "row", alignItems: "center", gap: spacing.medium, borderBottomWidth: 1, borderBottomColor: colors.divider, paddingBottom: spacing.medium },
  photoText: { flex: 1, color: colors.textPrimary, ...typography.fieldLabel },
  label: { color: colors.textPrimary, ...typography.label, marginTop: spacing.small },
  input: { minHeight: 50, borderWidth: 1, borderColor: colors.inputBorder, borderRadius: 13, paddingHorizontal: spacing.medium, color: colors.textPrimary, ...typography.inputText },
  bio: { minHeight: 96, textAlignVertical: "top", paddingTop: spacing.medium },
  preference: { minHeight: 64, flexDirection: "row", alignItems: "center", gap: spacing.medium },
  separator: { height: 1, backgroundColor: colors.divider },
  error: { color: colors.error, ...typography.supportingText },
  primaryButton: { minHeight: 54, borderRadius: 15, backgroundColor: colors.primaryButton, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: spacing.small, marginTop: spacing.small },
  stickyAction: { paddingHorizontal: spacing.large, paddingTop: spacing.small, paddingBottom: spacing.medium, backgroundColor: colors.background, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  stickyError: { marginBottom: spacing.small },
  stickyActionWide: { width: "100%", maxWidth: 720, alignSelf: "center" },
  primaryButtonText: { color: colors.white, ...typography.button },
  footer: { textAlign: "center", color: colors.textMuted, ...typography.caption, marginTop: spacing.small },
});
