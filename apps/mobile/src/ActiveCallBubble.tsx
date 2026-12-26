import React,{useEffect,useMemo,useRef,useState} from "react";
import {PanResponder,Pressable,StyleSheet,View} from "react-native";
import {Ionicons} from "@expo/vector-icons";
import type {CallMode} from "@uokay/contracts";
import type {CallFooterMediaControls} from "./LiveMediaCall";
import {formatCallDuration} from "./call-feedback";
import {LocalizedText as Text} from "./localization";
import {colors,shadows} from "./theme";
import {clampActiveCallBubble} from "./active-call-bubble-layout";
import {isWaitingBubbleDrag,type BubblePoint} from "./waiting-bubble-layout";

export function ActiveCallBubble({mode,startedAt,controls,ending,stopped,onOpen,onEnd}:{
  mode:CallMode;startedAt?:string|null;controls:CallFooterMediaControls|null;
  ending:boolean;stopped:boolean;onOpen:()=>void;onEnd:()=>void;
}){
  const [now,setNow]=useState(Date.now);
  useEffect(()=>{const timer=setInterval(()=>setNow(Date.now()),1000);return()=>clearInterval(timer);},[]);
  const [bounds,setBounds]=useState({width:0,height:0});
  const [size,setSize]=useState({width:0,height:0});
  const [point,setPoint]=useState<BubblePoint|null>(null);
  const current=clampActiveCallBubble(point??{x:bounds.width,y:bounds.height},bounds,size);
  const latest=useRef({current,bounds,size});latest.current={current,bounds,size};
  const origin=useRef(current);
  const drag=useMemo(()=>PanResponder.create({
    onMoveShouldSetPanResponderCapture:(_,g)=>isWaitingBubbleDrag(g.dx,g.dy),
    onPanResponderGrant:()=>{origin.current=latest.current.current;},
    onPanResponderMove:(_,g)=>{const {bounds,size}=latest.current;setPoint(clampActiveCallBubble({x:origin.current.x+g.dx,y:origin.current.y+g.dy},bounds,size));},
    onPanResponderTerminationRequest:()=>true,
  }),[]);
  const disabled=ending||stopped||!controls||controls.disabled;
  const elapsed=startedAt?formatCallDuration(startedAt,new Date(now).toISOString()):"";
  return <View pointerEvents="box-none" style={styles.overlay} onLayout={e=>setBounds(e.nativeEvent.layout)}>
    <View {...drag.panHandlers} style={[styles.bubble, {left:current.x,top:current.y,opacity:bounds.width&&size.width?1:0}]} onLayout={e=>setSize(e.nativeEvent.layout)}>
      <Pressable testID="active-call-restore" accessibilityRole="button" accessibilityLabel="Return to call" onPress={onOpen} style={styles.restore}>
        <Ionicons name={mode==="VIDEO"?"videocam":"call"} size={19} color={colors.white}/>
        <View><Text style={styles.title}>{mode==="VIDEO"?"Video call":"Audio call"}</Text><Text style={styles.meta}>{stopped?"End pending":controls&&!controls.disabled?elapsed:"Connecting…"}</Text></View>
        <Ionicons name="chevron-up" size={15} color={colors.white}/>
      </Pressable>
      <Pressable testID="active-call-mute" accessibilityRole="button" accessibilityLabel={controls?.microphoneEnabled?"Mute microphone":"Unmute microphone"} accessibilityState={{disabled,selected:!disabled&&!controls?.microphoneEnabled}} disabled={disabled} onPress={()=>controls?.toggleMicrophone()} style={[styles.control,disabled&&styles.disabled]}>
        <Ionicons name={controls?.microphoneEnabled?"mic":"mic-off"} color={colors.white} size={20}/>
      </Pressable>
      <Pressable testID="active-call-end" accessibilityRole="button" accessibilityLabel="End conversation" accessibilityState={{disabled:ending}} disabled={ending} onPress={onEnd} style={[styles.end,ending&&styles.disabled]}><Ionicons name="call" color={colors.white} size={20}/></Pressable>
    </View>
  </View>;
}
const styles=StyleSheet.create({
 overlay:{...StyleSheet.absoluteFill,zIndex:29},
 bubble:{...shadows.card,position:"absolute",flexDirection:"row",alignItems:"center",padding:5,gap:4,borderRadius:24,backgroundColor:colors.textPrimary},
 restore:{flexDirection:"row",alignItems:"center",gap:7,minHeight:48,paddingHorizontal:8},
 title:{color:colors.white,fontSize:12,fontWeight:"800"},meta:{color:colors.white,fontSize:11},
 control:{width:48,height:48,borderRadius:24,alignItems:"center",justifyContent:"center",backgroundColor:colors.secondaryPressed},
 end:{width:48,height:48,borderRadius:24,alignItems:"center",justifyContent:"center",backgroundColor:colors.error},
 disabled:{opacity:0.5},
});
