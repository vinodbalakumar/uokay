import React, { useRef, useState } from "react";
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import * as SecureStore from "expo-secure-store";
import type { AuthSession, QaSpinStatus } from "@uokay/contracts";
import { LocalizedText as Text } from "./localization";
import { SpinRewardWheel } from "./SpinRewardWheel";
import { checkoutQaSpinCart, claimQaTestSpin } from "./services/api";
import { colors } from "./theme";

type Step = "cart" | "payment" | "spin";
const segments = ["A","B","C","D"].map((id,sortOrder)=>({id,credits:0,weightBasisPoints:2500,displayName:id,sortOrder}));
function key() { return "qa-test-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2) + "-" + Math.random().toString(36).slice(2); }

async function pendingKey(session: AuthSession, kind: string, detail: string) {
  const storage = "uokay.qa.spin." + kind + "." + session.user.id;
  const raw = await SecureStore.getItemAsync(storage);
  const previous = raw ? JSON.parse(raw) as { key?: unknown; detail?: unknown } : null;
  if (previous && (typeof previous.key !== "string" || previous.detail !== detail)) throw new Error("Retry the earlier test action before choosing another package.");
  const requestKey = typeof previous?.key === "string" ? previous.key : key();
  await SecureStore.setItemAsync(storage,JSON.stringify({key:requestKey,detail}));
  return {requestKey,storage};
}

export function QaSpinExperience({ session, status, initialStep, onUpdate, onClose }: { session:AuthSession; status:QaSpinStatus; initialStep: "cart"|"spin"; onUpdate:(status:QaSpinStatus)=>void; onClose:()=>void }) {
  const insets=useSafeAreaInsets();
  const [step,setStep]=useState<Step>(initialStep);
  const [selected,setSelected]=useState<string|null>(null);
  const [payment,setPayment]=useState(false);
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState("");
  const [failure,setFailure]=useState("");
  const [result,setResult]=useState<QaSpinStatus["result"]>();
  const [animated,setAnimated]=useState(false);
  const lock=useRef(false);
  const selectedPackage=status.packages.find(p=>p.id===selected);

  async function submit(kind:"cart"|"claim") {
    if (lock.current || (kind==="cart" && (!selectedPackage || !payment))) return;
    lock.current=true; setBusy(true); setFailure(""); setMessage("");
    if(kind==="claim"){setResult(undefined);setAnimated(false);}
    try {
      const detail=kind==="cart" ? selectedPackage!.id : "test-animation";
      const pending=await pendingKey(session,kind,detail);
      const next=kind==="cart" ? await checkoutQaSpinCart(session,detail,pending.requestKey) : await claimQaTestSpin(session,pending.requestKey);
      onUpdate(next);
      await SecureStore.deleteItemAsync(pending.storage);
      if(kind==="cart"){setMessage("TEST payment succeeded. No money charged. Test spins added.");setStep("spin");}
      else if(next.result){setResult(next.result);}
      else throw new Error("Test spin result unavailable.");
    } catch (cause){setFailure(cause instanceof Error?cause.message:"Test action could not be confirmed. Retry.");}
    finally{setBusy(false);lock.current=false;}
  }
  const animating=Boolean(result && !animated);
  return <Modal visible animationType="slide" onRequestClose={()=>{if(!busy&&!animating)onClose();}}>
    <ScrollView contentContainerStyle={[styles.page,{paddingTop:Math.max(24,insets.top+12),paddingBottom:Math.max(30,insets.bottom+12)}]}>
      <View style={styles.header}><Pressable accessibilityRole="button" accessibilityLabel="Close test experience" disabled={busy||animating} onPress={onClose} style={styles.back}><Ionicons name="close" size={25} color={colors.textPrimary}/></Pressable><View style={styles.badge}><Text style={styles.badgeText}>PRIVATE QA ONLY</Text></View></View>
      <Text accessibilityRole="header" style={styles.title}>{step==="cart"?"Spin cart":step==="payment"?"TEST payment":"Test Spin"}</Text>
      <Text style={styles.copy}>Simulation only. No actual charge, UCoins, prizes or transferable value.</Text>
      {step==="cart"?<>
        <Text style={styles.section}>Choose a test package</Text>
        {status.packages.map(item=><Pressable accessibilityRole="button" accessibilityState={{selected:selected===item.id}} key={item.id} onPress={()=>setSelected(item.id)} style={[styles.card,selected===item.id&&styles.selected]}><View style={{flex:1}}><Text style={styles.section}>{item.spins} test {item.spins===1?"spin":"spins"}</Text><Text style={styles.copy}>TEST USD {(item.simulatedPriceCents/100).toFixed(2)}</Text></View><Ionicons name={selected===item.id?"radio-button-on":"radio-button-off"} size={24} color={colors.primaryButton}/></Pressable>)}
        <Action disabled={!selectedPackage} onPress={()=>{setStep("payment");setPayment(false);}} label="Continue to test payment"/>
      </>:null}
      {step==="payment"?<>
        <Text style={styles.section}>Order summary</Text><View style={styles.card}><Text style={styles.section}>{selectedPackage?.spins} test spins</Text><Text style={styles.copy}>TEST USD {((selectedPackage?.simulatedPriceCents??0)/100).toFixed(2)}</Text></View>
        <Pressable accessibilityRole="button" accessibilityState={{selected:payment}} onPress={()=>setPayment(true)} style={[styles.card,payment&&styles.selected]}><Ionicons name="phone-portrait-outline" color={colors.primaryButton} size={24}/><View style={{flex:1}}><Text style={styles.section}>UPI-style TEST payment</Text><Text style={styles.copy}>No account ID, QR code, bank details or real UPI request.</Text></View><Ionicons name={payment?"radio-button-on":"radio-button-off"} size={21} color={colors.primaryButton}/></Pressable>
        <Action disabled={!payment||busy} busy={busy} onPress={()=>void submit("cart")} label="Simulate payment · no charge"/>
        <Pressable accessibilityRole="button" disabled={busy} onPress={()=>setStep("cart")}><Text style={styles.cancel}>Back to cart</Text></Pressable>
      </>:null}
      {step==="spin"?<>
        <Text style={styles.section}>{status.availableTestSpins} test {status.availableTestSpins===1?"spin":"spins"} available</Text>
        <SpinRewardWheel rewards={segments} testMode result={result?{id:result.id,rewardId:result.segment,credits:0}:null} onAnimationComplete={()=>setAnimated(true)} maxSize={340}/>
        {result&&animated?<View style={styles.card}><Text style={styles.section}>Test outcome {result.segment}. No reward issued.</Text></View>:null}
        <Action disabled={busy||animating||status.availableTestSpins<1} busy={busy||animating} onPress={()=>void submit("claim")} label="SPIN (TEST ONLY)"/>
        <Pressable accessibilityRole="button" disabled={busy||animating} onPress={()=>{setStep("cart");setSelected(null);}}><Text style={styles.cancel}>Browse test packages</Text></Pressable>
      </>:null}
      {message?<Text accessibilityLiveRegion="polite" style={styles.copy}>{message}</Text>:null}
      {failure?<Text accessibilityRole="alert" style={styles.error}>{failure}</Text>:null}
    </ScrollView>
  </Modal>;
}
function Action({label,onPress,disabled,busy=false}:{label:string;onPress:()=>void;disabled?:boolean;busy?:boolean}) {
  return <Pressable accessibilityRole="button" accessibilityState={{disabled:!!disabled}} disabled={disabled} onPress={onPress} style={[styles.button,disabled&&{opacity:0.45}]}>{busy?<ActivityIndicator color={colors.white}/>:null}<Text style={styles.buttonText}>{label}</Text></Pressable>;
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
  selected:{borderColor:colors.primaryButton,borderWidth:2},
  button:{flexDirection:"row",gap:10,justifyContent:"center",alignItems:"center",minHeight:54,borderRadius:18,padding:12,backgroundColor:colors.primaryButton},
  buttonText:{fontSize:15,fontWeight:"900",color:colors.white,textAlign:"center"},
  cancel:{fontWeight:"800",color:colors.primaryButton,textAlign:"center",padding:10},
  error:{color:colors.qaTestError,fontSize:14,lineHeight:20}
});
