import { Ionicons } from "@expo/vector-icons";
import type { AuthSession } from "@uokay/contracts";
import React, { useEffect, useRef, useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { LocalizedPressable as Pressable, LocalizedText as Text } from "./localization";
import { getNearbyPaidPreview } from "./services/api";
import { nearbyDeckIndex, type LockedNearbyPreviewCard } from "./nearby-paid-preview";
import { colors, radius, sizes, spacing } from "./theme";

/** Independent optional sibling of normal Nearby discovery. There is no purchase,
 * reveal, consent or call action in this component. Generic illustration only. */
export function NearbyRevealSection({ session }: { session: AuthSession }) {
  const [cards,setCards]=useState<readonly LockedNearbyPreviewCard[]>([]);
  const resolvedSession=useRef<AuthSession|null>(null);
  useEffect(()=>{
    let alive=true;
    const controller=new AbortController();
    resolvedSession.current=null;
    setCards([]);
    void getNearbyPaidPreview(session, controller.signal).then(result=>{
      if(!alive)return;
      resolvedSession.current=session;
      setCards(result);
    }).catch(()=>{
      if(alive){resolvedSession.current=null;setCards([]);}
    });
    return ()=>{alive=false;controller.abort();};
  },[session]);
  if(resolvedSession.current!==session || cards.length===0)return null;
  return <NearbyRevealCarousel cards={cards}/>;
}

export function NearbyRevealCarousel({cards}:{cards:readonly LockedNearbyPreviewCard[]}) {
  const [width,setWidth]=useState(0);
  const [index,setIndex]=useState(0);
  const scroll=useRef<React.ComponentRef<typeof ScrollView>>(null);
  const selected=Math.min(index,Math.max(0,cards.length-1));
  if(!cards.length)return null;
  function move(direction:number) {
    const next=Math.max(0,Math.min(cards.length-1,selected+direction));
    setIndex(next);
    scroll.current?.scrollTo({x:next*width,animated:true});
  }
  return <View testID="nearby-reveal-deck" style={styles.section}>
    <View style={styles.heading}>
      <View style={styles.headingCopy}><Text style={styles.title}>Discover nearby</Text><Text style={styles.subtitle}>Locked profiles from people who opted in.</Text></View>
      <View style={styles.badge}><Ionicons name="lock-closed-outline" color={colors.primaryButton} size={14}/><Text style={styles.badgeText}>Locked</Text></View>
    </View>
    <View onLayout={event=>{
      const measured=Math.floor(event.nativeEvent.layout.width);
      if(measured>0&&measured!==width){setWidth(measured);setIndex(0);scroll.current?.scrollTo({x:0,animated:false});}
    }} style={styles.viewport}>
      {width>0?<ScrollView horizontal pagingEnabled directionalLockEnabled ref={scroll} showsHorizontalScrollIndicator={false}
        accessibilityLabel="Locked nearby profiles"
        onMomentumScrollEnd={event=>setIndex(nearbyDeckIndex(event.nativeEvent.contentOffset.x,width,cards.length))}
        style={styles.scroll}>
        {cards.map((card,position)=><View key={position} style={{width,paddingHorizontal:spacing.xsmall}}
          accessibilityElementsHidden={position!==selected} importantForAccessibility={position===selected?"auto":"no-hide-descendants"}>
          <View style={styles.card} accessible accessibilityLabel={card.matchScope==="CITY"?"Locked profile, same city":"Locked profile, same state"}>
            <View style={styles.artwork} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
              <View style={styles.halo}><Ionicons name="person-outline" size={72} color={colors.textMuted}/></View>
              <View style={styles.artLock}><Ionicons name="lock-closed" size={22} color={colors.white}/></View>
            </View>
            <View style={styles.cardCopy}>
              <View style={styles.scope}><Ionicons name="location-outline" color={colors.primaryButton} size={14}/><Text style={styles.scopeText}>{card.matchScope==="CITY"?"Same city":"Same state"}</Text></View>
              <Text style={styles.cardTitle}>Profile locked</Text>
              <Text style={styles.cardDetail}>Generic placeholder. Profile reveal is not available yet.</Text>
            </View>
          </View>
        </View>)}
      </ScrollView>:null}
    </View>
    <View style={styles.controls}>
      <Pressable testID="nearby-reveal-previous" accessibilityRole="button" accessibilityLabel="Previous locked profile" accessibilityState={{disabled:selected===0}} disabled={selected===0} onPress={()=>move(-1)} style={[styles.arrow,selected===0&&styles.disabled]}><Ionicons name="chevron-back" size={20} color={selected===0?colors.textMuted:colors.primaryButton}/></Pressable>
      <View style={styles.position}><Text accessibilityLiveRegion="polite" style={styles.positionText}>{selected+1} / {cards.length}</Text><Text style={styles.subtitle}>Swipe to browse</Text></View>
      <Pressable testID="nearby-reveal-next" accessibilityRole="button" accessibilityLabel="Next locked profile" accessibilityState={{disabled:selected===cards.length-1}} disabled={selected===cards.length-1} onPress={()=>move(1)} style={[styles.arrow,selected===cards.length-1&&styles.disabled]}><Ionicons name="chevron-forward" size={20} color={selected===cards.length-1?colors.textMuted:colors.primaryButton}/></Pressable>
    </View>
  </View>;
}
const styles=StyleSheet.create({
  section:{alignSelf:"center",width:"100%",maxWidth:440,gap:spacing.small,padding:spacing.medium,borderRadius:18,borderWidth:1,borderColor:colors.border,backgroundColor:colors.white},
  heading:{flexDirection:"row",justifyContent:"space-between",alignItems:"center",gap:spacing.small},
  headingCopy:{flex:1,minWidth:0,gap:3},title:{fontSize:18,fontWeight:"800",color:colors.textPrimary},
  subtitle:{fontSize:12,lineHeight:18,color:colors.textSecondary},
  badge:{flexDirection:"row",alignItems:"center",gap:4,paddingHorizontal:spacing.small,paddingVertical:6,borderRadius:radius.pill,backgroundColor:colors.pinkSurfaceSoft},
  badgeText:{fontSize:11,fontWeight:"700",color:colors.primaryButton},
  viewport:{width:"100%",overflow:"hidden"},scroll:{width:"100%"},
  card:{borderRadius:16,overflow:"hidden",borderWidth:1,borderColor:colors.border,backgroundColor:colors.white},
  artwork:{minHeight:180,aspectRatio:1.55,alignItems:"center",justifyContent:"center",backgroundColor:colors.lavenderSurface},
  halo:{height:108,width:108,borderRadius:54,alignItems:"center",justifyContent:"center",backgroundColor:colors.white,borderWidth:1,borderColor:colors.border},
  artLock:{position:"absolute",bottom:16,right:16,width:44,height:44,borderRadius:22,alignItems:"center",justifyContent:"center",backgroundColor:colors.primaryButton},
  cardCopy:{padding:spacing.medium,gap:spacing.xsmall},scope:{alignSelf:"flex-start",flexDirection:"row",alignItems:"center",gap:4},
  scopeText:{fontSize:12,fontWeight:"700",color:colors.primaryButton},
  cardTitle:{fontSize:20,fontWeight:"800",color:colors.textPrimary},cardDetail:{fontSize:13,lineHeight:19,color:colors.textSecondary},
  controls:{flexDirection:"row",alignItems:"center",justifyContent:"space-between"},position:{alignItems:"center",gap:2},positionText:{fontSize:14,fontWeight:"800",color:colors.textPrimary},
  arrow:{width:sizes.touchTarget,height:sizes.touchTarget,borderRadius:radius.pill,backgroundColor:colors.pinkSurfaceSoft,borderWidth:1,borderColor:colors.pinkBorder,alignItems:"center",justifyContent:"center"},
  disabled:{backgroundColor:colors.offlineSurface,borderColor:colors.border},
});
