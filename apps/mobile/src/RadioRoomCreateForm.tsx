import React,{useEffect,useRef,useState} from "react";
import {ActivityIndicator,Alert,StyleSheet,View} from "react-native";
import {Ionicons} from "@expo/vector-icons";
import type {AuthSession,LiveRoomSummary} from "@uokay/contracts";
import {LocalizedText as Text,LocalizedTextInput as TextInput,LocalizedPressable as Pressable} from "./localization";
import {endLiveRoom,getRadioRoomEditorCapability,getInterestCatalogue,getLanguageCatalogue,getLiveRooms,updateHostedRoom,type InterestCatalogueEntry,type LanguageCatalogueEntry} from "./services/api";
import {eligibleRoomLanguages,ownLiveRoom,radioEditorCanSubmit,type RadioEditorCapability,roomTitleLength,searchRoomLanguages,selectedRoomLanguage,validRadioRoomTitle,MAX_RADIO_INTERESTS,radioInterestNames,searchRadioInterests,toggleRadioInterest} from "./radio-room-create";
import {colors,sizes} from "./theme";

type Load<T>={state:'loading'|'ready'|'error';data:T};
export function RadioRoomCreateForm({session,busy,error,onCreate,onReopen,onSaved}:{
 session:AuthSession;busy:boolean;error:string;
 onCreate:(title:string,language:string,interestIds:string[])=>Promise<"created"|"conflict"|"failed">;onReopen:(room:LiveRoomSummary)=>void;onSaved:()=>void;
}){
 const [title,setTitle]=useState("");
 const [selected,setSelected]=useState("");
 const [interests,setInterests]=useState<string[]>([]);
 const [interestQuery,setInterestQuery]=useState("");
 const [interestExpanded,setInterestExpanded]=useState(false);
 const [expanded,setExpanded]=useState(false);
 const [query,setQuery]=useState("");
 const [attempt,setAttempt]=useState(0);
 const [languageAttempt,setLanguageAttempt]=useState(0);
 const [interestAttempt,setInterestAttempt]=useState(0);
 const [languageLoad,setLanguageLoad]=useState<Load<LanguageCatalogueEntry[]>>({state:"loading",data:[]});
 const [interestLoad,setInterestLoad]=useState<Load<InterestCatalogueEntry[]>>({state:"loading",data:[]});
 const [capability,setCapability]=useState<RadioEditorCapability|null>(null);
 const [directory,setDirectory]=useState<LiveRoomSummary[]>([]);
 const [conflict,setConflict]=useState(false);
 const [submitting,setSubmitting]=useState(false);
 const [endError,setEndError]=useState("");
 const lock=useRef(false);
 const mounted=useRef(true);useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
 const owner=useRef(session);owner.current=session;
 // Catalogue retry and capability retry remain independent.
 useEffect(()=>{
  let active=true;setLanguageLoad({state:"loading",data:[]});const target=owner.current;
  void getLanguageCatalogue(target).then(entries=>{if(active)setLanguageLoad({state:"ready",data:eligibleRoomLanguages(entries)});}).catch(()=>{if(active)setLanguageLoad({state:"error",data:[]});});
  return()=>{active=false;};
 },[session.user.id,languageAttempt]);
 useEffect(()=>{
  let active=true;setInterestLoad({state:"loading",data:[]});const target=owner.current;
  void getInterestCatalogue(target).then(categories=>{if(active)setInterestLoad({state:"ready",data:categories.flatMap(category=>category.interests)});}).catch(()=>{if(active)setInterestLoad({state:"error",data:[]});});
  return()=>{active=false;};
 },[session.user.id,interestAttempt]);
 useEffect(()=>{
  let active=true;setCapability(null);setDirectory([]);const target=owner.current;
  void getLiveRooms(target).then(rooms=>{if(active)setDirectory(rooms);}).catch(()=>undefined);
  void getRadioRoomEditorCapability(target).then(status=>{if(active)setCapability(status);}).catch(()=>{if(active)setCapability({state:"unknown",owned:null});});
  return()=>{active=false;};
 },[session.user.id,attempt]);
 const owned=capability?.owned??(capability?.state==="ready"?null:ownLiveRoom(directory,session.user.id));
 const joinable=owned?directory.find(room=>room.id===owned.id&&room.host.id===session.user.id&&room.status==="LIVE")??null:null;
 const preset=useRef<string|null>(null);
 useEffect(()=>{
  if(!owned||languageLoad.state!=="ready"||interestLoad.state!=="ready")return;
  if(preset.current===owned.id)return;
  preset.current=owned.id;
  setTitle(owned.title);setSelected(languageLoad.data.find(entry=>entry.englishName===owned.language)?.id??"");
  setInterests((owned.interestIds??[]).filter(id=>interestLoad.data.some(item=>item.id===id)));
 },[owned,languageLoad,interestLoad]);
 const language=languageLoad.state==="ready"?selectedRoomLanguage(languageLoad.data,selected):null;
 const selectedEntry=languageLoad.data.find(entry=>entry.id===selected);
 const choices=searchRoomLanguages(languageLoad.data,query);
 const interestChoices=searchRadioInterests(interestLoad.data,interestQuery,interests);
 const interestNames=radioInterestNames(interests,interestLoad.data);
 const working=busy||submitting;
 const editing=owned?.category==="RADIO";
 const canSubmit=radioEditorCanSubmit(capability,Boolean(language),interestLoad.state==="ready"&&interests.every(id=>interestLoad.data.some(item=>item.id===id)),validRadioRoomTitle(title),working,conflict);
 async function submit(){
  if(!canSubmit||!language||lock.current)return;
  lock.current=true;setSubmitting(true);
  try{
   if(editing&&capability?.state==="ready"&&capability.owned){
    await updateHostedRoom(owner.current,capability.owned.id,{title:title.trim(),language,interestIds:interests});if(mounted.current)onSaved();
   }else if(await onCreate(title.trim(),language,interests)==="conflict"){setConflict(true);setAttempt(value=>value+1);}
  }catch{setEndError("Could not save room details. Check connection and retry.");}finally{lock.current=false;setSubmitting(false);}
 }
 function confirmEnd(){
  const room=capability?.state==="ready"?capability.owned:null;
  if(!room||working||lock.current)return;
  Alert.alert("End active room?","Everyone will leave this room.",[{text:"Cancel",style:"cancel"},{text:"End room",style:"destructive",onPress:()=>{
   if(lock.current||!mounted.current)return;
   lock.current=true;setSubmitting(true);setEndError("");
   void endLiveRoom(owner.current,room.id).then(()=>{if(mounted.current)onSaved();}).catch(()=>setEndError("Could not end room. Please retry.")).finally(()=>{lock.current=false;setSubmitting(false);});
  }}]);
 }
 return <View style={styles.form}>
  <Text style={styles.note}>Only an approved live host can start an RJ audio room.</Text>
  {capability?.state!=="ready"?<View testID="radio-editor-capability" style={styles.notice}><Text accessibilityRole="alert" style={styles.note}>{capability===null?"Checking room editing availability.":capability.state==="legacy"?"Room editing requires the latest server.":"Could not confirm room editing availability. Saving is disabled until the updated server is verified."}</Text>{capability?.state==="unknown"?<Pressable testID="radio-owner-retry" accessibilityRole="button" onPress={()=>setAttempt(value=>value+1)} style={styles.retry}><Text style={styles.link}>Retry room availability</Text></Pressable>:null}</View>:null}
  {owned?<View style={styles.notice}><Text style={styles.label}>You already have an active room.</Text><Text numberOfLines={2} style={styles.note}>{owned.title}</Text>{joinable?<Pressable testID="radio-reopen-active" accessibilityRole="button" disabled={working} onPress={()=>onReopen(joinable!)} style={styles.primary}><Text style={styles.primaryText}>Open active room</Text></Pressable>:<Text style={styles.note}>This room is not available to reopen. End it before creating another.</Text>}{endError?<Text accessibilityRole="alert" style={styles.error}>{endError}</Text>:null}<Pressable testID="radio-end-existing" accessibilityRole="button" disabled={working||capability?.state!=="ready"} onPress={confirmEnd} style={styles.retry}><Text style={styles.error}>End active room</Text></Pressable></View>:null}{!owned||editing?<>
   <View style={styles.labelRow}><Text style={styles.label}>Room title</Text><Text style={roomTitleLength(title)>60?styles.error:styles.note}>{roomTitleLength(title)}/60</Text></View>
   <TextInput testID="radio-room-title" accessibilityLabel="Room title" placeholder="What would you like to talk about?" placeholderTextColor={colors.textMuted} value={title} onChangeText={setTitle} autoCapitalize="sentences" editable={!working} style={styles.field}/>
   <Text style={styles.label}>Language</Text>
   {languageLoad.state==="loading"?<View style={styles.status}><ActivityIndicator color={colors.primaryButton}/><Text style={styles.note}>Loading languages…</Text></View>:languageLoad.state==="error"?<View style={styles.notice}><Text style={styles.error}>Could not load languages.</Text><Pressable accessibilityRole="button" onPress={()=>setLanguageAttempt(value=>value+1)} style={styles.retry}><Text style={styles.link}>Retry</Text></Pressable></View>:!languageLoad.data.length?<View style={styles.notice}><Text style={styles.note}>No languages are currently available.</Text><Pressable accessibilityRole="button" onPress={()=>setLanguageAttempt(value=>value+1)} style={styles.retry}><Text style={styles.link}>Retry</Text></Pressable></View>:<>
    <Pressable testID="radio-language-picker" accessibilityRole="button" accessibilityLabel={language?"Language: "+language:"Choose language"} accessibilityState={{expanded,disabled:working}} disabled={working} onPress={()=>{setExpanded(value=>!value);setInterestExpanded(false);setQuery("");}} style={[styles.field,styles.dropdown]}>
     <Text numberOfLines={2} style={[language?styles.label:styles.note,styles.dropdownText]}>{selectedEntry?selectedEntry.englishName:"Choose language"}</Text><Ionicons name={expanded?"chevron-up":"chevron-down"} size={20} color={colors.textSecondary}/>
    </Pressable>
    {expanded?<View style={styles.options}>
      <TextInput testID="radio-language-search" accessibilityLabel="Search languages" placeholder="Search languages" placeholderTextColor={colors.textMuted} autoCorrect={false} value={query} onChangeText={setQuery} style={styles.field}/>
      {choices.slice(0,12).map(item=><Pressable key={item.id} accessibilityRole="radio" accessibilityState={{checked:selected===item.id}} onPress={()=>{setSelected(item.id);setExpanded(false);setQuery("");}} style={styles.option}><View style={styles.optionCopy}><Text style={styles.label}>{item.englishName}</Text>{item.nativeName&&item.nativeName!==item.englishName?<Text style={styles.note}>{item.nativeName}</Text>:null}</View>{item.id===selected?<Ionicons name="checkmark-circle" size={19} color={colors.primaryButton}/>:null}</Pressable>)}
      {!choices.length?<Text style={styles.note}>No matching languages.</Text>:choices.length>12?<Text style={styles.note}>Search to find more languages.</Text>:null}
    </View>:null}
   </>}
   <View style={styles.labelRow}><Text style={styles.label}>Interests</Text><Text style={styles.note}>{interestNames.length}/{MAX_RADIO_INTERESTS}</Text></View>
   {interestLoad.state==="loading"?<View style={styles.status}><ActivityIndicator color={colors.primaryButton}/><Text style={styles.note}>Loading interests.</Text></View>:interestLoad.state==="error"?<View style={styles.notice}><Text style={styles.error}>Could not load interests.</Text><Pressable accessibilityRole="button" onPress={()=>setInterestAttempt(value=>value+1)} style={styles.retry}><Text style={styles.link}>Retry</Text></Pressable></View>:!interestLoad.data.length?<View style={styles.notice}><Text style={styles.note}>No interests are currently available.</Text><Pressable accessibilityRole="button" onPress={()=>setInterestAttempt(value=>value+1)} style={styles.retry}><Text style={styles.link}>Retry</Text></Pressable></View>:<>
    <Pressable testID="radio-interest-picker" accessibilityRole="button" accessibilityLabel={interestNames.length?"Interests: "+interestNames.join(", "):"Choose interests"} accessibilityHint="Select up to five interests." accessibilityState={{expanded:interestExpanded,disabled:working}} disabled={working} onPress={()=>{setInterestExpanded(value=>!value);setExpanded(false);setInterestQuery("");}} style={[styles.field,styles.dropdown]}>
      <Text numberOfLines={2} style={[interestNames.length?styles.label:styles.note,styles.dropdownText]}>{interestNames.length?interestNames.join(", "):"Choose interests"}</Text><Ionicons name={interestExpanded?"chevron-up":"chevron-down"} size={20} color={colors.textSecondary}/>
    </Pressable>
    {interestNames.length>0?<Pressable testID="radio-interest-clear" accessibilityRole="button" accessibilityLabel="Clear selected interests" disabled={working} onPress={()=>setInterests([])} style={styles.clear}><Text style={styles.link}>Clear selection</Text></Pressable>:null}
    {interestExpanded?<View testID="radio-interest-options" style={styles.options}>
      <TextInput testID="radio-interest-search" accessibilityLabel="Search interests" placeholder="Search interests" placeholderTextColor={colors.textMuted} autoCorrect={false} value={interestQuery} onChangeText={setInterestQuery} style={styles.field}/>
      {interestChoices.slice(0,12).map(item=>{
        const checked=interests.includes(item.id),disabled=working||(!checked&&interests.length>=MAX_RADIO_INTERESTS);
        return <Pressable accessibilityRole="checkbox" accessibilityState={{checked,disabled}} key={item.id} disabled={disabled} onPress={()=>setInterests(current=>toggleRadioInterest(current,item.id,interestLoad.data))} style={[styles.option,disabled&&styles.disabled]}><View style={styles.optionCopy}><Text style={styles.label}>{item.displayName}</Text></View><Ionicons name={checked?"checkbox":"square-outline"} size={19} color={colors.primaryButton}/></Pressable>;
      })}
      {!interestChoices.length?<Text style={styles.note}>No matching interests.</Text>:interestChoices.length>12?<Text style={styles.note}>Search to find more interests.</Text>:null}
      <Pressable testID="radio-interest-done" accessibilityRole="button" disabled={working} onPress={()=>{setInterestExpanded(false);setInterestQuery("");}} style={styles.retry}><Text style={styles.link}>Done</Text></Pressable>
    </View>:null}
   </>}
   {endError?<Text accessibilityRole="alert" style={styles.error}>{endError}</Text>:null}
   {conflict&&!editing?<Text style={styles.error}>You already have an active room. End it before creating another.</Text>:null}
   {error?<Text accessibilityRole="alert" style={styles.error}>{error}</Text>:null}
   <Pressable testID="radio-submit-create" accessibilityRole="button" accessibilityState={{disabled:!canSubmit,busy:working}} disabled={!canSubmit} onPress={()=>void submit()} style={[styles.primary,!canSubmit&&styles.disabled]}>{working?<ActivityIndicator color={colors.white}/>:<Ionicons name="add-circle-outline" color={colors.white} size={19}/>}<Text style={styles.primaryText}>{editing?"Save changes":"Create room"}</Text></Pressable>
  </>:null}
 </View>;
}
const styles=StyleSheet.create({
 form:{gap:9},labelRow:{flexDirection:"row",justifyContent:"space-between",alignItems:"center"},label:{color:colors.textPrimary,fontWeight:"700",fontSize:14},note:{color:colors.textSecondary,fontSize:12},error:{color:colors.error,fontSize:12},field:{minHeight:sizes.touchTarget,borderWidth:1,borderColor:colors.inputBorder,borderRadius:12,paddingHorizontal:12,paddingVertical:10,color:colors.textPrimary,backgroundColor:colors.surface,fontSize:14},dropdown:{flexDirection:"row",alignItems:"center",justifyContent:"space-between",gap:8},dropdownText:{flex:1},clear:{minHeight:sizes.touchTarget,justifyContent:"center",alignSelf:"flex-end",paddingHorizontal:6},status:{flexDirection:"row",alignItems:"center",gap:8,paddingVertical:8},notice:{gap:8,padding:12,borderRadius:12,backgroundColor:colors.pinkSurface},retry:{minHeight:sizes.touchTarget,justifyContent:"center"},link:{color:colors.primaryButton,fontWeight:"700"},options:{gap:3,padding:8,borderWidth:1,borderColor:colors.inputBorder,borderRadius:12,backgroundColor:colors.surface},option:{minHeight:sizes.touchTarget,flexDirection:"row",alignItems:"center",justifyContent:"space-between",paddingHorizontal:8,paddingVertical:6,borderBottomWidth:StyleSheet.hairlineWidth,borderBottomColor:colors.inputBorder},optionCopy:{flex:1},primary:{minHeight:sizes.touchTarget,backgroundColor:colors.primaryButton,borderRadius:13,flexDirection:"row",alignItems:"center",justifyContent:"center",gap:7},primaryText:{fontWeight:"800",color:colors.white},disabled:{opacity:0.5}
});
