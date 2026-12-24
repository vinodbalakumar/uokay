import React,{useEffect,useRef,useState} from "react";
import { ActivityIndicator,Modal,Pressable,StyleSheet,Switch,View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { SafeAreaProvider,SafeAreaView } from "react-native-safe-area-context";
import type { AuthSession,AuthenticatedUserProfile } from "@uokay/contracts";
import { LocalizedText as Text } from "./localization";
import { getV2Profile,updateV2Preferences } from "./services/api";
import { colors,sizes } from "./theme";

type CallChoices={audioCallsEnabled:boolean;videoCallsEnabled:boolean};
const choices=(user:AuthenticatedUserProfile):CallChoices=>({audioCallsEnabled:user.audioCallsEnabled===true,videoCallsEnabled:user.videoCallsEnabled===true});

export function ConnectCallPreferencesSheet({visible,session,onClose,onSaved}:{visible:boolean;session:AuthSession;onClose:()=>void;onSaved:(user:AuthenticatedUserProfile)=>void}) {
  const [draft,setDraft]=useState(()=>choices(session.user));
  const [confirmed,setConfirmed]=useState(()=>choices(session.user));
  const [loading,setLoading]=useState(false);
  const [saving,setSaving]=useState(false);
  const [loadFailed,setLoadFailed]=useState(false);
  const [error,setError]=useState("");
  const [retry,setRetry]=useState(0);
  const lock=useRef(false);
  const account=useRef(session.user.id);
  account.current=session.user.id;
  const mounted=useRef(true);
  useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
  useEffect(()=>{
    if(!visible)return;
    let active=true;
    setLoading(true);setLoadFailed(false);setError("");
    setDraft(choices(session.user));setConfirmed(choices(session.user));
    void getV2Profile(session).then(user=>{
      if(active){const next=choices(user);setDraft(next);setConfirmed(next);onSaved(user);}
    }).catch(()=>{if(active){setLoadFailed(true);setError("Could not load your call preferences. Retry.");}})
      .finally(()=>{if(active)setLoading(false);});
    return()=>{active=false;};
  },[visible,session.user.id,retry]);
  const dirty=draft.audioCallsEnabled!==confirmed.audioCallsEnabled || draft.videoCallsEnabled!==confirmed.videoCallsEnabled;
  const close=()=>{if(!lock.current){setDraft(confirmed);onClose();}};
  async function save(){
    if(lock.current||loading||loadFailed||!dirty)return;
    const target=session;
    lock.current=true;setSaving(true);setError("");
    try{
      // Explicit opt-in only. This changes the saved availability; it never
      // starts a match or requests microphone/camera permissions.
      const user=await updateV2Preferences(target,draft);
      if(mounted.current&&account.current===target.user.id){const next=choices(user);setConfirmed(next);setDraft(next);onSaved(user);onClose();}
    }catch{
      if(mounted.current&&account.current===target.user.id){
        setDraft(confirmed);
        setError("Could not confirm your changes. Checking saved preferences.");
        try{
          const user=await getV2Profile(target);
          if(mounted.current&&account.current===target.user.id){const next=choices(user);setConfirmed(next);setDraft(next);onSaved(user);setError("Saved preferences are shown. Try again if needed.");}
        }catch{
          if(mounted.current&&account.current===target.user.id){setLoadFailed(true);setError("Could not confirm saved preferences. Retry before changing them.");}
        }
      }
    }finally{lock.current=false;if(mounted.current&&account.current===target.user.id)setSaving(false);}
  }
  return <Modal visible={visible} transparent animationType="slide" onRequestClose={close}>
    <SafeAreaProvider style={styles.overlay}><SafeAreaView edges={["top","right","bottom","left"]} style={styles.safe}>
      <View testID="connect-call-preferences-sheet" accessibilityViewIsModal style={styles.sheet}>
        <View style={styles.heading}><Text accessibilityRole="header" style={styles.title}>Join Calls</Text><Pressable testID="connect-call-preferences-close" accessibilityRole="button" accessibilityLabel="Close call preferences" disabled={saving} onPress={close} style={styles.close}><Ionicons name="close" size={24} color={colors.textPrimary}/></Pressable></View>
        <Text style={styles.description}>Choose which call types you are willing to join. Calls still require your acceptance and permissions.</Text>
        {(["AUDIO","VIDEO"] as const).map(mode=>{
          const field=mode==="AUDIO"?"audioCallsEnabled":"videoCallsEnabled";
          const label=mode==="AUDIO"?"Join Audio Calls":"Join Video Calls";
          return <View key={mode} style={styles.row}><Ionicons name={mode==="AUDIO"?"call-outline":"videocam-outline"} color={mode==="AUDIO"?colors.primaryButton:colors.secondary} size={24}/><Text style={styles.label}>{label}</Text><Switch testID={`connect-join-${mode.toLowerCase()}-switch`} accessibilityLabel={label} accessibilityRole="switch" accessibilityState={{checked:draft[field],disabled:loading||saving||loadFailed}} disabled={loading||saving||loadFailed} value={draft[field]} onValueChange={value=>setDraft(current=>({...current,[field]:value}))} trackColor={{false:colors.border,true:mode==="AUDIO"?colors.primaryButton:colors.secondary}} /></View>;
        })}
        {error?<Text accessibilityRole="alert" style={styles.error}>{error}</Text>:null}
        {loading||saving?<ActivityIndicator color={colors.primaryButton}/>:null}
        <Pressable testID="connect-call-preferences-save" accessibilityRole="button" disabled={loading||saving||(!dirty&&!loadFailed)} accessibilityState={{disabled:loading||saving||(!dirty&&!loadFailed)}} onPress={loadFailed?()=>setRetry(v=>v+1):()=>void save()} style={[styles.save,(loading||saving||(!dirty&&!loadFailed))&&styles.disabled]}><Text style={styles.saveText}>{loadFailed?"Retry":"Save preferences"}</Text></Pressable>
      </View>
    </SafeAreaView></SafeAreaProvider>
  </Modal>;
}
const styles=StyleSheet.create({
  overlay:{flex:1,backgroundColor:colors.scrim},safe:{flex:1,justifyContent:"flex-end"},
  sheet:{width:"100%",maxWidth:560,alignSelf:"center",padding:20,borderTopLeftRadius:24,borderTopRightRadius:24,backgroundColor:colors.white,gap:12},
  heading:{flexDirection:"row",alignItems:"center",justifyContent:"space-between"},title:{color:colors.textPrimary,fontSize:22,fontWeight:"900"},
  close:{width:sizes.touchTarget,height:sizes.touchTarget,alignItems:"center",justifyContent:"center"},
  description:{color:colors.textSecondary,fontSize:13,lineHeight:19},
  row:{minHeight:60,flexDirection:"row",alignItems:"center",gap:10,padding:10,borderRadius:15,borderWidth:1,borderColor:colors.border},
  label:{flex:1,color:colors.textPrimary,fontSize:15,fontWeight:"800"},
  error:{color:colors.error,fontSize:12,lineHeight:18},
  save:{minHeight:sizes.touchTarget,borderRadius:15,alignItems:"center",justifyContent:"center",backgroundColor:colors.primaryButton},
  saveText:{color:colors.white,fontSize:14,fontWeight:"800"},disabled:{opacity:0.45},
});
