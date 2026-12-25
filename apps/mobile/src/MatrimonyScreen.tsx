import { Ionicons } from "@expo/vector-icons";
import type { AuthSession, CallMode, CallSession, MatrimonyCandidate, MatrimonyInterestInbox, MatrimonyInterestView, MatrimonyProfileView, MatrimonyVerificationView, SaveMatrimonyProfile } from "@uokay/contracts";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Alert, ScrollView, StyleSheet, View } from "react-native";
import { LocalizedPressable as Pressable, LocalizedText as Text, LocalizedTextInput as TextInput } from "./localization";
import { ProfileAvatar } from "./ProfileAvatar";
import { ApiRequestError, blockUser, getMatrimonyCandidates, getMatrimonyInterests, getMatrimonyProfile, getMatrimonyShortlist, getMatrimonyVerificationStatus, requestMatrimonyReview, respondMatrimonyInterest, saveMatrimonyProfile, sendMatrimonyInterest, setMatrimonyShortlist, startMatrimonyIntroductionCall, submitReport } from "./services/api";
import { colors } from "./theme";
import { publicLocationPresentation } from "./connect-profile-state";

type Tab = "discover" | "shortlist" | "interests" | "profile";
type Props = { session: AuthSession; onBack: () => void; onCall?: (call: CallSession) => void };
type Draft = Omit<SaveMatrimonyProfile, "consentToMatrimony">;

const emptyDraft: Draft = {
  enabled: false,
  introduction: "",
  intent: "MARRIAGE",
  city: "",
  education: "",
  profession: "",
  preferredCities: [],
  preferredLanguages: [],
  preferredGenders: [],
  minAge: 18,
  maxAge: 80,
};

/** Dedicated opt-in discovery. This component is routed from Home by its parent. */
export function MatrimonyScreen({ session, onBack, onCall }: Props) {
  const [tab, setTab] = useState<Tab>("discover");
  const [profile, setProfile] = useState<MatrimonyProfileView | null>(null);
  const [verification, setVerification] = useState<MatrimonyVerificationView | null>(null);
  const [draft, setDraft] = useState<Draft>(emptyDraft);
  const [consent, setConsent] = useState(false);
  const [candidates, setCandidates] = useState<MatrimonyCandidate[]>([]);
  const [shortlist, setShortlist] = useState<MatrimonyCandidate[]>([]);
  const [inbox, setInbox] = useState<MatrimonyInterestInbox>({ received: [], sent: [] });
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const refresh = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const saved = await getMatrimonyProfile(session);
      setProfile(saved);
      setDraft(saved ? {
        enabled: saved.enabled, introduction: saved.introduction, intent: saved.intent,
        city: saved.city ?? "", education: saved.education ?? "", profession: saved.profession ?? "",
        preferredCities: saved.preferredCities, preferredLanguages: saved.preferredLanguages,
        preferredGenders: saved.preferredGenders, minAge: saved.minAge, maxAge: saved.maxAge,
      } : emptyDraft);
      setConsent(Boolean(saved?.consentAt));
      const [people, savedPeople, received, verificationStatus] = await Promise.all([
        getMatrimonyCandidates(session), getMatrimonyShortlist(session), getMatrimonyInterests(session), getMatrimonyVerificationStatus(session),
      ]);
      setCandidates(people); setShortlist(savedPeople); setInbox(received); setVerification(verificationStatus);
    } catch (cause) {
      setError(cause instanceof ApiRequestError ? cause.message : "Matrimony could not load. Check your connection and try again.");
    } finally { setLoading(false); }
  }, [session]);

  useEffect(() => { void refresh(); }, [refresh]);

  const update = <K extends keyof Draft>(key: K, value: Draft[K]) => setDraft((current) => ({ ...current, [key]: value }));
  const save = async (enabled: boolean) => {
    setBusy(true); setError(""); setNotice("");
    const payload: SaveMatrimonyProfile = { ...draft, enabled, consentToMatrimony: enabled && consent };
    try {
      const saved = await saveMatrimonyProfile(session, payload);
      setProfile(saved); setNotice(enabled ? "Your Matrimony profile is published." : "Your Matrimony profile is paused.");
      await refresh();
    } catch (cause) {
      setError(cause instanceof ApiRequestError ? cause.message : "Your Matrimony profile could not be saved.");
    } finally { setBusy(false); }
  };

  const toggleShortlist = async (person: MatrimonyCandidate) => {
    const saveIt = !person.isShortlisted;
    setBusy(true); setError("");
    try {
      await setMatrimonyShortlist(session, person.id, saveIt);
      setCandidates((current) => current.map((item) => item.id === person.id ? { ...item, isShortlisted: saveIt } : item));
      setShortlist((current) => saveIt ? [...current.filter((item) => item.id !== person.id), { ...person, isShortlisted: true }] : current.filter((item) => item.id !== person.id));
    } catch (cause) { setError(cause instanceof ApiRequestError ? cause.message : "The shortlist could not be updated."); }
    finally { setBusy(false); }
  };

  const interest = async (person: MatrimonyCandidate) => {
    setBusy(true); setError(""); setNotice("");
    try {
      const sent = await sendMatrimonyInterest(session, person.id);
      setInbox((current) => ({ ...current, sent: [sent, ...current.sent.filter((item) => item.id !== sent.id)] }));
      setNotice("Interest sent. You can connect after they accept.");
    } catch (cause) { setError(cause instanceof ApiRequestError ? cause.message : "Interest could not be sent."); }
    finally { setBusy(false); }
  };

  const respond = async (item: MatrimonyInterestView, status: "ACCEPTED" | "DECLINED") => {
    setBusy(true); setError("");
    try {
      const updated = await respondMatrimonyInterest(session, item.id, status);
      setInbox((current) => ({ ...current, received: current.received.map((row) => row.id === item.id ? updated : row) }));
    } catch (cause) { setError(cause instanceof ApiRequestError ? cause.message : "Your response could not be saved."); }
    finally { setBusy(false); }
  };

  const call = async (interestId: string, mode: CallMode) => {
    if (!onCall) return;
    setBusy(true); setError("");
    try { onCall(await startMatrimonyIntroductionCall(session, interestId, mode)); }
    catch (cause) { setError(cause instanceof ApiRequestError ? cause.message : "The introduction call could not start."); }
    finally { setBusy(false); }
  };

  const requestLocalReview = async () => {
    setBusy(true); setError(""); setNotice("");
    try {
      const next = await requestMatrimonyReview(session);
      setVerification(next);
      setNotice("Local profile review requested. It does not verify your identity.");
    } catch (cause) { setError(cause instanceof ApiRequestError ? cause.message : "The local review request could not be sent."); }
    finally { setBusy(false); }
  };

  const safetyAction = (userId: string, action: "report" | "block") => {
    Alert.alert(action === "block" ? "Block this member?" : "Report this member?", action === "block" ? "They will no longer appear in discovery or contact you." : "The profile will be sent to UOkay moderation for review.", [
      { text: "Cancel", style: "cancel" },
      { text: action === "block" ? "Block" : "Report", style: "destructive", onPress: () => void (async () => {
        setBusy(true); setError(""); setNotice("");
        try {
          if (action === "block") {
            await blockUser(session, userId);
            setCandidates((current) => current.filter((person) => person.id !== userId));
            setShortlist((current) => current.filter((person) => person.id !== userId));
            setInbox((current) => ({ received: current.received.filter((item) => item.user.id !== userId), sent: current.sent.filter((item) => item.user.id !== userId) }));
            setNotice("Member blocked.");
          } else {
            await submitReport(session, { subjectUserId: userId, category: "OTHER", details: "Reported from Matrimony discovery." });
            setNotice("Report sent to UOkay moderation.");
          }
        } catch (cause) { setError(cause instanceof ApiRequestError ? cause.message : "This safety action could not be completed."); }
        finally { setBusy(false); }
      })() },
    ]);
  };

  const published = Boolean(profile?.enabled && profile.consentAt);
  const visibleCandidates = useMemo(() => tab === "shortlist" ? shortlist : candidates, [tab, shortlist, candidates]);
  return <View style={styles.page}>
    <View style={styles.header}>
      <Pressable accessibilityRole="button" accessibilityLabel="Back to Home" onPress={onBack} style={styles.iconButton}><Ionicons name="chevron-back" size={22} color={colors.textPrimary} /></Pressable>
      <View style={{ flex: 1 }}><Text style={styles.title}>Matrimony</Text><Text style={styles.subtitle}>An opt-in space for serious introductions</Text></View>
      <Pressable accessibilityRole="button" accessibilityLabel="Refresh Matrimony" onPress={() => void refresh()} style={styles.iconButton}><Ionicons name="refresh-outline" size={19} color={colors.primary} /></Pressable>
    </View>
    <View style={styles.tabs}>{([
      ["discover", "Discover"], ["shortlist", "Shortlist"], ["interests", "Interests"], ["profile", "My profile"],
    ] as const).map(([key, label]) => <Pressable key={key} accessibilityRole="tab" accessibilityState={{ selected: tab === key }} onPress={() => setTab(key)} style={[styles.tab, tab === key && styles.activeTab]}><Text style={[styles.tabText, tab === key && styles.activeTabText]}>{label}</Text></Pressable>)}</View>
    {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
    {notice ? <Text style={styles.notice}>{notice}</Text> : null}
    {loading ? <ActivityIndicator color={colors.primary} style={{ marginTop: 36 }} /> : tab === "profile" ? <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <View style={styles.infoCard}><Ionicons name="shield-checkmark-outline" size={21} color={colors.primary} /><Text style={styles.infoText}>Your regular UOkay profile is never shared here automatically. Only publish after you opt in.</Text></View>
      {published ? <View style={styles.verificationCard}><View style={styles.verificationHeader}><Ionicons name="shield-outline" size={20} color={colors.primary} /><Text style={styles.label}>Profile review</Text></View><Text style={styles.infoText}>{verification?.status === "PENDING" ? "A local review request is pending." : verification?.status === "REVIEWED" ? "Local profile review recorded." : verification?.status === "DECLINED" ? "The local profile review request was declined." : "No local review request yet."}</Text><Text style={styles.verificationNote}>This local review is not identity verification. Identity remains unverified; no documents are collected and no identity provider is configured.</Text>{verification?.status !== "PENDING" && verification?.status !== "REVIEWED" ? <Action label={busy ? "Sending request…" : "Request local review"} disabled={busy} onPress={() => void requestLocalReview()} /> : null}</View> : null}
      <Text style={styles.label}>Relationship intention</Text><View style={styles.chips}>{(["MARRIAGE", "SERIOUS_RELATIONSHIP"] as const).map((intent) => { const selected = draft.intent === intent; return <Pressable key={intent} accessibilityRole="radio" accessibilityState={{ selected }} onPress={() => update("intent", intent)} style={[styles.chip, selected && styles.chipActive]}><Text style={[styles.chipText, selected && styles.chipTextActive]}>{intent === "MARRIAGE" ? "Marriage" : "Serious relationship"}</Text></Pressable>; })}</View>
      <Field label="Introduction (20–500 characters)" value={draft.introduction} onChangeText={(value) => update("introduction", value)} placeholder="Share what matters to you" multiline maxLength={500} />
      <Field label="City" value={draft.city ?? ""} onChangeText={(value) => update("city", value)} placeholder="Your city" />
      <Field label="Education" value={draft.education ?? ""} onChangeText={(value) => update("education", value)} placeholder="Optional" />
      <Field label="Profession" value={draft.profession ?? ""} onChangeText={(value) => update("profession", value)} placeholder="Optional" />
      <View style={styles.twoFields}><Field label="Minimum age" value={String(draft.minAge)} onChangeText={(value) => update("minAge", Number(value) || 18)} placeholder="18" keyboardType="number-pad" /><Field label="Maximum age" value={String(draft.maxAge)} onChangeText={(value) => update("maxAge", Number(value) || 18)} placeholder="80" keyboardType="number-pad" /></View>
      <Field label="Preferred cities (comma separated)" value={draft.preferredCities.join(", ")} onChangeText={(value) => update("preferredCities", splitValues(value))} placeholder="Optional" />
      <Field label="Preferred languages (comma separated)" value={draft.preferredLanguages.join(", ")} onChangeText={(value) => update("preferredLanguages", splitValues(value))} placeholder="Optional" />
      <Text style={styles.label}>Preferred genders</Text><View style={styles.chips}>{(["FEMALE", "MALE", "OTHER"] as const).map((gender) => { const selected = draft.preferredGenders.includes(gender); return <Pressable key={gender} accessibilityRole="checkbox" accessibilityState={{ checked: selected }} onPress={() => update("preferredGenders", selected ? draft.preferredGenders.filter((item) => item !== gender) : [...draft.preferredGenders, gender])} style={[styles.chip, selected && styles.chipActive]}><Text style={[styles.chipText, selected && styles.chipTextActive]}>{gender === "FEMALE" ? "Women" : gender === "MALE" ? "Men" : "Other"}</Text></Pressable>; })}</View>
      <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: consent }} onPress={() => setConsent((current) => !current)} style={styles.consent}><Ionicons name={consent ? "checkbox" : "square-outline"} size={22} color={consent ? colors.primary : colors.textMuted} /><Text style={styles.consentText}>I choose to participate in Matrimony and allow this separate profile to be shown to other opted-in members.</Text></Pressable>
      <Action label={busy ? "Saving…" : published ? "Save Matrimony profile" : "Publish my profile"} disabled={busy || !consent || draft.introduction.trim().length < 20 || !draft.city?.trim()} onPress={() => void save(true)} />
      {published ? <Action label="Pause my profile" variant="outline" disabled={busy} onPress={() => void save(false)} /> : null}
    </ScrollView> : tab === "interests" ? <ScrollView contentContainerStyle={styles.content}>
      <Text style={styles.sectionTitle}>Received interests</Text>
      {inbox.received.map((item) => <InterestCard key={item.id} item={item} incoming onAccept={() => void respond(item, "ACCEPTED")} onDecline={() => void respond(item, "DECLINED")} busy={busy} onCall={(mode) => void call(item.id, mode)} onSafety={(action) => safetyAction(item.user.id, action)} />)}
      {!inbox.received.length ? <Empty copy="When someone sends you interest, it will appear here." /> : null}
      <Text style={styles.sectionTitle}>Sent interests</Text>
      {inbox.sent.map((item) => <InterestCard key={item.id} item={item} busy={busy} onCall={(mode) => void call(item.id, mode)} onSafety={(action) => safetyAction(item.user.id, action)} />)}
      {!inbox.sent.length ? <Empty copy="Profiles you contact will appear here." /> : null}
    </ScrollView> : <ScrollView contentContainerStyle={styles.content}>
      {!published ? <View style={styles.infoCard}><Ionicons name="lock-closed-outline" size={20} color={colors.textMuted} /><Text style={styles.infoText}>Create and publish your Matrimony profile to see opted-in members.</Text><Action label="Set up profile" onPress={() => setTab("profile")} /></View> : null}
      {published && tab === "discover" ? <Text style={styles.sectionTitle}>Profiles that fit your preferences</Text> : null}
      {published && tab === "shortlist" ? <Text style={styles.sectionTitle}>Your shortlist</Text> : null}
      {published ? visibleCandidates.map((person) => <CandidateCard key={person.id} person={person} busy={busy} onShortlist={() => void toggleShortlist(person)} onInterest={() => void interest(person)} onSafety={(action) => safetyAction(person.id, action)} />) : null}
      {published && !visibleCandidates.length ? <Empty copy={tab === "shortlist" ? "Profiles you save will appear here." : "No profiles match your current preferences yet."} /> : null}
      {published && tab === "discover" ? <Text style={styles.privacyNote}>Suggestions match age, gender, location and language preferences. No compatibility scores are invented.</Text> : null}
    </ScrollView>}
  </View>;
}

function Field({ label, value, onChangeText, placeholder, multiline, maxLength, keyboardType }: { label: string; value: string; onChangeText: (value: string) => void; placeholder: string; multiline?: boolean; maxLength?: number; keyboardType?: "number-pad" | "default" }) {
  return <View style={styles.field}><Text style={styles.label}>{label}</Text><TextInput accessibilityLabel={label} value={value} onChangeText={onChangeText} placeholder={placeholder} placeholderTextColor={colors.textMuted} multiline={multiline} maxLength={maxLength} keyboardType={keyboardType ?? "default"} style={[styles.input, multiline && styles.multiline]} /></View>;
}

function CandidateCard({ person, busy, onShortlist, onInterest, onSafety }: { person: MatrimonyCandidate; busy: boolean; onShortlist: () => void; onInterest: () => void; onSafety: (action: "report" | "block") => void }) {
  const location = publicLocationPresentation(true, person.city);
  return <View style={styles.personCard}>
    <View style={styles.personTop}><ProfileAvatar imageUri={person.avatarUrl} fallbackImageUri={person.defaultAvatar?.assetKey} displayName={person.nickname} gender={person.gender} size={58} /><View style={{ flex: 1, minWidth: 0 }}><Text style={styles.personName}>{person.nickname}, {person.age}</Text>{location ? <Text accessibilityLabel={location.accessibilityLabel} style={styles.personMeta}>{location.text}</Text> : null}<Text style={styles.personMeta}>{person.intent === "MARRIAGE" ? "Looking for marriage" : "Serious relationship"}</Text></View><Pressable accessibilityRole="button" accessibilityLabel={person.isShortlisted ? "Remove from shortlist" : "Add to shortlist"} accessibilityState={{ selected: person.isShortlisted }} disabled={busy} onPress={onShortlist} style={styles.smallIcon}><Ionicons name={person.isShortlisted ? "bookmark" : "bookmark-outline"} size={20} color={colors.primary} /></Pressable></View>
    <Text style={styles.intro}>{person.introduction}</Text>
    <Text style={styles.personMeta}>{[person.education, person.profession, person.sharedLanguages.length ? `Speaks ${person.sharedLanguages.join(", ")}` : null].filter(Boolean).join(" · ") || "Shared details appear when available"}</Text>
    {person.sharedCityPreference ? <Text style={styles.matchReason}>Matches your city preference</Text> : null}
    <View style={styles.actions}><Action label="Send interest" disabled={busy} onPress={onInterest} />{person.isShortlisted ? <Text style={styles.savedTag}>Shortlisted</Text> : null}</View>
    <SafetyActions disabled={busy} onSafety={onSafety} />
  </View>;
}

function InterestCard({ item, incoming = false, onAccept, onDecline, busy, onCall, onSafety }: { item: MatrimonyInterestView; incoming?: boolean; onAccept?: () => void; onDecline?: () => void; busy: boolean; onCall: (mode: CallMode) => void; onSafety: (action: "report" | "block") => void }) {
  const location = publicLocationPresentation(true, item.user.city);
  const callReady = item.matched && item.user.presence === "AVAILABLE";
  return <View style={styles.personCard}><View style={styles.personTop}><ProfileAvatar imageUri={item.user.avatarUrl} fallbackImageUri={item.user.defaultAvatar?.assetKey} displayName={item.user.nickname} gender={item.user.gender} size={50} /><View style={{ flex: 1 }}><Text style={styles.personName}>{item.user.nickname}, {item.user.age}</Text>{location ? <Text accessibilityLabel={location.accessibilityLabel} style={styles.personMeta}>{location.text}</Text> : null}<Text style={styles.status}>{item.matched ? "Mutual interest" : "Waiting for a response"}</Text></View></View>{item.message ? <Text style={styles.intro}>{item.message}</Text> : null}
    {incoming && item.status === "PENDING" ? <View style={styles.actions}><Action label="Accept" disabled={busy} onPress={onAccept ?? (() => undefined)} /><Action label="Decline" variant="outline" disabled={busy} onPress={onDecline ?? (() => undefined)} /></View> : null}
    {callReady ? <CallActions audio={item.user.audioCallsEnabled} video={item.user.videoCallsEnabled} disabled={busy} onCall={onCall} /> : item.matched ? <Text style={styles.personMeta}>Audio and video introductions appear when this member is available.</Text> : null}
    <SafetyActions disabled={busy} onSafety={onSafety} />
  </View>;
}

function SafetyActions({ disabled, onSafety }: { disabled: boolean; onSafety: (action: "report" | "block") => void }) {
  return <View style={styles.safetyActions}><Pressable accessibilityRole="button" disabled={disabled} onPress={() => onSafety("report")}><Text style={styles.safetyText}>Report</Text></Pressable><Pressable accessibilityRole="button" disabled={disabled} onPress={() => onSafety("block")}><Text style={styles.safetyText}>Block</Text></Pressable></View>;
}

function CallActions({ audio, video, disabled, onCall }: { audio: boolean; video: boolean; disabled: boolean; onCall: (mode: CallMode) => void }) {
  return <View style={styles.actions}>{audio ? <Action label="Audio introduction" disabled={disabled} onPress={() => onCall("AUDIO")} /> : null}{video ? <Action label="Video introduction" variant="blue" disabled={disabled} onPress={() => onCall("VIDEO")} /> : null}</View>;
}

function Action({ label, onPress, disabled = false, variant = "pink" }: { label: string; onPress: () => void; disabled?: boolean; variant?: "pink" | "blue" | "outline" }) {
  return <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress} style={[styles.action, variant === "blue" && styles.actionBlue, variant === "outline" && styles.actionOutline, disabled && { opacity: 0.55 }]}><Text style={[styles.actionText, variant === "outline" && styles.actionTextOutline]}>{label}</Text></Pressable>;
}

function Empty({ copy }: { copy: string }) { return <View style={styles.empty}><Ionicons name="people-outline" size={22} color={colors.textMuted} /><Text style={styles.emptyText}>{copy}</Text></View>; }
function splitValues(value: string) { return [...new Set(value.split(",").map((item) => item.trim()).filter(Boolean))]; }

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.background },
  header: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingTop: 8, paddingBottom: 12 },
  iconButton: { width: 42, height: 42, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: colors.white, borderWidth: 1, borderColor: colors.border },
  title: { color: colors.textPrimary, fontSize: 22, fontWeight: "800" },
  subtitle: { color: colors.textSecondary, fontSize: 12 },
  tabs: { flexDirection: "row", gap: 5, paddingHorizontal: 12, paddingBottom: 10 },
  tab: { flex: 1, minHeight: 38, paddingHorizontal: 3, borderRadius: 13, alignItems: "center", justifyContent: "center", backgroundColor: colors.white, borderWidth: 1, borderColor: colors.border },
  activeTab: { backgroundColor: colors.primary, borderColor: colors.primary },
  tabText: { color: colors.textSecondary, fontSize: 11, fontWeight: "700" },
  activeTabText: { color: colors.white },
  content: { gap: 12, paddingHorizontal: 15, paddingBottom: 26 },
  sectionTitle: { color: colors.textPrimary, fontSize: 17, fontWeight: "800", marginTop: 4 },
  infoCard: { flexDirection: "row", alignItems: "center", gap: 9, padding: 12, borderRadius: 16, backgroundColor: colors.pinkSurface },
  infoText: { flex: 1, color: colors.textPrimary, fontSize: 12, lineHeight: 18 },
  verificationCard: { gap: 8, padding: 12, borderRadius: 16, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.border },
  verificationHeader: { flexDirection: "row", alignItems: "center", gap: 8 },
  verificationNote: { color: colors.textMuted, fontSize: 11, lineHeight: 16 },
  field: { flex: 1, gap: 5 },
  label: { color: colors.textPrimary, fontSize: 12, fontWeight: "700" },
  input: { minHeight: 44, borderWidth: 1, borderColor: colors.inputBorder, borderRadius: 13, paddingHorizontal: 12, paddingVertical: 9, color: colors.textPrimary, backgroundColor: colors.white, fontSize: 14 },
  multiline: { minHeight: 90, textAlignVertical: "top" },
  twoFields: { flexDirection: "row", gap: 10 },
  chips: { flexDirection: "row", gap: 8 },
  chip: { minHeight: 36, justifyContent: "center", paddingHorizontal: 12, borderRadius: 18, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.white },
  chipActive: { borderColor: colors.primary, backgroundColor: colors.pinkSurface },
  chipText: { color: colors.textSecondary, fontSize: 12, fontWeight: "700" },
  chipTextActive: { color: colors.primaryButton },
  consent: { flexDirection: "row", alignItems: "flex-start", gap: 9, padding: 11, borderRadius: 14, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.white },
  consentText: { flex: 1, color: colors.textSecondary, fontSize: 12, lineHeight: 18 },
  personCard: { gap: 10, padding: 12, borderRadius: 18, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.border },
  personTop: { flexDirection: "row", alignItems: "center", gap: 10 },
  personName: { color: colors.textPrimary, fontSize: 16, fontWeight: "800" },
  personMeta: { color: colors.textSecondary, fontSize: 12, lineHeight: 17 },
  intro: { color: colors.textPrimary, fontSize: 13, lineHeight: 19 },
  matchReason: { color: colors.secondary, fontSize: 11, fontWeight: "700" },
  smallIcon: { width: 38, height: 38, alignItems: "center", justifyContent: "center", borderRadius: 12, backgroundColor: colors.pinkSurface },
  actions: { flexDirection: "row", gap: 8, flexWrap: "wrap" },
  action: { minHeight: 42, paddingHorizontal: 14, borderRadius: 13, alignItems: "center", justifyContent: "center", backgroundColor: colors.primaryButton },
  actionBlue: { backgroundColor: colors.secondary },
  actionOutline: { backgroundColor: colors.white, borderWidth: 1, borderColor: colors.primary },
  actionText: { color: colors.white, fontSize: 12, fontWeight: "800" },
  actionTextOutline: { color: colors.primary },
  savedTag: { alignSelf: "center", color: colors.primary, fontSize: 11, fontWeight: "700" },
  safetyActions: { flexDirection: "row", justifyContent: "flex-end", gap: 16 },
  safetyText: { color: colors.textMuted, fontSize: 11, fontWeight: "700" },
  status: { color: colors.success, fontSize: 11, fontWeight: "800" },
  privacyNote: { textAlign: "center", color: colors.textMuted, fontSize: 11, lineHeight: 16 },
  empty: { flexDirection: "row", alignItems: "center", gap: 9, padding: 14, borderRadius: 14, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.border },
  emptyText: { flex: 1, color: colors.textSecondary, fontSize: 13, lineHeight: 18 },
  error: { color: colors.error, fontSize: 13, paddingHorizontal: 15 },
  notice: { color: colors.success, fontSize: 12, paddingHorizontal: 15 },
});
