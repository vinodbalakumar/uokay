import { Ionicons } from '@expo/vector-icons';
import type { AuthSession, LiveRoomSummary } from '@uokay/contracts';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, AppState, RefreshControl, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { getLiveRooms } from './services/api';
import { ProfileAvatar } from './ProfileAvatar';
import { LocalizedPressable as Pressable, LocalizedText as Text } from './localization';
import { UOkayLogo } from './UOkayLogo';
import { connectRoomRows, directoryResponseCurrent, connectRoomColumns, connectRoomGuests } from "./creator-discovery-view";
import { colors, sizes } from './theme';

type Props={session:AuthSession; language:string; onLanguage:(v:string)=>void; onBack:()=>void; onOpen:(room:LiveRoomSummary)=>void};
export function ConnectRoomDirectory({session,language,onLanguage,onBack,onOpen}:Props){
  const {fontScale}=useWindowDimensions();const [measured,setMeasured]=useState(0);
  const columns=connectRoomColumns(measured,fontScale);const cardWidth=columns===2?(measured-10)/2:measured;
  const [rooms,setRooms]=useState<LiveRoomSummary[]>([]),[loading,setLoading]=useState(true),[error,setError]=useState(false),[foreground,setForeground]=useState(AppState.currentState==='active');
  const generation=useRef(0), inflight=useRef(false), user=useRef(session), refreshRef=useRef<()=>void>(()=>{});user.current=session;
  useEffect(()=>{const sub=AppState.addEventListener('change',state=>setForeground(state==='active'));return()=>sub.remove()},[]);
  useEffect(()=>{
    let alive=true;let controller:AbortController|null=null;const scope=++generation.current;inflight.current=false;
    setRooms([]);setLoading(true);setError(false);
    const refresh=async()=>{if(!alive||inflight.current||!foreground)return;inflight.current=true;setLoading(true);const target=user.current;controller=new AbortController();const activeController=controller;const timeout=setTimeout(()=>activeController.abort(),8000);
      try{const data=await getLiveRooms(target,undefined,'CONNECT_ROOMS',activeController.signal);if(alive&&directoryResponseCurrent({scope,sequence:scope,token:target.accessToken},{scope:generation.current,sequence:generation.current,token:user.current.accessToken})){setRooms(connectRoomRows(data));setError(false);}}
      catch{if(alive&&scope===generation.current)setError(true)}finally{clearTimeout(timeout);if(alive&&scope===generation.current){inflight.current=false;setLoading(false)}}};
    refreshRef.current=()=>void refresh();void refresh();const timer=setInterval(()=>void refresh(),15000);
    return()=>{alive=false;controller?.abort();generation.current++;clearInterval(timer);refreshRef.current=()=>{};};
  },[session.user.id,session.accessToken,foreground]);
  const languages=useMemo(()=>Array.from(new Set(rooms.map(room=>room.language).filter(Boolean))).sort((a,b)=>a.localeCompare(b)),[rooms]);
  const visible=connectRoomRows(rooms,language);
  const actionable=foreground&&!error;
  return <ScrollView testID="connect-room-directory" contentContainerStyle={styles.page} refreshControl={<RefreshControl refreshing={loading&&rooms.length>0} onRefresh={()=>refreshRef.current()}/>} showsVerticalScrollIndicator={false}>
    <View style={styles.header}><Pressable accessibilityRole="button" accessibilityLabel="Back to Home" onPress={onBack} style={styles.icon}><Ionicons name="chevron-back" size={24} color={colors.primaryButton}/></Pressable><UOkayLogo width={94} height={42}/><Pressable accessibilityRole="button" accessibilityLabel="Refresh Connect Rooms" onPress={()=>refreshRef.current()} style={styles.icon}><Ionicons name="refresh-outline" size={22} color={colors.primaryButton}/></Pressable></View>
    <View style={styles.hero}><View style={{flex:1,gap:5}}><Text style={styles.kicker}>EXPLORE ROOMS</Text><Text style={styles.title}>Connect Rooms</Text><Text style={styles.copy}>Find a conversation and meet new people.</Text></View><View style={styles.heroIcon}><Ionicons name="chatbubbles" size={36} color={colors.secondaryPressed}/></View></View>
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filters}>{['all',...(language!=='all'&&!languages.includes(language)?[language]:[]),...languages].map(value=><Pressable key={value} accessibilityRole="radio" accessibilityState={{checked:language===value}} onPress={()=>onLanguage(value)} style={[styles.filter,language===value&&styles.activeFilter]}><Text translateContent={value==='all'} style={[styles.filterText,language===value&&{color:colors.white}]}>{value==='all'?'All languages':value}</Text></Pressable>)}</ScrollView>
    <View style={styles.heading}><Text style={styles.sectionTitle}>Open rooms</Text>{!error&&!loading?<Text style={styles.copy}>{visible.length} rooms</Text>:null}</View>
    {loading&&!rooms.length?<ActivityIndicator color={colors.primaryButton}/>:null}
    {error?<View style={styles.panel}><Text style={styles.sectionTitle}>Room availability unavailable</Text><Text style={styles.copy}>Refresh to check current rooms.</Text><Pressable accessibilityRole="button" onPress={()=>refreshRef.current()} style={styles.action}><Text style={styles.actionText}>Retry</Text></Pressable></View>:null}
    {!loading&&!error&&!visible.length?<View style={styles.panel}><Ionicons name="chatbubbles-outline" size={28} color={colors.primaryButton}/><Text style={styles.sectionTitle}>No open rooms right now</Text><Text style={styles.copy}>Try all languages or refresh later.</Text></View>:null}
    <View onLayout={event=>setMeasured(event.nativeEvent.layout.width)} style={styles.grid}>
      {visible.map(room=>{const guests=connectRoomGuests(room.speakers,room.host.id).slice(0,2);return <View key={room.id} style={[styles.card,{width:cardWidth||"100%"}]}>
        <View style={styles.portrait}>
          {cardWidth>0?<ProfileAvatar imageUri={room.host.avatarUrl} fallbackImageUri={room.host.defaultAvatar?.assetKey} displayName={room.host.nickname} gender={room.host.gender} variant="portrait" width={Math.max(80,cardWidth-2)} height={columns===2?116:148} borderRadius={14} online={false}/>:null}
          <View style={styles.badge}><Text style={styles.badgeText}>{actionable?"Open":"Unavailable"}</Text></View>
        </View>
        <View style={styles.cardContent}>
          <Text translateContent={false} numberOfLines={2} style={styles.sectionTitle}>{room.title}</Text>
          <Text translateContent={false} numberOfLines={1} style={styles.hostName}>{room.host.nickname}</Text>
          <View style={styles.row}><Ionicons name="globe-outline" size={14} color={colors.secondaryPressed}/><Text translateContent={false} numberOfLines={1} style={styles.copy}>{room.language}</Text></View>
          <View style={styles.guests}>{guests.map(guest=><View key={guest.user.id} style={styles.guest}><ProfileAvatar imageUri={guest.user.avatarUrl} fallbackImageUri={guest.user.defaultAvatar?.assetKey} displayName={guest.user.nickname} gender={guest.user.gender} size={28} online={false}/></View>)}{guests.length>0?<Text style={styles.guestLabel}>{guests.length} guest{guests.length===1?"":"s"}</Text>:null}</View>
          <View style={styles.row}><Ionicons name="people-outline" size={17} color={colors.secondaryPressed}/><Text style={styles.copy}>{room.listenerCount} listeners</Text></View>
          <Pressable accessibilityRole="button" accessibilityLabel={`Join room ${room.title}`} accessibilityState={{disabled:!actionable}} disabled={!actionable} onPress={()=>onOpen(room)} style={[styles.action,styles.joinAction,!actionable&&{opacity:.45}]}><Text style={styles.actionText}>Join Room</Text><Ionicons name="chevron-forward" size={16} color={colors.white}/></Pressable>
        </View>
      </View>})}
    </View>
  </ScrollView>;
}
const styles=StyleSheet.create({page:{width:'100%',maxWidth:680,alignSelf:'center',padding:16,gap:12},header:{flexDirection:'row',justifyContent:'space-between',alignItems:'center'},icon:{width:sizes.touchTarget,height:sizes.touchTarget,alignItems:'center',justifyContent:'center',borderRadius:14,backgroundColor:colors.white,borderWidth:1,borderColor:colors.border},hero:{backgroundColor:colors.blueSurface,borderRadius:20,padding:18,flexDirection:'row',alignItems:'center',gap:12},heroIcon:{width:64,height:64,backgroundColor:colors.white,borderRadius:20,alignItems:'center',justifyContent:'center'},kicker:{fontSize:11,fontWeight:'700',color:colors.secondaryPressed,letterSpacing:1},title:{fontSize:24,fontWeight:'800',color:colors.textPrimary},copy:{fontSize:13,color:colors.textSecondary},filters:{gap:8},filter:{paddingHorizontal:14,minHeight:sizes.touchTarget,borderRadius:24,borderWidth:1,borderColor:colors.border,backgroundColor:colors.white,justifyContent:'center'},activeFilter:{backgroundColor:colors.primaryButton,borderColor:colors.primaryButton},filterText:{fontSize:13,fontWeight:'700',color:colors.textPrimary},heading:{flexDirection:'row',alignItems:'center',justifyContent:'space-between'},sectionTitle:{fontSize:17,fontWeight:'700',color:colors.textPrimary},panel:{alignItems:'center',gap:8,padding:18,borderRadius:16,backgroundColor:colors.white,borderWidth:1,borderColor:colors.border},grid:{flexDirection:'row',flexWrap:'wrap',gap:10,alignItems:'stretch'},card:{borderRadius:16,overflow:'hidden',backgroundColor:colors.white,borderWidth:1,borderColor:colors.blueBorder},portrait:{position:'relative',overflow:'hidden',backgroundColor:colors.blueSurface},cardContent:{flexGrow:1,padding:10,gap:6},hostName:{fontWeight:'800',fontSize:13,color:colors.textPrimary},guests:{minHeight:30,flexDirection:'row',alignItems:'center',gap:3,flexWrap:'wrap'},guest:{borderWidth:1,borderColor:colors.blueBorder,borderRadius:20},guestLabel:{fontSize:10,color:colors.textSecondary,flexShrink:1},joinAction:{marginTop:'auto',paddingHorizontal:8},row:{flexDirection:'row',alignItems:'center',gap:6},badge:{position:"absolute",left:8,top:8,paddingHorizontal:8,paddingVertical:6,borderRadius:10,backgroundColor:colors.blueSurface,maxWidth:96},badgeText:{fontSize:11,fontWeight:'700',color:colors.secondaryPressed,textAlign:'center'},footer:{flexDirection:'row',justifyContent:'space-between',alignItems:'center',gap:8,borderTopWidth:1,borderTopColor:colors.border,paddingTop:10},action:{paddingHorizontal:14,minHeight:sizes.touchTarget,flexDirection:'row',alignItems:'center',justifyContent:'center',gap:5,borderRadius:12,backgroundColor:colors.primaryButton},actionText:{fontSize:14,fontWeight:'700',color:colors.white}});
