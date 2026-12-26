import React,{useEffect,useRef,useState} from "react";
import { ActivityIndicator,Alert,AppState,Modal,Pressable,ScrollView,StyleSheet,View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { SafeAreaProvider,SafeAreaView } from "react-native-safe-area-context";
import type { AuthSession,CallMode,CallWaitingLease } from "@uokay/contracts";
import { LocalizedText as Text } from "./localization";
import { getDirectAudioWaitingCapability,joinCallWaitingRoom,renewCallWaitingRoom,leaveCallWaitingRoom } from "./services/api";
import { readDirectAudioWaitingReadiness } from "./direct-audio-waiting-protocol";
import { colors,sizes } from "./theme";
import { WaitingRoomBubble } from "./WaitingRoomBubble";

export function ConnectCallPreferencesSheet({visible,session,engaged,onOpen,onClose,onEnded,onLeaseConfirmed,onLeaseCleared}:{visible:boolean;session:AuthSession;engaged:boolean;onOpen:()=>void;onClose:()=>void;onEnded:(text:string)=>void;onLeaseConfirmed:(lease:CallWaitingLease)=>void;onLeaseCleared:()=>void}) {
  const [lease,setLease]=useState<CallWaitingLease|null>(null);
  const [working,setWorking]=useState(false);
  const [error,setError]=useState("");
  const active=useRef<{session:AuthSession;lease:CallWaitingLease}|null>(null);
  const sessionRef=useRef(session);sessionRef.current=session;
  const generation=useRef(0);
  const lock=useRef(false);
  const visibleRef=useRef(visible);visibleRef.current=visible;
  const foreground=useRef(AppState.currentState==="active");
  const engagedRef=useRef(engaged);engagedRef.current=engaged;
  const endedRef=useRef(onEnded);endedRef.current=onEnded;
  const confirmRef=useRef(onLeaseConfirmed);confirmRef.current=onLeaseConfirmed;
  const clearRef=useRef(onLeaseCleared);clearRef.current=onLeaseCleared;
  const closeRef=useRef(onClose);closeRef.current=onClose;

  const clearLocal=()=>{
    generation.current++;
    const previous=active.current;active.current=null;
    return previous;
  };
  useEffect(()=>{
    setLease(null);setError("");setWorking(false);
    const subscription=AppState.addEventListener("change",state=>{
      foreground.current=state==="active";
      if(state==="background"){
        clearRef.current();
        const previous=clearLocal();
        if(previous)void leaveCallWaitingRoom(previous.session,previous.lease.id).catch(()=>undefined);
        setLease(null);setWorking(false);setError("");closeRef.current();
      }
    });
    return()=>{
      subscription.remove();
      const previous=clearLocal();
      if(previous)void leaveCallWaitingRoom(previous.session,previous.lease.id).catch(()=>undefined);
    };
  },[session.user.id]);
  useEffect(()=>{
    if(!engaged)return;
    const previous=clearLocal();
    if(previous)void leaveCallWaitingRoom(previous.session,previous.lease.id).catch(()=>undefined);
    setLease(null);setWorking(false);setError("");closeRef.current();
  },[engaged]);
  useEffect(()=>{
    if(!lease)return;
    let renewing=false;
    const timer=setInterval(()=>{
      const current=active.current;
      if(!current||renewing||!foreground.current||engagedRef.current)return;
      const token=generation.current;
      renewing=true;
      void renewCallWaitingRoom(current.session,current.lease.id).then(updated=>{
        if(generation.current!==token||active.current?.lease.id!==updated.id)return;
        active.current={session:current.session,lease:updated};confirmRef.current(updated);setLease(updated);
      }).catch(()=>{
        if(generation.current!==token)return;
        const previous=clearLocal();
        if(previous)void leaveCallWaitingRoom(previous.session,previous.lease.id).catch(()=>undefined);
        setLease(null);const text="Waiting ended or could not be confirmed. Any remaining availability expires automatically. Join again.";setError(text);if(!visibleRef.current)endedRef.current(text);
      }).finally(()=>{renewing=false;});
    },15000);
    // A short conservative local refresh deadline does not depend on phone clock skew.
    const expiry=setTimeout(()=>{
      const current=active.current;
      if(current?.lease.id===lease.id&&current.lease.expiresAt===lease.expiresAt){
        const previous=clearLocal();
        if(previous)void leaveCallWaitingRoom(previous.session,previous.lease.id).catch(()=>undefined);
        setLease(null);const text="Waiting expired. Join again.";setError(text);if(!visibleRef.current)endedRef.current(text);
      }
    },40000);
    return()=>{clearInterval(timer);clearTimeout(expiry);};
  },[lease?.id,lease?.expiresAt]);
  async function createLease(mode:CallMode,directAudioJoin=false){
    if(lock.current||active.current||!foreground.current||engagedRef.current||!visibleRef.current)return;
    const target=sessionRef.current;
    const token=++generation.current;
    lock.current=true;setWorking(true);setError("");
    try{
      if(directAudioJoin&&!await readDirectAudioWaitingReadiness(()=>getDirectAudioWaitingCapability(target)))throw new Error("Secure direct audio is no longer available. Join the regular Waiting Room instead.");
      const joined=await joinCallWaitingRoom(target,mode,directAudioJoin);
      if(generation.current!==token||!visibleRef.current||!foreground.current||engagedRef.current||sessionRef.current.user.id!==target.user.id){
        await leaveCallWaitingRoom(target,joined.id).catch(()=>undefined);return;
      }
      active.current={session:target,lease:joined};confirmRef.current(joined);setLease(joined);onClose();
    }catch(cause){
      if(generation.current===token)setError((cause instanceof Error?cause.message:"Could not join. Please retry.")+" If the connection was interrupted, any unconfirmed availability expires automatically.");
    }finally{
      lock.current=false;if(generation.current===token)setWorking(false);
    }
  }
  async function join(mode:CallMode){
    if(mode!=="AUDIO"){void createLease(mode,false);return;}
    if(lock.current||active.current||!foreground.current||engagedRef.current||!visibleRef.current)return;
    const target=sessionRef.current;
    const generationAtRequest=generation.current;
    lock.current=true;setWorking(true);setError("");
    const directReady=await readDirectAudioWaitingReadiness(()=>getDirectAudioWaitingCapability(target));
    lock.current=false;setWorking(false);
    if(generation.current!==generationAtRequest||!visibleRef.current||!foreground.current||engagedRef.current||sessionRef.current.user.id!==target.user.id)return;
    if(!directReady){void createLease(mode,false);return;}
    Alert.alert("Audio Waiting Room", "Your microphone stays off while you wait. Choose whether eligible callers may connect directly without another accept prompt.", [
      {text:"Keep incoming-call acceptance",style:"cancel",onPress:()=>void createLease(mode,false)},
      {text:"Allow direct audio joins",onPress:()=>void createLease(mode,true)},
    ]);
  }
  async function leave(){
    clearRef.current();
    // X must still be safe if the network is hung during Join or Leave.
    if(lock.current){const previous=clearLocal();if(previous)void leaveCallWaitingRoom(previous.session,previous.lease.id).catch(()=>undefined);setLease(null);setWorking(false);onClose();return;}
    const current=clearLocal();
    if(!current){onClose();return;}
    const token=generation.current;
    lock.current=true;setLease(null);setWorking(true);setError("");
    try{
      await leaveCallWaitingRoom(current.session,current.lease.id);
      if(generation.current===token){setLease(null);onClose();}
    }catch{
      if(generation.current===token){
        setLease(null);setError("Could not confirm leaving. Renewal stopped; the remaining availability expires automatically. You can close this page.");
      }
    }finally{lock.current=false;if(generation.current===token)setWorking(false);}
  }
  function collapseOrClose(){
    if(active.current){onClose();return;}
    void leave();
  }
  // The persistent controller owns state/effects, not an invisible native modal.
  // When idle it must introduce no additional hit-testable native node.
  if(engaged||(!visible&&!lease))return null;
  return <>{lease&&!engaged?<WaitingRoomBubble mode={lease.mode} onOpen={onOpen} hidden={visible}/>:null}{visible&&!engaged?<Modal visible transparent animationType="slide" onRequestClose={collapseOrClose}>
    <SafeAreaProvider style={lease?styles.fullOverlay:styles.overlay}><SafeAreaView edges={["top","right","bottom","left"]} style={[styles.safe,lease&&styles.fullSafe]}>
      <View testID="connect-call-preferences-sheet" accessibilityViewIsModal style={[styles.sheet,lease&&styles.fullSheet]}>
        <View style={styles.heading}><Text accessibilityRole="header" style={styles.title}>{lease?lease.mode==="AUDIO"?"Audio Waiting Room":"Video Waiting Room":"Join a Waiting Room"}</Text><Pressable testID="connect-call-preferences-close" accessibilityRole="button" accessibilityLabel={lease?"Collapse waiting room":"Close waiting rooms"} onPress={collapseOrClose} style={styles.close}><Ionicons name={lease?"chevron-down":"close"} size={24} color={colors.textPrimary}/></Pressable></View>
        {lease?<ScrollView testID="connect-waiting-active" style={styles.fullScroll} contentContainerStyle={[styles.waiting,styles.fullWaiting]}>
          <View style={[styles.waitingCircle,lease.mode==="VIDEO"&&styles.videoCircle]}><Ionicons name={lease.mode==="AUDIO"?"call-outline":"videocam-outline"} color={lease.mode==="AUDIO"?colors.primaryButton:colors.secondary} size={38}/></View>
          <Text accessibilityLiveRegion="polite" style={styles.waitingTitle}>Waiting for an incoming {lease.mode.toLowerCase()} call</Text>
          <Text style={styles.description}>{lease.directAudioJoin?"Keep using UOkay while you wait. An eligible caller can connect directly; your microphone stays off until the call is active.":"Keep using UOkay while you wait. Incoming calls still need your acceptance."}</Text>
          <View style={styles.mutedBadge}><Ionicons name="mic-off-outline" size={20} color={colors.primaryButton}/><Text style={styles.mutedLabel}>Mic muted · unmute after the call connects</Text></View>
          <Pressable testID="connect-wait-leave" accessibilityRole="button" disabled={working} accessibilityState={{disabled:working}} onPress={()=>void leave()} style={[styles.action,styles.leaveAction,working&&styles.disabled]}><Text style={styles.actionText}>Leave Waiting Room</Text></Pressable>
        </ScrollView>:<>
          <Text style={styles.description}>Choose a temporary incoming random-call mode. Your saved settings are unchanged. Online presence is required.</Text>
          {(["AUDIO","VIDEO"] as const).map(mode=><Pressable key={mode} testID={`connect-wait-${mode.toLowerCase()}`} accessibilityRole="button" accessibilityState={{disabled:working}} disabled={working} onPress={()=>void join(mode)} style={[styles.row,mode==="AUDIO"?styles.audioRow:styles.videoRow,working&&styles.disabled]}><Ionicons name={mode==="AUDIO"?"call-outline":"videocam-outline"} color={mode==="AUDIO"?colors.primaryButton:colors.secondary} size={23}/><Text style={styles.label}>{mode==="AUDIO"?"Join Audio Waiting Room":"Join Video Waiting Room"}</Text><Ionicons name="chevron-forward" color={colors.textSecondary} size={18}/></Pressable>)}
        </>}
        {error?<Text accessibilityRole="alert" style={styles.error}>{error}</Text>:null}
        {working?<ActivityIndicator color={colors.primaryButton}/>:null}
      </View>
    </SafeAreaView></SafeAreaProvider>
  </Modal>:null}</>;
}
const styles=StyleSheet.create({
  overlay:{flex:1,backgroundColor:colors.scrim},safe:{flex:1,justifyContent:"flex-end"},
  fullOverlay:{flex:1,backgroundColor:colors.background},fullSafe:{justifyContent:"flex-start"},
  fullSheet:{flex:1,maxWidth:680,borderTopLeftRadius:0,borderTopRightRadius:0,backgroundColor:colors.background,paddingTop:12,paddingBottom:20},
  fullScroll:{flex:1},fullWaiting:{flexGrow:1,justifyContent:"center",gap:22},
  mutedBadge:{flexDirection:"row",alignItems:"center",gap:7,borderRadius:14,backgroundColor:colors.pinkSurfaceSoft,padding:12},
  mutedLabel:{color:colors.primaryButton,fontSize:13,fontWeight:"700",flexShrink:1},
  leaveAction:{marginTop:22},
  sheet:{width:"100%",maxWidth:560,alignSelf:"center",padding:20,borderTopLeftRadius:24,borderTopRightRadius:24,backgroundColor:colors.white,gap:12},
  heading:{flexDirection:"row",alignItems:"center",justifyContent:"space-between"},title:{flex:1,color:colors.textPrimary,fontSize:20,fontWeight:"900"},
  close:{width:sizes.touchTarget,height:sizes.touchTarget,alignItems:"center",justifyContent:"center"},
  description:{color:colors.textSecondary,fontSize:13,lineHeight:19},
  row:{minHeight:sizes.touchTarget,flexDirection:"row",alignItems:"center",gap:10,padding:12,borderRadius:20,borderWidth:1},
  audioRow:{backgroundColor:colors.pinkSurface,borderColor:colors.pinkBorder},videoRow:{backgroundColor:colors.blueSurface,borderColor:colors.blueBorder},
  label:{flex:1,color:colors.textPrimary,fontSize:15,fontWeight:"800"},
  waiting:{alignItems:"center",gap:14,paddingBottom:8},
  waitingCircle:{width:86,height:86,borderRadius:43,alignItems:"center",justifyContent:"center",backgroundColor:colors.pinkSurface},
  videoCircle:{backgroundColor:colors.blueSurface},waitingTitle:{color:colors.textPrimary,fontSize:18,fontWeight:"800",textAlign:"center"},
  action:{width:"100%",minHeight:sizes.touchTarget,borderRadius:22,alignItems:"center",justifyContent:"center",backgroundColor:colors.primaryButton},
  actionText:{color:colors.white,fontSize:14,fontWeight:"800"},disabled:{opacity:0.45},error:{color:colors.error,fontSize:12,lineHeight:18},
});
