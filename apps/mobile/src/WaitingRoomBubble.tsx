import React,{useEffect,useMemo,useRef,useState} from "react";
import {Animated,PanResponder,Pressable,StyleSheet,View} from "react-native";
import {useSafeAreaInsets} from "react-native-safe-area-context";
import {Ionicons} from "@expo/vector-icons";
import type {CallMode} from "@uokay/contracts";
import {LocalizedText as Text} from "./localization";
import {useReducedMotion} from "./FavouriteReadyBadge";
import {colors,shadows} from "./theme";
import {clampWaitingBubble,isWaitingBubbleDrag,WAITING_BUBBLE_SIZE,type BubblePoint} from "./waiting-bubble-layout";

/** The overlay is app-local; only the bubble intercepts touches. */
export function WaitingRoomBubble({mode,onOpen,hidden=false}:{mode:CallMode;onOpen:()=>void;hidden?:boolean}) {
  const insets=useSafeAreaInsets();
  const reducedMotion=useReducedMotion(!hidden);
  const pulse=useRef(new Animated.Value(1)).current;
  useEffect(()=>{pulse.setValue(1);if(hidden||reducedMotion)return;const loop=Animated.loop(Animated.sequence([Animated.timing(pulse,{toValue:0.55,duration:800,useNativeDriver:true,isInteraction:false}),Animated.timing(pulse,{toValue:1,duration:800,useNativeDriver:true,isInteraction:false})]));loop.start();return()=>{loop.stop();pulse.setValue(1);};},[hidden,reducedMotion,pulse]);
  const [bounds,setBounds]=useState({width:0,height:0});
  const [point,setPoint]=useState<BubblePoint|null>(null);
  const current=clampWaitingBubble(point??{x:bounds.width,y:bounds.height},bounds.width,bounds.height);
  const currentRef=useRef(current);currentRef.current=current;
  const boundsRef=useRef(bounds);boundsRef.current=bounds;
  const origin=useRef(current);
  const drag=useMemo(()=>PanResponder.create({
    onMoveShouldSetPanResponderCapture:(_,gesture)=>isWaitingBubbleDrag(gesture.dx,gesture.dy),
    onPanResponderGrant:()=>{origin.current=currentRef.current;},
    onPanResponderMove:(_,gesture)=>{ const b=boundsRef.current;setPoint(clampWaitingBubble({x:origin.current.x+gesture.dx,y:origin.current.y+gesture.dy},b.width,b.height)); },
    onPanResponderTerminationRequest:()=>true,
  }),[]);
  return <View pointerEvents="box-none" style={[styles.overlay,{top:insets.top,right:insets.right,bottom:insets.bottom,left:insets.left}]} onLayout={({nativeEvent})=>setBounds(nativeEvent.layout)}>
    {!hidden&&bounds.width>0&&bounds.height>0?<View {...drag.panHandlers} style={[styles.position,{left:current.x,top:current.y}]}>
      <Pressable testID="waiting-room-bubble" accessibilityRole="button" accessibilityLabel={mode==="AUDIO"?"Audio waiting room. Open waiting status":"Video waiting room. Open waiting status"} onPress={onOpen} style={[styles.bubble,mode==="VIDEO"&&styles.video]}>
        <Ionicons name={mode==="AUDIO"?"call":"videocam"} color={colors.white} size={23}/>
        <Text style={styles.label}>{mode==="AUDIO"?"Audio":"Video"}</Text><Text style={styles.waitingLabel}>Waiting</Text>
        <Animated.View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[styles.dot,{opacity:pulse}]}/>
      </Pressable>
    </View>:null}
  </View>;
}
const styles=StyleSheet.create({
  overlay:{position:"absolute",top:0,right:0,bottom:0,left:0,zIndex:30},
  position:{position:"absolute",width:WAITING_BUBBLE_SIZE,height:WAITING_BUBBLE_SIZE},
  bubble:{...shadows.card,width:WAITING_BUBBLE_SIZE,height:WAITING_BUBBLE_SIZE,borderRadius:WAITING_BUBBLE_SIZE/2,backgroundColor:colors.primaryButton,borderWidth:2,borderColor:colors.white,alignItems:"center",justifyContent:"center",gap:1},
  video:{backgroundColor:colors.secondaryPressed},
  label:{color:colors.white,fontSize:10,fontWeight:"800"},
  waitingLabel:{color:colors.white,fontSize:9,fontWeight:"600"},
  dot:{position:"absolute",right:1,top:1,width:12,height:12,borderRadius:6,borderWidth:2,borderColor:colors.white,backgroundColor:colors.success},
});
