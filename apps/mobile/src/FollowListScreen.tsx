import React,{useEffect,useRef,useState} from "react";
import {ActivityIndicator,StyleSheet,View} from "react-native";
import {Ionicons} from "@expo/vector-icons";
import type {AuthSession,FollowDirection,UserProfile} from "@uokay/contracts";
import {LocalizedPressable as Pressable,LocalizedText as Text} from "./localization";
import {ProfileAvatar} from "./ProfileAvatar";
import {getFollowList} from "./services/api";
import {colors,sizes} from "./theme";
import {formatFollowCount} from "./localization-catalog";
export function FollowListScreen({session,direction,onBack,onOpen}:{session:AuthSession;direction:FollowDirection;onBack:()=>void;onOpen:(profile:UserProfile)=>void}){
 const [rows,setRows]=useState<UserProfile[]>([]);
 const [page,setPage]=useState(0),[total,setTotal]=useState<number|null>(null),[pageSize,setPageSize]=useState(25);
 const [busy,setBusy]=useState(true),[error,setError]=useState(false),[attempt,setAttempt]=useState(0);
 const lock=useRef(false),mounted=useRef(true),owner=useRef(session);owner.current=session;
 const title=direction==="following"?"Following":"Followers";
 function checkResult(result:Awaited<ReturnType<typeof getFollowList>>){
  if(!result||!Array.isArray(result.items)||!Number.isSafeInteger(result.total)||result.total<0||!Number.isSafeInteger(result.page)||result.page<1||!Number.isSafeInteger(result.pageSize)||result.pageSize<1||result.pageSize>50)throw new Error("Invalid follow list");
  return result;
 }

 useEffect(()=>{
  let active=true;mounted.current=true;lock.current=true;setBusy(true);setError(false);setRows([]);setTotal(null);setPage(0);
  void getFollowList(owner.current,direction).then(checkResult).then(result=>{if(active){setRows(result.items);setPage(result.page);setPageSize(result.pageSize);setTotal(result.total);}}).catch(()=>{if(active)setError(true);}).finally(()=>{if(active){setBusy(false);lock.current=false;}});
  return()=>{active=false;mounted.current=false;};
 },[session.user.id,direction,attempt]);
 async function more(){
  if(lock.current||total===null||page*pageSize>=total)return;
  lock.current=true;setBusy(true);setError(false);
  try{const result=checkResult(await getFollowList(owner.current,direction,page+1));if(mounted.current){setRows(old=>[...new Map([...old,...result.items].map(row=>[row.id,row])).values()]);setPage(result.page);setPageSize(result.pageSize);setTotal(result.total);}}
  catch{if(mounted.current)setError(true);}
  finally{if(mounted.current){lock.current=false;setBusy(false);}}
 }
 return <View style={styles.page} testID={`profile-${direction}-list`}>
  <View style={styles.heading}><Pressable testID="follow-list-back" accessibilityRole="button" accessibilityLabel="Back to Profile" onPress={onBack} style={styles.back}><Ionicons name="chevron-back" color={colors.primaryButton} size={24}/></Pressable><View style={styles.headingCopy}><Text accessibilityRole="header" style={styles.title}>{title}</Text>{total!==null?<Text style={styles.note}>{formatFollowCount(total)}</Text>:null}</View><View style={styles.back}/></View>
  {busy&&page===0?<ActivityIndicator color={colors.primaryButton}/>:null}
  {error?<View style={styles.state}><Text accessibilityRole="alert" style={styles.note}>Could not load this list.</Text><Pressable accessibilityRole="button" style={styles.action} onPress={()=>setAttempt(value=>value+1)}><Text style={styles.actionText}>Retry</Text></Pressable></View>:null}
  {!busy&&!error&&total===0?<View style={styles.state}><Text style={styles.note}>{direction==="following"?"You haven't followed anyone yet.":"No followers yet."}</Text></View>:null}
  {rows.map(profile=><Pressable key={profile.id} accessibilityRole="button" accessibilityLabel={`Open ${profile.nickname}'s profile`} onPress={()=>onOpen(profile)} style={styles.row}><ProfileAvatar imageUri={profile.avatarUrl} fallbackImageUri={profile.defaultAvatar?.assetKey} displayName={profile.nickname} gender={profile.gender} size={48}/><Text translateContent={false} numberOfLines={2} style={styles.name}>{profile.nickname}</Text><Ionicons name="chevron-forward" color={colors.textMuted} size={18}/></Pressable>)}
  {total!==null&&page*pageSize<total&&!error?<Pressable accessibilityRole="button" disabled={busy} style={styles.action} onPress={()=>void more()}>{busy?<ActivityIndicator color={colors.primaryButton}/>:<Text style={styles.actionText}>Load more</Text>}</Pressable>:null}
 </View>;
}
const styles=StyleSheet.create({page:{gap:8},heading:{flexDirection:"row",alignItems:"center",gap:8},headingCopy:{flex:1,alignItems:"center"},title:{fontSize:22,fontWeight:"800",color:colors.textPrimary},note:{fontSize:13,color:colors.textMuted},back:{width:sizes.touchTarget,height:sizes.touchTarget,justifyContent:"center",alignItems:"center"},state:{padding:18,backgroundColor:colors.surface,borderRadius:14,alignItems:"center",gap:8},row:{minHeight:64,flexDirection:"row",alignItems:"center",gap:12,paddingHorizontal:12,paddingVertical:7,borderRadius:14,borderWidth:1,borderColor:colors.border,backgroundColor:colors.surface},name:{flex:1,minWidth:0,fontSize:16,fontWeight:"700",color:colors.textPrimary},action:{minHeight:sizes.touchTarget,alignItems:"center",justifyContent:"center",borderRadius:12,backgroundColor:colors.pinkSurface},actionText:{fontWeight:"700",color:colors.primaryButton}});
