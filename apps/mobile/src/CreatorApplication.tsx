import { Ionicons } from "@expo/vector-icons";
import type { AuthSession, CreatorApplicationView, CreatorLiveStartResult, CallMode } from "@uokay/contracts";
import React, { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Alert, StyleSheet, View } from "react-native";
import { LocalizedPressable as Pressable, LocalizedText as Text, LocalizedTextInput as TextInput } from "./localization";
import { ApiRequestError, getLanguageCatalogue,getInterestCatalogue,type LanguageCatalogueEntry,type InterestCatalogueEntry,getCreatorApplication, startCreatorLive, submitCreatorApplication, withdrawCreatorApplication } from "./services/api";
import { eligibleRoomLanguages,searchRoomLanguages,selectedRoomLanguage,searchRadioInterests,toggleRadioInterest,radioInterestNames,MAX_RADIO_INTERESTS } from "./radio-room-create";
import { creatorHostDraftReady, validateCreatorHostDraft, type CreatorHostFormField } from "./creator-host-form";
import { colors, sizes } from "./theme";

export function CreatorApplicationPanel({ session, onLiveStarted,onOpenGroup }: { session: AuthSession; onLiveStarted: (live: CreatorLiveStartResult) => void;onOpenGroup:()=>void }) {
  const [application, setApplication] = useState<CreatorApplicationView | null>(null);
  const [displayName, setDisplayName] = useState("");
  const [introduction, setIntroduction] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [plannedTitle,setPlannedTitle]=useState("");
  const [plannedPurpose,setPlannedPurpose]=useState("");
  const [languages,setLanguages]=useState<LanguageCatalogueEntry[]|null>(null);
  const [topics,setTopics]=useState<InterestCatalogueEntry[]|null>(null);
  const [languageId,setLanguageId]=useState("");
  const [interestIds,setInterestIds]=useState<string[]>([]);
  const [dropdown,setDropdown]=useState<"language"|"interests"|null>(null);
  const [query,setQuery]=useState("");
  const [catalogError,setCatalogError]=useState(false);
  const [catalogAttempt,setCatalogAttempt]=useState(0);
  const [statusKnown,setStatusKnown]=useState(false);
  const [touched,setTouched]=useState<Partial<Record<CreatorHostFormField,boolean>>>({});
  const [hostNameTaken,setHostNameTaken]=useState(false);
  const lock=React.useRef(false);
  const [liveTitle, setLiveTitle] = useState("");
  const [liveLanguage, setLiveLanguage] = useState("");

  const refresh = useCallback(async () => {
    setLoading(true);setStatusKnown(false);
    try { setApplication(await getCreatorApplication(session)); setError("");setStatusKnown(true); }
    catch (cause) { setError(cause instanceof ApiRequestError ? cause.message : "Could not load your creator application."); }
    finally { setLoading(false); }
  }, [session]);

  useEffect(() => { void refresh(); }, [refresh]);
  useEffect(()=>{
    let active=true;setCatalogError(false);setLanguages(null);setTopics(null);
    void getLanguageCatalogue(session).then(entries=>{if(active)setLanguages(eligibleRoomLanguages(entries));}).catch(()=>{if(active)setCatalogError(true);});
    void getInterestCatalogue(session).then(categories=>{if(active)setTopics(categories.flatMap(category=>category.interests));}).catch(()=>{if(active)setCatalogError(true);});
    return()=>{active=false;};
  },[session.user.id,catalogAttempt]);
  const plannedLanguage=languages?selectedRoomLanguage(languages,languageId):null;
  const hostDraft={displayName,introduction,plannedRoomTitle:plannedTitle,plannedRoomPurpose:plannedPurpose,languageId,languageIds:languages?.map(entry=>entry.id)??[],interestIds,availableInterestIds:topics?.map(entry=>entry.id)??[]};
  const draftErrors=validateCreatorHostDraft(hostDraft);
  const planReady=statusKnown&&languages!==null&&topics!==null&&creatorHostDraftReady(hostDraft);
  const showFieldError=(field:CreatorHostFormField)=>Boolean(touched[field]);

  function touchField(field:CreatorHostFormField){setTouched(current=>({...current,[field]:true}));}


  async function submit() {
    if(lock.current||loading||busy||!statusKnown||!planReady||!plannedLanguage)return;
    lock.current=true;setBusy(true); setError(""); setNotice("");
    try {
      const next = await submitCreatorApplication(session, { displayName: displayName.trim(), introduction: introduction.trim(),plannedRoomTitle:plannedTitle.trim(),plannedRoomPurpose:plannedPurpose.trim(),plannedRoomLanguage:plannedLanguage,plannedRoomInterestIds:interestIds });
      setApplication(next); setNotice("Your local creator application was submitted.");
    } catch (cause) {
      if(cause instanceof ApiRequestError&&cause.code==="HOST_NAME_TAKEN") { setHostNameTaken(true);setTouched(current=>({...current,displayName:true}));setError(""); }
      else setError(cause instanceof ApiRequestError ? cause.message : "Could not submit your application.");
    }
    finally { lock.current=false;setBusy(false); }
  }

  function confirmWithdraw() {
    Alert.alert("Withdraw host application?", "The pending application will be withdrawn. You can apply again later.", [
      { text: "Keep application", style: "cancel" },
      { text: "Withdraw", style: "destructive", onPress: () => void withdraw() },
    ]);
  }

  async function withdraw() {
    setBusy(true); setError(""); setNotice("");
    try { setApplication(await withdrawCreatorApplication(session)); setNotice("Your application was withdrawn."); }
    catch (cause) { setError(cause instanceof ApiRequestError ? cause.message : "Could not withdraw your application."); }
    finally { setBusy(false); }
  }

  async function startLive(mediaMode: CallMode) {
    setBusy(true); setError(""); setNotice("");
    try {
      const live = await startCreatorLive(session, { title: liveTitle.trim(), language: liveLanguage.trim(), mediaMode });
      onLiveStarted(live);
    } catch (cause) { setError(cause instanceof ApiRequestError ? cause.message : "Could not start the local creator broadcast."); }
    finally { setBusy(false); }
  }

  const canApply = statusKnown&&(!application || application.status === "REJECTED" || application.status === "WITHDRAWN");
  return <View style={styles.card}>
    <View style={styles.heading}><View style={styles.icon}><Ionicons name="mic-outline" size={20} color={colors.accent} /></View><View style={{ flex: 1 }}><Text style={styles.title}>Creator & host</Text><Text style={styles.caption}>{application?.qaTemporary ? "TEMPORARY HOST ACCESS" : "HOST APPLICATION"}</Text></View>{loading ? <ActivityIndicator size="small" color={colors.primaryButton} /> : application ? <Text style={[styles.status, application.status === "APPROVED" && styles.approved]}>{application.qaTemporary ? "TEMPORARY ACCESS" : application.status}</Text> : null}</View>
    <Text style={styles.note}>Share why you’d like to host conversations. Identity verification is unavailable. Do not submit identity or banking documents.</Text>
    {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
    {notice ? <Text style={styles.notice}>{notice}</Text> : null}
    {application && statusKnown && !canApply ? <View style={styles.application}><Text style={styles.name}>{application.displayName}</Text><Text style={styles.introduction}>{application.introduction}</Text>{application.plannedRoomTitle?<Text style={styles.name}>{application.plannedRoomTitle}</Text>:null}{application.plannedRoomLanguage?<Text>{application.plannedRoomLanguage}</Text>:null}{application.plannedRoomPurpose?<Text>{application.plannedRoomPurpose}</Text>:null}<Text style={styles.updated}>Status updated {new Date(application.updatedAt).toLocaleDateString()}</Text>{application.status === "PENDING" ? <Action label="Withdraw application" icon="close-circle-outline" disabled={busy} onPress={confirmWithdraw} /> : application.status === "APPROVED" ? <>
      <Text style={styles.note}>{application.qaTemporary ? `Temporary creator access expires ${application.qaAccessExpiresAt ? new Date(application.qaAccessExpiresAt).toLocaleString() : "automatically"}. It is not an identity badge. ` : "Creator approval is not identity verification. "}Broadcasts are available when live media is ready. Recording, payments, paid gifts and payouts are unavailable.</Text>
      <Input label="Live title" value={liveTitle} onChangeText={setLiveTitle} placeholder="Name this live session" maxLength={100} />
      <Input label="Language" value={liveLanguage} onChangeText={setLiveLanguage} placeholder="English" maxLength={32} />
      <View style={styles.liveActions}>
        <Action label="Open Group Live Room" icon="radio-outline" disabled={busy || loading || !statusKnown} onPress={onOpenGroup} />
        <Action label="Start audio live" icon="mic-outline" disabled={busy || loading || liveTitle.trim().length < 3 || liveLanguage.trim().length < 2} onPress={() => void startLive("AUDIO")} />
        <Action label="Start video live" icon="videocam-outline" variant="video" disabled={busy || loading || liveTitle.trim().length < 3 || liveLanguage.trim().length < 2} onPress={() => void startLive("VIDEO")} />
      </View>
    </> : null}</View> : null}
    {!statusKnown ? loading ? <View style={styles.loadingState}><ActivityIndicator size="small" color={colors.primaryButton} /><Text style={styles.note}>Checking application status…</Text></View> : <View style={styles.loadingState}><Text style={styles.error}>Application status is unavailable. Retry before editing or applying.</Text><Action label="Retry application status" icon="refresh" disabled={busy} onPress={() => void refresh()} /></View> : null}
    {canApply ? <>
      {application?.status === "REJECTED" ? <Text style={styles.note}>You can update your application and submit again.</Text> : null}
      <View style={styles.formSection}>
        <Text style={styles.sectionTitle}>About you</Text>
        <Input label="Host name (2-80 characters)" value={displayName} onChangeText={value=>{setDisplayName(value);setHostNameTaken(false);}} onBlur={()=>touchField("displayName")} error={hostNameTaken?"This host name is already reserved. Choose another.":showFieldError("displayName")?draftErrors.displayName:undefined} placeholder="How listeners will know you" maxLength={80} />
        <Input label="Introduction (20-500 characters)" value={introduction} onChangeText={setIntroduction} onBlur={()=>touchField("introduction")} error={showFieldError("introduction")?draftErrors.introduction:undefined} placeholder="What kind of conversations would you host?" multiline maxLength={500} />
      </View>
      <View style={styles.formSection}>
        <Text style={styles.sectionTitle}>Your first room</Text>
        <Input label="Room title (3-100 characters)" value={plannedTitle} onChangeText={setPlannedTitle} onBlur={()=>touchField("plannedRoomTitle")} error={showFieldError("plannedRoomTitle")?draftErrors.plannedRoomTitle:undefined} placeholder="Your proposed room title" maxLength={100} />
        <Input label="Room purpose (10-500 characters)" value={plannedPurpose} onChangeText={setPlannedPurpose} onBlur={()=>touchField("plannedRoomPurpose")} error={showFieldError("plannedRoomPurpose")?draftErrors.plannedRoomPurpose:undefined} placeholder="Describe what you plan to host" multiline maxLength={500}/>
        <View style={styles.field}>
          <Text style={styles.label}>Language (choose one)</Text>
          <Pressable accessibilityRole="button" accessibilityState={{expanded:dropdown==="language",disabled:!languages||busy}} disabled={!languages||busy} onPress={()=>{touchField("languageId");setDropdown(dropdown==="language"?null:"language");setQuery("");}} style={[styles.selector,plannedLanguage&&styles.selectorChosen]}><Text style={plannedLanguage?styles.name:styles.selectorPlaceholder}>{plannedLanguage??"Choose a supported language"}</Text><Ionicons name={dropdown==="language"?"chevron-up":"chevron-down"} size={17} color={colors.textSecondary} /></Pressable>
          {showFieldError("languageId")&&draftErrors.languageId?<Text style={styles.fieldError}>{draftErrors.languageId}</Text>:null}
          {dropdown==="language"&&languages?<View style={styles.optionPanel}><Input label="Search languages" value={query} onChangeText={setQuery} placeholder="Search languages" maxLength={80}/>{searchRoomLanguages(languages,query).slice(0,12).map(entry=><Pressable key={entry.id} accessibilityRole="radio" accessibilityState={{checked:entry.id===languageId}} onPress={()=>{setLanguageId(entry.id);touchField("languageId");setDropdown(null);}} style={[styles.option,entry.id===languageId&&styles.optionSelected]}><Text style={styles.optionText}>{entry.englishName} {entry.nativeName!==entry.englishName?entry.nativeName:""}</Text>{entry.id===languageId?<Ionicons name="checkmark-circle" size={18} color={colors.primaryButton} />:null}</Pressable>)}</View>:null}
        </View>
        <View style={styles.field}>
          <Text style={styles.label}>Interests (choose 1-5) ({interestIds.length}/{MAX_RADIO_INTERESTS})</Text>
          <Pressable accessibilityRole="button" accessibilityState={{expanded:dropdown==="interests",disabled:!topics||busy}} disabled={!topics||busy} onPress={()=>{touchField("interestIds");setDropdown(dropdown==="interests"?null:"interests");setQuery("");}} style={[styles.selector,interestIds.length>0&&styles.selectorChosen]}><Text style={interestIds.length?styles.name:styles.selectorPlaceholder}>{topics&&interestIds.length?radioInterestNames(interestIds,topics).join(", "):"Choose 1 to 5 interests"}</Text><Ionicons name={dropdown==="interests"?"chevron-up":"chevron-down"} size={17} color={colors.textSecondary} /></Pressable>
          {showFieldError("interestIds")&&draftErrors.interestIds?<Text style={styles.fieldError}>{draftErrors.interestIds}</Text>:null}
          {dropdown==="interests"&&topics?<View style={styles.optionPanel}><Input label="Search interests" value={query} onChangeText={setQuery} placeholder="Search interests" maxLength={80}/><View style={styles.selectedInterestRow}>{radioInterestNames(interestIds,topics).map(name=><View key={name} style={styles.selectedInterest}><Text style={styles.selectedInterestText}>{name}</Text></View>)}</View>{searchRadioInterests(topics,query,interestIds).slice(0,12).map(item=><Pressable key={item.id} accessibilityRole="checkbox" accessibilityState={{checked:interestIds.includes(item.id),disabled:!interestIds.includes(item.id)&&interestIds.length>=MAX_RADIO_INTERESTS}} disabled={!interestIds.includes(item.id)&&interestIds.length>=MAX_RADIO_INTERESTS} onPress={()=>{setInterestIds(current=>toggleRadioInterest(current,item.id,topics));touchField("interestIds");}} style={[styles.option,interestIds.includes(item.id)&&styles.optionSelected]}><Text style={styles.optionText}>{item.displayName}</Text>{interestIds.includes(item.id)?<Ionicons name="checkmark-circle" size={18} color={colors.primaryButton} />:null}</Pressable>)}<Action label="Done" icon="checkmark" disabled={false} onPress={()=>setDropdown(null)} /></View>:null}
        </View>
        {catalogError?<Action label="Retry language and interest options" icon="refresh" disabled={busy} onPress={()=>setCatalogAttempt(value=>value+1)}/>:languages===null||topics===null?<Text style={styles.note}>Loading language and interest options…</Text>:null}
      </View>
      <Action label={busy ? "Submitting…" : !statusKnown||loading ? "Checking application…" : languages===null||topics===null ? "Loading options…" : "Apply to host"} icon="paper-plane-outline" disabled={loading || busy || !planReady || !plannedLanguage} onPress={() => void submit()} />
    </> : null}
  </View>;
}

function Input({ label, value, onChangeText, placeholder, multiline = false, maxLength, onBlur, error }: { label: string; value: string; onChangeText: (value: string) => void; placeholder: string; multiline?: boolean; maxLength: number; onBlur?:()=>void; error?:string }) {
  return <View style={styles.field}><Text style={styles.label}>{label}</Text><TextInput accessibilityLabel={label} accessibilityState={error?{invalid:true}:undefined} value={value} onChangeText={onChangeText} onBlur={onBlur} placeholder={placeholder} placeholderTextColor={colors.textMuted} maxLength={maxLength} multiline={multiline} autoCapitalize="sentences" style={[styles.input, multiline && styles.multiline,error&&styles.inputInvalid]} />{error?<Text accessibilityRole="alert" style={styles.fieldError}>{error}</Text>:null}</View>;
}

function Action({ label, icon, disabled, onPress, variant = "primary" }: { label: string; icon: keyof typeof Ionicons.glyphMap; disabled: boolean; onPress: () => void; variant?: "primary" | "video" }) {
  return <Pressable accessibilityRole="button" accessibilityState={{ disabled }} disabled={disabled} onPress={onPress} style={[styles.action, variant === "video" && styles.videoAction, disabled && styles.disabled]}><Ionicons name={icon} size={16} color={disabled ? colors.textMuted : colors.white} /><Text style={[styles.actionText, disabled && styles.actionTextDisabled]}>{label}</Text></Pressable>;
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: 18, padding: 14, gap: 10 },
  heading: { flexDirection: "row", alignItems: "center", gap: 10 },
  icon: { width: 36, height: 36, borderRadius: 12, backgroundColor: colors.pinkSurface, alignItems: "center", justifyContent: "center" },
  title: { color: colors.textPrimary, fontSize: 15, fontWeight: "800" },
  caption: { color: colors.textMuted, fontSize: 9, fontWeight: "700", marginTop: 2 },
  status: { color: colors.warning, fontSize: 9, fontWeight: "900" },
  approved: { color: colors.success },
  note: { color: colors.textMuted, fontSize: 10, lineHeight: 15 },
  loadingState: { alignItems: "flex-start", gap: 8, paddingVertical: 4 },
  error: { color: colors.error, fontSize: 11 },
  notice: { color: colors.primaryButton, fontSize: 11, fontWeight: "700" },
  formSection: { gap: 10, padding: 11, borderWidth: 1, borderColor: colors.border, borderRadius: 14, backgroundColor: colors.lavenderSurface },
  sectionTitle: { color: colors.textPrimary, fontSize: 12, fontWeight: "800" },
  application: { borderTopWidth: 1, borderColor: colors.border, paddingTop: 10, gap: 8 },
  name: { color: colors.textPrimary, fontSize: 13, fontWeight: "800" },
  introduction: { color: colors.textSecondary, fontSize: 11, lineHeight: 16 },
  updated: { color: colors.textMuted, fontSize: 9 },
  field: { gap: 5 },
  label: { color: colors.textSecondary, fontSize: 10, fontWeight: "700" },
  input: { minHeight: 42, borderWidth: 1, borderColor: colors.border, borderRadius: 11, paddingHorizontal: 11, paddingVertical: 8, color: colors.textPrimary, backgroundColor: colors.white, fontSize: 12 },
  inputInvalid: { borderColor: colors.error },
  fieldError: { color: colors.error, fontSize: 10, lineHeight: 14 },
  selector: { minHeight: 42, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8, borderWidth: 1, borderColor: colors.border, borderRadius: 11, paddingHorizontal: 11, paddingVertical: 8, backgroundColor: colors.white },
  selectorChosen: { borderColor: colors.primaryButton },
  selectorPlaceholder: { color: colors.textMuted, fontSize: 12, flex: 1 },
  optionPanel: { gap: 6, padding: 8, borderWidth: 1, borderColor: colors.border, borderRadius: 12, backgroundColor: colors.white },
  option: { minHeight: 40, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8, borderWidth: 1, borderColor: colors.border, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 7 },
  optionSelected: { borderColor: colors.primaryButton, backgroundColor: colors.pinkSurface },
  optionText: { flex: 1, color: colors.textPrimary, fontSize: 12 },
  selectedInterestRow: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  selectedInterest: { maxWidth: "100%", borderRadius: 9, backgroundColor: colors.blueSurface, paddingHorizontal: 8, paddingVertical: 5 },
  selectedInterestText: { color: colors.textPrimary, fontSize: 10, fontWeight: "700" },
  multiline: { minHeight: 82, textAlignVertical: "top" },
  action: { minHeight: sizes.button.minHeight, alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: 7, borderRadius: 12, backgroundColor: colors.primary, paddingHorizontal: 14, paddingVertical: 9 },
  actionText: { color: colors.white, fontSize: 12, fontWeight: "800" },
  liveActions: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  videoAction: { backgroundColor: colors.secondary },
  actionTextDisabled: { color: colors.textSecondary },
  disabled: { backgroundColor: colors.blueSurface, borderWidth: 1, borderColor: colors.inputBorder },
});
