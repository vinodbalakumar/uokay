import React, {useEffect,useRef,useState} from "react";
import { Ionicons } from "@expo/vector-icons";
import type { AuthSession, CallMode, UserProfile } from "@uokay/contracts";
import { ScrollView, StyleSheet, View, useWindowDimensions } from "react-native";
import { LocalizedPressable as Pressable, LocalizedText as Text } from "./localization";
import { ProfileAvatar } from "./ProfileAvatar";
import { UOkayLogo } from "./UOkayLogo";
import { CardPresenceLabel } from "./CardPresenceLabel";

import { publicLocationPresentation, publicProfileAbout, publicProfileAvailability, publicProfileCallEnabled } from "./connect-profile-state";
import { callerCallModeDisabledHint } from "./caller-call-mode";
import { colors, sizes, radius, shadows } from "./theme";

import {getMemberFollow,setMemberFollow} from "./services/api";

type Props = {
  session:AuthSession|null;
  profile: UserProfile | null;
  fresh: boolean;
  blocked: boolean;
  callerModes: readonly CallMode[];
  busy: boolean;
  favourite: boolean;
  favouriteReady: boolean;
  alreadyFriend: boolean;
  notice: string;
  noticeError: boolean;
  onBack: () => void;
  onFavourite: () => void;
  onCall: (mode: CallMode) => void;
  onReport: () => void;
  onBlock: () => void;
};

export function PublicPersonProfile(props: Props) {
  const { width } = useWindowDimensions();
  const p = props.profile;
  const [follow,setFollow]=useState<{id:string;accountId:string;following:boolean}|null>(null);
  const [working,setWorking]=useState(false);
  const [followError,setFollowError]=useState("");
  const [confirmUnfollow,setConfirmUnfollow]=useState(false);
  const scopeRef=useRef<{id:string;accountId:string;working:boolean}|null>(null);
  useEffect(()=>{
    setFollow(null);setFollowError("");setWorking(false);setConfirmUnfollow(false);
    if(!props.session||!p||props.blocked){scopeRef.current=null;return;}
    const scope={id:p.id,accountId:props.session.user.id,working:false};scopeRef.current=scope;
    void getMemberFollow(props.session,scope.id).then(r=>{if(scopeRef.current===scope)setFollow({id:scope.id,accountId:scope.accountId,following:r.isFollowing});}).catch(()=>{if(scopeRef.current===scope)setFollowError("Follow status unavailable.");});
    return()=>{if(scopeRef.current===scope)scopeRef.current=null;};
  },[props.session?.accessToken,props.session?.user.id,p?.id,props.blocked]);
  const ready=Boolean(p&&props.session&&follow?.id===p.id&&follow.accountId===props.session.user.id);
  const following=ready&&follow?.following===true;
  const followDisabled=!ready||working||props.busy||props.blocked;
  async function updateFollow(next:boolean){
    const scope=scopeRef.current;
    if(!props.session||!p||!scope||scope.id!==p.id||scope.accountId!==props.session.user.id||scope.working||followDisabled||!follow||next===follow.following)return;
    if(!next&&!confirmUnfollow)return;
    scope.working=true;setWorking(true);setFollowError("");setConfirmUnfollow(false);
    try{const r=await setMemberFollow(props.session,scope.id,next);if(scopeRef.current===scope)setFollow({id:scope.id,accountId:scope.accountId,following:r.isFollowing});}
    catch{if(scopeRef.current===scope)setFollowError("Could not update follow. Try again.");}
    finally{if(scopeRef.current===scope){scope.working=false;setWorking(false);}}
  }
  function pressFollow(){if(followDisabled)return;if(following){setConfirmUnfollow(true);return;}void updateFollow(true);}
  const portraitSize = Math.max(88, Math.min(112, width - 96));
  const status = p ? publicProfileAvailability(p, props.fresh, props.blocked) : null;
  const location = p ? publicLocationPresentation(p.showLocation, p.locationName, false) : null;
  const rowAction = (label: string, icon: keyof typeof Ionicons.glyphMap, onPress: () => void, disabled = false, danger = false, selected?: boolean) =>
    <Pressable accessibilityRole="button" accessibilityState={{ disabled, ...(selected === undefined ? {} : {selected}) }} disabled={disabled} onPress={onPress} style={[styles.rowAction, disabled && styles.disabled]}>
      <Ionicons name={icon} color={danger ? colors.error : colors.primaryButton} size={19}/>
      <Text style={[styles.actionLabel, danger && styles.dangerText]}>{label}</Text>
      <Ionicons name="chevron-forward" color={colors.textMuted} size={15}/>
    </Pressable>;
  return <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
    <View style={styles.header}>
      <Pressable testID="public-person-back" accessibilityRole="button" accessibilityLabel="Back" onPress={props.onBack} style={styles.headerTarget}><Ionicons name="chevron-back" size={24} color={colors.primaryButton}/></Pressable>
      <View style={styles.logo}><UOkayLogo width={104} height={42}/></View>
      <View style={styles.headerTarget} />
    </View>
    {p && status ? <>
      <View testID="public-person-hero" style={styles.hero}>
        <View style={styles.portrait}><ProfileAvatar imageUri={p.avatarUrl} fallbackImageUri={p.defaultAvatar?.assetKey} displayName={p.nickname} gender={p.gender} size={portraitSize}/></View>
        <Text translateContent={false} accessibilityRole="header" style={styles.name}>{p.nickname}</Text>
        {(p.celebrityApproved === true || p.featuredCelebrity === true) && props.fresh && !props.blocked ? <View accessibilityLabel="Celebrity" style={styles.celebrityBadge}><Ionicons name="star" color={colors.secondaryPressed} size={13}/><Text style={styles.celebrityLabel}>Celebrity</Text></View> : null}
        <View style={styles.status}><CardPresenceLabel presence={status.presence} label={status.label} /></View>
        {location ? <View accessibilityLabel={location.accessibilityLabel} style={styles.location}><Ionicons name="location-outline" color={colors.textMuted} size={15}/><Text translateContent={false} style={styles.detail}>{location.text}</Text></View> : null}
        <View style={styles.callRow}>{(["AUDIO","VIDEO"] as const).map(mode => {
          const active = publicProfileCallEnabled(p, mode, props.callerModes, props.busy, props.fresh, props.blocked);
          const audio = mode === "AUDIO";
          return <Pressable key={mode} testID={`public-person-${mode.toLowerCase()}`} accessibilityRole="button" accessibilityLabel={`${audio?"Audio":"Video"} call ${active?"available":"unavailable"}`} accessibilityHint={!props.callerModes.includes(mode)?callerCallModeDisabledHint(mode):undefined} accessibilityState={{disabled:!active}} disabled={!active} onPress={()=>props.onCall(mode)} style={styles.callTarget}>
            <View pointerEvents="none" style={[styles.callPill,audio?styles.audio:styles.video,!active&&styles.offline]}>
              <Ionicons name={audio?"call-outline":"videocam-outline"} size={20} color={!active?colors.textMuted:audio?colors.primaryButton:colors.secondaryPressed}/>
              <Text style={[styles.callLabel,!active?styles.muted:audio?styles.audioLabel:styles.videoLabel]}>{audio?"Audio":"Video"}</Text>
            </View>
          </Pressable>;
        })}</View>
        <Pressable testID="public-person-favourite" accessibilityRole="button" accessibilityLabel={props.favourite?"Remove from favourites":"Add to favourites"} accessibilityState={{selected:props.favourite,disabled:!props.favouriteReady}} disabled={!props.favouriteReady} onPress={props.onFavourite} style={[styles.favourite, !props.favouriteReady&&styles.disabled]}>
          <Ionicons name={props.favourite?"heart":"heart-outline"} color={colors.primaryButton} size={20}/><Text style={styles.favouriteText}>{props.favourite?"Favourited":"Favourite"}</Text>
        </Pressable>
      </View>
      <View style={styles.section}><Text accessibilityRole="header" style={styles.sectionTitle}>About</Text><Text translateContent={!p.bio?.trim()} style={styles.bio}>{publicProfileAbout(p.bio)}</Text></View>
      {p.languages.length || p.interests.length ? <View style={styles.section}>
        {p.languages.length ? <><Text accessibilityRole="header" style={styles.sectionTitle}>Languages</Text><View style={styles.chips}>{p.languages.map((item,index)=><View key={`language-${index}`} style={[styles.chip,styles.language]}><Text translateContent={false} style={styles.chipText}>{item}</Text></View>)}</View></> : null}
        {p.interests.length ? <><Text accessibilityRole="header" style={styles.sectionTitle}>Interests</Text><View style={styles.chips}>{p.interests.map((item,index)=><View key={`interest-${index}`} style={[styles.chip,styles.interest]}><Text translateContent={false} style={styles.chipText}>{item}</Text></View>)}</View></> : null}
      </View> : null}
      <View style={styles.section}>
        <Pressable testID="public-person-follow" accessibilityRole="button" accessibilityLabel={following?"Following":"Follow"} accessibilityState={{disabled:followDisabled,selected:following,expanded:following&&confirmUnfollow,busy:working}} disabled={followDisabled} onPress={pressFollow} style={[styles.rowAction,styles.followAction,following&&styles.followingAction,followDisabled&&styles.disabled]}>
          {!following?<Ionicons name="person-add-outline" color={colors.primaryButton} size={19}/>:null}
          <Text style={[styles.followButtonLabel,following&&styles.followingLabel]}>{following?"Following":"Follow"}</Text>
          {following?<Ionicons name="checkmark" color={colors.primaryButton} size={19}/>:null}
        </Pressable>
        {confirmUnfollow&&following&&!props.blocked?<View testID="public-person-unfollow-confirmation" style={styles.unfollowPanel}>
          <Text style={styles.detail}>Unfollow this person?</Text>
          <View style={styles.unfollowActions}>
            <Pressable testID="public-person-unfollow-cancel" accessibilityRole="button" onPress={()=>setConfirmUnfollow(false)} style={styles.unfollowChoice}><Text style={styles.actionLabel}>Cancel</Text></Pressable>
            <Pressable testID="public-person-unfollow-confirm" accessibilityRole="button" accessibilityState={{disabled:followDisabled}} disabled={followDisabled} onPress={()=>void updateFollow(false)} style={[styles.unfollowChoice,followDisabled&&styles.disabled]}><Text style={[styles.actionLabel,styles.dangerText]}>Unfollow</Text></Pressable>
          </View>
        </View>:null}
        {followError?<Text accessibilityRole="alert" style={styles.dangerText}>{followError}</Text>:null}{props.alreadyFriend?<Text style={styles.detail}>Open Friends for your existing private conversations.</Text>:null}
      </View>
      {props.notice ? <Text accessibilityLiveRegion="polite" accessibilityRole={props.noticeError?"alert":undefined} style={[styles.notice,props.noticeError&&styles.dangerText]}>{props.notice}</Text> : null}
      <View style={styles.section}><Text accessibilityRole="header" style={styles.sectionTitle}>Safety</Text>{rowAction("Report this person","flag-outline",props.onReport)}{rowAction("Block this person","ban-outline",props.onBlock,props.blocked,true)}</View>
    </> : <View style={styles.section}><Text accessibilityRole="header" style={styles.sectionTitle}>Profile unavailable</Text><Text style={styles.detail}>This profile is no longer available.</Text></View>}
  </ScrollView>;
}
const styles=StyleSheet.create({
  screen:{flex:1,backgroundColor:colors.background},
  content:{width:"100%",maxWidth:600,alignSelf:"center",paddingHorizontal:16,paddingTop:4,paddingBottom:24,gap:12},
  header:{flexDirection:"row",alignItems:"center"},
  headerTarget:{width:sizes.touchTarget,height:sizes.touchTarget,alignItems:"center",justifyContent:"center"},
  logo:{flex:1,alignItems:"center"},
  hero:{alignItems:"center",gap:8,borderRadius:radius.card,borderWidth:1,borderColor:colors.pinkBorderSoft,backgroundColor:colors.white,padding:16,...shadows.card},
  portrait:{backgroundColor:colors.pinkSurface,padding:5,borderRadius:100},
  name:{fontSize:23,fontWeight:"800",color:colors.textPrimary,textAlign:"center"},
  celebrityBadge:{flexDirection:"row",alignItems:"center",gap:4,borderRadius:radius.pill,paddingHorizontal:9,paddingVertical:4,backgroundColor:colors.blueSurface,borderColor:colors.blueBorder,borderWidth:1},
  celebrityLabel:{color:colors.secondaryPressed,fontSize:12,fontWeight:"800"},
  status:{flexDirection:"row",alignItems:"center",gap:5,backgroundColor:colors.offlineSurface,borderRadius:radius.pill,paddingHorizontal:9,paddingVertical:4},
  location:{flexDirection:"row",gap:4,alignItems:"center",maxWidth:"100%"},
  detail:{color:colors.textSecondary,fontSize:13,lineHeight:19,flexShrink:1},
  callRow:{flexDirection:"row",width:"100%",gap:10,marginTop:2},
  callTarget:{flex:1,minWidth:0,minHeight:sizes.touchTarget,justifyContent:"center"},
  callPill:{minHeight:42,flexDirection:"row",justifyContent:"center",alignItems:"center",gap:6,borderRadius:21,borderWidth:1,paddingHorizontal:6,paddingVertical:6},
  audio:{backgroundColor:colors.pinkSurface,borderColor:colors.pinkBorder},
  video:{backgroundColor:colors.blueSurface,borderColor:colors.blueBorder},
  offline:{backgroundColor:colors.offlineSurface,borderColor:colors.border},
  callLabel:{fontSize:14,fontWeight:"800",flexShrink:1},
  audioLabel:{color:colors.primaryButton},videoLabel:{color:colors.secondaryPressed},muted:{color:colors.textMuted},
  favourite:{minHeight:sizes.touchTarget,flexDirection:"row",gap:6,alignItems:"center",justifyContent:"center",paddingHorizontal:16},
  favouriteText:{color:colors.primaryButton,fontSize:13,fontWeight:"800"},
  disabled:{opacity:0.55},
  section:{backgroundColor:colors.white,borderWidth:1,borderColor:colors.border,borderRadius:radius.card,padding:13,gap:8},
  sectionTitle:{color:colors.textPrimary,fontSize:15,fontWeight:"800"},
  bio:{color:colors.textSecondary,fontSize:14,lineHeight:21},
  chips:{flexDirection:"row",flexWrap:"wrap",gap:6},
  chip:{maxWidth:"100%",paddingHorizontal:10,paddingVertical:5,borderRadius:radius.pill},
  language:{backgroundColor:colors.blueSurface},interest:{backgroundColor:colors.pinkSurface},
  chipText:{color:colors.textPrimary,fontSize:12,fontWeight:"600"},
  rowAction:{minHeight:sizes.touchTarget,flexDirection:"row",alignItems:"center",gap:9,paddingHorizontal:5},
  followAction:{justifyContent:"center",alignSelf:"center",minWidth:120,paddingHorizontal:12},
  followButtonLabel:{color:colors.textPrimary,fontSize:13,fontWeight:"700",flexShrink:1},
  followingAction:{borderRadius:radius.pill,backgroundColor:colors.pinkSurface,paddingHorizontal:12},
  followingLabel:{color:colors.primaryButton},
  unfollowPanel:{gap:6,padding:10,borderRadius:12,borderWidth:1,borderColor:colors.border},
  unfollowActions:{flexDirection:"row",flexWrap:"wrap",gap:8,justifyContent:"flex-end"},
  unfollowChoice:{minHeight:sizes.touchTarget,minWidth:sizes.touchTarget,paddingHorizontal:12,justifyContent:"center"},
  actionLabel:{flex:1,color:colors.textPrimary,fontSize:13,fontWeight:"700"},
  dangerText:{color:colors.error},
  notice:{color:colors.textSecondary,fontSize:13,lineHeight:19,padding:8}
});
