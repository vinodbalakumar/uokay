import React,{useEffect,useRef,useState} from "react";
import {ActivityIndicator,Alert,StyleSheet,View} from "react-native";
import {Ionicons} from "@expo/vector-icons";
import type {AuthSession,LiveRoomSummary} from "@uokay/contracts";
import {LocalizedText as Text,LocalizedTextInput as TextInput,LocalizedPressable as Pressable} from "./localization";
import {ApiRequestError,endLiveRoom,getCurrentHostedRoom,getInterestCatalogue,getLanguageCatalogue,getLiveRooms,updateHostedRoom,type CurrentHostedRoom,type InterestCatalogueEntry,type LanguageCatalogueEntry} from "./services/api";
import {eligibleRoomLanguages,ownLiveRoom,roomTitleLength,searchRoomLanguages,selectedRoomLanguage,validRadioRoomTitle} from "./radio-room-create";
import {colors,sizes} from "./theme";

type Result={languages:LanguageCatalogueEntry[];interests:InterestCatalogueEntry[];owned:CurrentHostedRoom|null;joinable:LiveRoomSummary|null;error:boolean};
export function RadioRoomCreateForm({session,busy,error,onCreate,onReopen,onSaved}:{
 session:AuthSession;busy:boolean;error:string;
 onCreate:(title:string,language:string,interestIds:string[])=>Promise<"created"|"conflict"|"failed">;onReopen:(room:LiveRoomSummary)=>void;onSaved:()=>void;
}){
 const [title,setTitle]=useState("");
 const [selected,setSelected]=useState("");
 const [interests,setInterests]=useState<string[]>([]);
 const [interestQuery,setInterestQuery]=useState("");
 const [expanded,setExpanded]=useState(false);
 const [query,setQuery]=useState("");
 const [attempt,setAttempt]=useState(0);
 const [result,setResult]=useState<Result|null>(null);
 const [conflict,setConflict]=useState(false);
 const [submitting,setSubmitting]=useState(false);
 const [endError,setEndError]=useState("");
 const lock=useRef(false);
 const mounted=useRef(true);useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
 const owner=useRef(session);owner.current=session;
 useEffect(()=>{
  let active=true;setResult(null);
  const target=owner.current;
  void Promise.all([getLanguageCatalogue(target),getInterestCatalogue(target),getLiveRooms(target).catch(()=>null),getCurrentHostedRoom(target).catch(cause=>{
   if(cause instanceof ApiRequestError&&cause.statusCode===404)return undefined;
   throw cause;
  })]).then(([languages,categories,rooms,current])=>{
   if(!active)return;
   if(current===undefined&&!rooms)throw new Error("Room availability unknown");
   const owned=current===undefined?ownLiveRoom(rooms??[],target.user.id):current;
   const joinable=owned?rooms?.find(room=>room.id===owned.id&&room.host.id===target.user.id&&room.status==="LIVE")??null:null;
   const validLanguages=eligibleRoomLanguages(languages);
   const availableInterests=categories.flatMap(category=>category.interests);
   if(owned){setTitle(owned.title);setSelected(validLanguages.find(entry=>entry.englishName===owned.language)?.id??"");setInterests((owned.interestIds??[]).filter(id=>availableInterests.some(item=>item.id===id)));}
   setResult({languages:validLanguages,interests:availableInterests,owned,joinable,error:false});
  }).catch(()=>{if(active)setResult({languages:[],interests:[],owned:null,joinable:null,error:true});});
  return()=>{active=false;};
 },[session.user.id,attempt]);
 const language=result&&!result.error?selectedRoomLanguage(result.languages,selected):null;
 const selectedEntry=result?.languages.find(entry=>entry.id===selected);
 const choices=result?searchRoomLanguages(result.languages,query):[];
 const working=busy||submitting;
 const editing=result?.owned?.category==="RADIO";
 const canSubmit=Boolean(result&&!result.error&&(!result.owned||editing)&&(!conflict||editing)&&language&&validRadioRoomTitle(title)&&!working);
 async function submit(){
  if(!canSubmit||!language||lock.current)return;
  lock.current=true;setSubmitting(true);
  try{
   if(editing&&result?.owned){
    await updateHostedRoom(owner.current,result.owned.id,{title:title.trim(),language,interestIds:interests});if(mounted.current)onSaved();
   }else if(await onCreate(title.trim(),language,interests)==="conflict"){setConflict(true);setAttempt(value=>value+1);}
  }catch{setEndError("Could not save room details. Check connection and retry.");}finally{lock.current=false;setSubmitting(false);}
 }
 function confirmEnd(){
  const room=result?.owned;
  if(!room||working||lock.current)return;
  Alert.alert("End active room?","Everyone will leave this room.",[{text:"Cancel",style:"cancel"},{text:"End room",style:"destructive",onPress:()=>{
   if(lock.current||!mounted.current)return;
   lock.current=true;setSubmitting(true);setEndError("");
   void endLiveRoom(owner.current,room.id).then(()=>{if(mounted.current)onSaved();}).catch(()=>setEndError("Could not end room. Please retry.")).finally(()=>{lock.current=false;setSubmitting(false);});
  }}]);
 }
 return <View style={styles.form}>
  <Text style={styles.note}>Only an approved live host can start an RJ audio room.</Text>
  {result?.owned?<View style={styles.notice}><Text style={styles.label}>You already have an active room.</Text><Text numberOfLines={2} style={styles.note}>{result.owned.title}</Text>{result.joinable?<Pressable testID="radio-reopen-active" accessibilityRole="button" disabled={working} onPress={()=>onReopen(result.joinable!)} style={styles.primary}><Text style={styles.primaryText}>Open active room</Text></Pressable>:<Text style={styles.note}>This room is not available to reopen. End it before creating another.</Text>}{endError?<Text accessibilityRole="alert" style={styles.error}>{endError}</Text>:null}<Pressable testID="radio-end-existing" accessibilityRole="button" disabled={working} onPress={confirmEnd} style={styles.retry}><Text style={styles.error}>End active room</Text></Pressable></View>:null}{!result?.owned||editing?<>
   <View style={styles.labelRow}><Text style={styles.label}>Room title</Text><Text style={roomTitleLength(title)>60?styles.error:styles.note}>{roomTitleLength(title)}/60</Text></View>
   <TextInput testID="radio-room-title" accessibilityLabel="Room title" placeholder="What would you like to talk about?" placeholderTextColor={colors.textMuted} value={title} onChangeText={setTitle} autoCapitalize="sentences" editable={!working} style={styles.field}/>
   <Text style={styles.label}>Language</Text>
   {!result?<View style={styles.status}><ActivityIndicator color={colors.primaryButton}/><Text style={styles.note}>Loading languages and room availability…</Text></View>:result.error?<View style={styles.notice}><Text style={styles.error}>Could not load languages or room availability.</Text><Pressable accessibilityRole="button" onPress={()=>setAttempt(value=>value+1)} style={styles.retry}><Text style={styles.link}>Retry</Text></Pressable></View>:!result.languages.length?<View style={styles.notice}><Text style={styles.note}>No languages are currently available.</Text><Pressable accessibilityRole="button" onPress={()=>setAttempt(value=>value+1)} style={styles.retry}><Text style={styles.link}>Retry</Text></Pressable></View>:<>
    <Pressable testID="radio-language-picker" accessibilityRole="button" accessibilityLabel={language?"Language: "+language:"Choose language"} accessibilityState={{expanded,disabled:working}} disabled={working} onPress={()=>{setExpanded(value=>!value);setQuery("");}} style={[styles.field,styles.dropdown]}>
     <Text style={language?styles.label:styles.note}>{selectedEntry?selectedEntry.englishName:"Choose language"}</Text><Ionicons name={expanded?"chevron-up":"chevron-down"} size={20} color={colors.textSecondary}/>
    </Pressable>
    {expanded?<View style={styles.options}>
      <TextInput testID="radio-language-search" accessibilityLabel="Search languages" placeholder="Search languages" placeholderTextColor={colors.textMuted} autoCorrect={false} value={query} onChangeText={setQuery} style={styles.field}/>
      {choices.slice(0,12).map(item=><Pressable key={item.id} accessibilityRole="radio" accessibilityState={{checked:selected===item.id}} onPress={()=>{setSelected(item.id);setExpanded(false);setQuery("");}} style={styles.option}><View style={styles.optionCopy}><Text style={styles.label}>{item.englishName}</Text>{item.nativeName&&item.nativeName!==item.englishName?<Text style={styles.note}>{item.nativeName}</Text>:null}</View>{item.id===selected?<Ionicons name="checkmark-circle" size={19} color={colors.primaryButton}/>:null}</Pressable>)}
      {!choices.length?<Text style={styles.note}>No matching languages.</Text>:choices.length>12?<Text style={styles.note}>Search to find more languages.</Text>:null}
    </View>:null}
   </>}
   {result&&!result.error?<View style={styles.options}><Text style={styles.label}>Interests · choose up to five</Text><TextInput accessibilityLabel="Search interests" placeholder="Search interests" placeholderTextColor={colors.textMuted} value={interestQuery} onChangeText={setInterestQuery} style={styles.field}/>{result.interests.filter(item=>item.displayName.toLocaleLowerCase().includes(interestQuery.trim().toLocaleLowerCase())||interests.includes(item.id)).slice(0,12).map(item=><Pressable accessibilityRole="checkbox" accessibilityState={{checked:interests.includes(item.id),disabled:working||(!interests.includes(item.id)&&interests.length>=5)}} key={item.id} disabled={working||(!interests.includes(item.id)&&interests.length>=5)} onPress={()=>setInterests(current=>current.includes(item.id)?current.filter(id=>id!==item.id):[...current,item.id])} style={styles.option}><Text style={styles.label}>{item.displayName}</Text><Ionicons name={interests.includes(item.id)?"checkbox":"square-outline"} size={19} color={colors.primaryButton}/></Pressable>)}</View>:null}
   {endError?<Text accessibilityRole="alert" style={styles.error}>{endError}</Text>:null}
   {conflict&&!editing?<Text style={styles.error}>You already have an active room. End it before creating another.</Text>:null}
   {error?<Text accessibilityRole="alert" style={styles.error}>{error}</Text>:null}
   <Pressable testID="radio-submit-create" accessibilityRole="button" accessibilityState={{disabled:!canSubmit,busy:working}} disabled={!canSubmit} onPress={()=>void submit()} style={[styles.primary,!canSubmit&&styles.disabled]}>{working?<ActivityIndicator color={colors.white}/>:<Ionicons name="add-circle-outline" color={colors.white} size={19}/>}<Text style={styles.primaryText}>{editing?"Save changes":"Create room"}</Text></Pressable>
  </>:null}
 </View>;
}
const styles=StyleSheet.create({
 form:{gap:9},labelRow:{flexDirection:"row",justifyContent:"space-between",alignItems:"center"},label:{color:colors.textPrimary,fontWeight:"700",fontSize:14},note:{color:colors.textSecondary,fontSize:12},error:{color:colors.error,fontSize:12},field:{minHeight:sizes.touchTarget,borderWidth:1,borderColor:colors.inputBorder,borderRadius:12,paddingHorizontal:12,paddingVertical:10,color:colors.textPrimary,backgroundColor:colors.surface,fontSize:14},dropdown:{flexDirection:"row",alignItems:"center",justifyContent:"space-between"},status:{flexDirection:"row",alignItems:"center",gap:8,paddingVertical:8},notice:{gap:8,padding:12,borderRadius:12,backgroundColor:colors.pinkSurface},retry:{minHeight:sizes.touchTarget,justifyContent:"center"},link:{color:colors.primaryButton,fontWeight:"700"},options:{gap:3,padding:8,borderWidth:1,borderColor:colors.inputBorder,borderRadius:12,backgroundColor:colors.surface},option:{minHeight:sizes.touchTarget,flexDirection:"row",alignItems:"center",justifyContent:"space-between",paddingHorizontal:8,paddingVertical:6,borderBottomWidth:StyleSheet.hairlineWidth,borderBottomColor:colors.inputBorder},optionCopy:{flex:1},primary:{minHeight:sizes.touchTarget,backgroundColor:colors.primaryButton,borderRadius:13,flexDirection:"row",alignItems:"center",justifyContent:"center",gap:7},primaryText:{fontWeight:"800",color:colors.white},disabled:{opacity:0.5}
});
