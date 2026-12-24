import React, { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import * as SecureStore from "expo-secure-store";
import type { AuthSession, QaSpinStatus } from "@uokay/contracts";
import { LocalizedText as Text } from "./localization";
import { SpinRewardWheel } from "./SpinRewardWheel";
import { claimQaTestSpin } from "./services/api";
import { colors } from "./theme";

const segments = ["A","B","C","D"].map((id,sortOrder)=>({id,credits:0,weightBasisPoints:2500,displayName:id,sortOrder}));
function key() { return "qa-test-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2) + "-" + Math.random().toString(36).slice(2); }
const storageKey = (session: AuthSession) => "uokay.qa.spin.claim." + session.user.id;

async function pendingKey(session: AuthSession) {
  const storage = storageKey(session);
  const raw = await SecureStore.getItemAsync(storage);
  const previous = raw ? JSON.parse(raw) as { key?: unknown; detail?: unknown } : null;
  if (previous && (typeof previous.key !== "string" || previous.detail !== "test-animation")) throw new Error("The earlier QA spin could not be recovered. Retry without starting another claim.");
  const requestKey = typeof previous?.key === "string" ? previous.key : key();
  await SecureStore.setItemAsync(storage,JSON.stringify({key:requestKey,detail:"test-animation"}));
  return {requestKey,storage};
}

export function QaSpinExperience({ session, status, onUpdate, onClose }: { session:AuthSession; status:QaSpinStatus; onUpdate:(status:QaSpinStatus)=>void; onClose:()=>void }) {
  const insets=useSafeAreaInsets();
  const [busy,setBusy]=useState(false);
  const [failure,setFailure]=useState("");
  const [result,setResult]=useState<QaSpinStatus["result"]>();
  const [animated,setAnimated]=useState(false);
  const [recoverable,setRecoverable]=useState(false);
  const lock=useRef(false);
  useEffect(() => {
    let mounted=true;
    void SecureStore.getItemAsync(storageKey(session)).then(raw => { if (mounted) setRecoverable(Boolean(raw)); }).catch(() => undefined);
    return () => { mounted=false; };
  }, [session.user.id]);

  async function submit() {
    if (lock.current || (status.availableTestSpins < 1 && !recoverable)) return;
    lock.current=true; setBusy(true); setFailure(""); setResult(undefined); setAnimated(false);
    try {
      const pending=await pendingKey(session);
      setRecoverable(true);
      const next=await claimQaTestSpin(session,pending.requestKey);
      onUpdate(next);
      if (!next.result) throw new Error("Test spin result unavailable.");
      setResult(next.result);
      await SecureStore.deleteItemAsync(pending.storage);
      setRecoverable(false);
    } catch (cause){setFailure(cause instanceof Error?cause.message:"Test action could not be confirmed. Retry.");}
    finally{setBusy(false);lock.current=false;}
  }
  const animating=Boolean(result && !animated);
  return <Modal visible animationType="slide" onRequestClose={()=>{if(!busy&&!animating)onClose();}}>
    <ScrollView contentContainerStyle={[styles.page,{paddingTop:Math.max(24,insets.top+12),paddingBottom:Math.max(30,insets.bottom+12)}]}>
      <View style={styles.header}><Pressable accessibilityRole="button" accessibilityLabel="Close test experience" disabled={busy||animating} onPress={onClose} style={styles.back}><Ionicons name="close" size={25} color={colors.textPrimary}/></Pressable><View style={styles.badge}><Text style={styles.badgeText}>PRIVATE QA ONLY</Text></View></View>
      <Text accessibilityRole="header" style={styles.title}>Video Spin</Text>
      <Text style={styles.copy}>Earned by watching an eligible video. Simulation only: no UCoins, prizes or transferable value.</Text>
      <Text style={styles.section}>{status.availableTestSpins} video {status.availableTestSpins===1?"spin":"spins"} available</Text>
      <SpinRewardWheel rewards={segments} testMode result={result?{id:result.id,rewardId:result.segment,credits:0}:null} onAnimationComplete={()=>setAnimated(true)} maxSize={340}/>
      {result&&animated?<View style={styles.card}><Text style={styles.section}>Test outcome {result.segment}. No reward issued.</Text></View>:null}
      <Pressable accessibilityRole="button" accessibilityState={{disabled:busy||animating||(status.availableTestSpins<1&&!recoverable)}} disabled={busy||animating||(status.availableTestSpins<1&&!recoverable)} onPress={()=>void submit()} style={[styles.button,(busy||animating||(status.availableTestSpins<1&&!recoverable))&&{opacity:0.45}]}>{busy?<ActivityIndicator color={colors.white}/>:null}<Text style={styles.buttonText}>{recoverable?"RETRY VIDEO SPIN":"SPIN (TEST ONLY)"}</Text></Pressable>
      {failure?<Text accessibilityRole="alert" style={styles.error}>{failure}</Text>:null}
    </ScrollView>
  </Modal>;
}
const styles=StyleSheet.create({
  page:{flexGrow:1,width:"100%",maxWidth:580,alignSelf:"center",paddingHorizontal:20,paddingTop:58,paddingBottom:30,gap:18,backgroundColor:colors.background},
  header:{flexDirection:"row",alignItems:"center",justifyContent:"space-between"},
  back:{padding:12,borderRadius:18,backgroundColor:colors.white},
  badge:{paddingHorizontal:12,paddingVertical:8,borderRadius:16,backgroundColor:colors.pinkSurface},
  badgeText:{fontSize:12,fontWeight:"800",color:colors.primaryButton},
  title:{fontSize:30,fontWeight:"900",color:colors.textPrimary},
  copy:{fontSize:14,lineHeight:20,color:colors.textMuted},
  section:{fontSize:17,fontWeight:"800",color:colors.textPrimary},
  card:{flexDirection:"row",alignItems:"center",gap:10,padding:16,borderWidth:1,borderColor:colors.pinkSurface,borderRadius:18,backgroundColor:colors.white},
  button:{flexDirection:"row",gap:10,justifyContent:"center",alignItems:"center",minHeight:54,borderRadius:18,padding:12,backgroundColor:colors.primaryButton},
  buttonText:{fontSize:15,fontWeight:"900",color:colors.white,textAlign:"center"},
  error:{color:colors.qaTestError,fontSize:14,lineHeight:20}
});
