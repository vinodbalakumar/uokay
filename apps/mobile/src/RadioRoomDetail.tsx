import React from "react";
import { ActivityIndicator, Modal, StyleSheet, View, useWindowDimensions } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import type { AuthSession, LiveRoomDetail, UserProfile } from "@uokay/contracts";
import { LiveMediaRoom } from "./LiveMediaRoom.native";
import { getMemberFollow,setMemberFollow } from "./services/api";
import { LocalizedPressable as Pressable, LocalizedText as Text } from "./localization";
import { ProfileAvatar } from "./ProfileAvatar";
import { UOkayLogo } from "./UOkayLogo";
import { RoomSpeakerRequests } from "./RoomSpeakerRequests";
import { radioGuestSlots, radioStageCapacity, radioStageColumns } from "./group-live-room";
import { radioRoomJoinNotice } from "./radio-room-activity";
import { RoomChat } from "./RoomChat";
import { colors, sizes } from "./theme";

type RadioRoomDetailProps = {
  session: AuthSession;
  room: LiveRoomDetail;
  actionBusy: boolean;
  refreshing: boolean;
  registerInlineBack?: (handler:()=>boolean)=>()=>void;
  onBack: () => void;
  onJoin: () => void;
  onLeave: () => void;
  onEnd: () => void;
  onPromote: (userId: string) => void;
  onRevoke: (userId: string) => void;
  onRefresh: () => void;
  onReport: (profile: UserProfile) => void;
};

/** Radio-only presentation; all join, leave, promotion, and refresh mutations stay with App's existing callbacks. */
export function RadioRoomDetail({ session, room, actionBusy, refreshing, registerInlineBack, onBack, onJoin, onLeave, onEnd, onPromote, onRevoke, onRefresh, onReport }: RadioRoomDetailProps) {
  const me = room.participants.find(participant => participant.user.id === session.user.id);
  const roomLive = room.status === "LIVE";
  const mediaAvailable = room.provider === "LIVEKIT_LOCAL";
  const isHost = room.host.id === session.user.id;
  const [follow,setFollow]=React.useState<boolean|null>(null);
  const [followBusy,setFollowBusy]=React.useState(false);
  const [followError,setFollowError]=React.useState("");
  const followIdentity=session.user.id+":"+room.host.id;
  const followRef=React.useRef(followIdentity);followRef.current=followIdentity;
  React.useEffect(()=>{
    let current=true;setFollow(null);setFollowBusy(false);setFollowError("");
    if(!isHost)void getMemberFollow(session,room.host.id).then(result=>{if(current)setFollow(result.isFollowing);}).catch(()=>{if(current)setFollowError("Follow status unavailable");});
    return()=>{current=false;};
  },[followIdentity,isHost]);
  const toggleFollow=async()=>{
    if(isHost||follow===null||followBusy)return;
    const expected=followIdentity;setFollowBusy(true);
    try{const result=await setMemberFollow(session,room.host.id,!follow);if(followRef.current===expected)setFollow(result.isFollowing);}
    catch{if(followRef.current===expected)setFollowError("Could not update follow. Try again.");}
    finally{if(followRef.current===expected)setFollowBusy(false);}
  };
  const {width,fontScale}=useWindowDimensions();
  const [exitOpen,setExitOpen]=React.useState(false);
  const [joinedNotice,setJoinedNotice]=React.useState("");
  const priorMembers=React.useRef<{roomId:string;ids:Set<string>}|null>(null);
  React.useEffect(()=>{
    const currentIds=new Set(room.participants.map(participant=>participant.user.id));
    const previous=priorMembers.current;
    priorMembers.current={roomId:room.id,ids:currentIds};
    if(!roomLive){setJoinedNotice("");return;}
    if(previous?.roomId===room.id){
      const notice=radioRoomJoinNotice(previous.ids,room.participants,session.user.id);
      if(notice)setJoinedNotice(notice);
    }
  },[room.id,roomLive,room.participants,session.user.id]);
  React.useEffect(()=>{
    if(!joinedNotice)return;
    const timer=setTimeout(()=>setJoinedNotice(""),3500);
    return()=>clearTimeout(timer);
  },[joinedNotice]);
  React.useEffect(()=>registerInlineBack?.(()=>{if(me&&roomLive){setExitOpen(true);return true;}return false;}),[registerInlineBack,Boolean(me),roomLive]);
  const capacity=radioStageCapacity(room.speakerCapacity);
  const seats=radioGuestSlots(room.speakers,room.host.id,room.speakerCapacity);
  const columns=radioStageColumns(width-32,fontScale);
  const canPromote = isHost && roomLive && mediaAvailable && room.speakers.length < capacity;
  const role = isHost ? "Host" : me?.role === "SPEAKER" ? "Speaker" : me?.role === "LISTENER" ? "Listener" : "Not in this room";
  const statusLabel = roomLive ? mediaAvailable ? "LIVE" : "Audio unavailable" : "ENDED";

  return <View testID="radio-room-detail" style={styles.page}>
    <View style={styles.navigation}>
      <Pressable accessibilityRole="button" accessibilityLabel="Back to Live Rooms" onPress={()=>{if(me&&roomLive)setExitOpen(true);else onBack();}} style={styles.refresh}><Ionicons name="chevron-back" size={23} color={colors.textPrimary}/></Pressable>
      <UOkayLogo width={94} height={42}/>
      <Pressable accessibilityRole="button" accessibilityLabel="Refresh room" disabled={refreshing} accessibilityState={{disabled:refreshing,busy:refreshing}} onPress={onRefresh} style={styles.refresh}>{refreshing?<ActivityIndicator size="small" color={colors.primaryButton}/>:<Ionicons name="refresh-outline" size={22} color={colors.textPrimary}/>}</Pressable>
    </View>
    <View style={styles.stage}>
      <View accessible={false} pointerEvents="none" style={styles.cafeArch}/><View accessible={false} pointerEvents="none" style={styles.cafeHalo}/>
      <View style={styles.heroTop}><View style={styles.eyebrow}><Ionicons name="radio-outline" color={colors.radioStage.cafeGold} size={18}/><Text style={styles.stageKicker}>UOkay Radio</Text></View><View style={[styles.status, roomLive&&mediaAvailable&&styles.liveStatus]}><Text style={[styles.statusText,roomLive&&mediaAvailable&&styles.liveStatusText]}>{statusLabel}</Text></View></View>
      <Text accessibilityRole="header" translateContent={false} style={styles.stageTitle}>{room.title}</Text>
      <View style={styles.stageMetrics}><View style={styles.stagePill}><Ionicons name="headset-outline" size={16} color={colors.radioStage.cafeGold}/><Text style={styles.stageSmall}>{roomLive&&mediaAvailable ? `${room.listenerCount} listening` : "Audio unavailable"}</Text></View><View style={styles.stagePill}><Ionicons name="globe-outline" size={16} color={colors.radioStage.cafeGold}/><Text translateContent={false} style={styles.stageSmall}>{room.language}</Text></View></View>
      {joinedNotice?<View accessibilityLiveRegion="polite" style={styles.joinedNotice}><Ionicons name="person-add-outline" size={15} color={colors.primaryButton}/><Text style={styles.joinedNoticeText}>{joinedNotice}</Text></View>:null}
      <View style={styles.hostCenter}>
        <View style={styles.hostFrame}><ProfileAvatar imageUri={room.host.avatarUrl} fallbackImageUri={room.host.defaultAvatar?.assetKey} displayName={room.host.nickname} gender={room.host.gender} size={76}/></View>
        <View style={styles.hostTag}><Ionicons name="star-outline" size={13} color={colors.radioStage.cafeGold}/><Text style={styles.stageSmall}>Host</Text></View>
        <Text translateContent={false} style={styles.hostStageName}>{room.host.nickname}</Text>
        {!isHost?<Pressable testID="radio-host-follow" accessibilityRole="button" accessibilityLabel={follow?"Unfollow host":"Follow host"} accessibilityState={{disabled:followBusy||follow===null}} disabled={followBusy||follow===null} onPress={()=>void toggleFollow()} style={styles.followButton}><Ionicons name={follow?"checkmark-circle":"person-add-outline"} size={17} color={colors.radioStage.cafeGold}/><Text style={styles.stageSmall}>{follow===null?"Checking follow…":follow?"Following":"Follow"}</Text></Pressable>:null}
        {followError?<Text accessibilityRole="alert" style={styles.stageSmall}>{followError}</Text>:null}
      </View>
      <View style={styles.seatGrid}>{seats.map((seat,index)=>{const person=seat.participant;return <View key={person?.user.id??`seat-${index}`} style={[styles.seat,{width:columns===3?"31%":"48%"}]}>
        {person?<View style={styles.seatPortrait}><ProfileAvatar imageUri={person.user.avatarUrl} fallbackImageUri={person.user.defaultAvatar?.assetKey} displayName={person.user.nickname} gender={person.user.gender} size={46}/></View>:<View accessible={false} style={styles.emptySeat}><Ionicons name={seat.available?"person-outline":"lock-closed-outline"} color={colors.radioStage.cafeRose} size={23}/></View>}
        <Text translateContent={!person} numberOfLines={2} style={styles.seatName}>{person?person.user.nickname:seat.available?"Empty seat":"Unavailable"}</Text>
        {person?<Text style={styles.stageSmall}>Speaker</Text>:null}
      </View>;})}</View>
      <Text style={styles.stageSmall}>Free audio · no gifts</Text>
    </View>

    <View style={styles.sessionCard}>
      <View style={styles.sectionHeader}><View style={styles.sectionIcon}><Ionicons name="headset-outline" size={21} color={colors.primaryPressed}/></View><View style={styles.headerCopy}><Text style={styles.title}>Your role</Text><Text style={styles.body}>{role}</Text></View></View>
      {!roomLive ? <Text accessibilityLiveRegion="polite" style={styles.notice}>This room has ended. You can return to the rooms list.</Text>
        : !me && !mediaAvailable ? <Text accessibilityLiveRegion="polite" style={styles.notice}>Live audio and video are unavailable for this room.</Text>
        : !me ? <RadioAction label="Join as listener" icon="headset-outline" busy={actionBusy} onPress={onJoin}/>
        : <RadioAction label={isHost?"End room":"Leave room"} icon="exit-outline" variant="outline" busy={actionBusy} onPress={()=>setExitOpen(true)}/>}
      {roomLive && mediaAvailable && me ? <LiveMediaRoom session={session} roomId={room.id} initialMode="AUDIO" moderatedAudio allowBackgroundListening={me.role === "LISTENER" && !isHost} /> : null}
      {roomLive && mediaAvailable && !me ? <Text style={styles.notice}>Join as a listener to connect to this live room.</Text> : null}
      {roomLive && !mediaAvailable && me ? <Text accessibilityLiveRegion="polite" style={styles.notice}>Live audio and video are unavailable for this room.</Text> : null}
    </View>
    {roomLive&&mediaAvailable&&me?<RoomSpeakerRequests key={room.id+":"+session.user.id} session={session} roomId={room.id} isHost={isHost} isListener={me.role==="LISTENER"} roomLive={roomLive} speakerCount={room.speakers.length} maxSpeakers={capacity} radio onRoomChange={onRefresh}/>:null}
    {isHost&&roomLive&&mediaAvailable?<View style={styles.peopleCard}>
      <Text accessibilityRole="header" style={styles.title}>Moderate stage</Text>
      {room.participants.filter(participant=>participant.user.id!==session.user.id).map(participant=><View key={participant.user.id} style={styles.personRow}>
        <ProfileAvatar imageUri={participant.user.avatarUrl} fallbackImageUri={participant.user.defaultAvatar?.assetKey} displayName={participant.user.nickname} gender={participant.user.gender} size={40}/>
        <View style={styles.personCopy}><Text translateContent={false} numberOfLines={2} style={styles.personName}>{participant.user.nickname}</Text><Text style={styles.body}>{participant.role==="SPEAKER"?"Speaker":"Listener"}</Text></View>
        {canPromote && participant.role === "LISTENER" ? <RadioAction label="Allow to speak" icon="mic-outline" variant="outline" busy={actionBusy} onPress={() => onPromote(participant.user.id)}/> : null}
        {isHost && roomLive && participant.role === "SPEAKER" && participant.user.id !== session.user.id ? <RadioAction label="Mute speaker" icon="mic-off-outline" variant="outline" busy={actionBusy} onPress={() => onRevoke(participant.user.id)}/> : null}
      </View>)}
      {room.speakers.length>=capacity?<Text style={styles.notice}>Speaker capacity reached ({capacity} of {capacity}).</Text>:null}
    </View>:null}
    <RoomChat key={room.id+":"+session.user.id} session={session} roomId={room.id} isMember={Boolean(me)} roomLive={roomLive} onReport={onReport}/>
    {!isHost?<RadioAction label="Report host" icon="flag-outline" variant="outline" busy={actionBusy} onPress={()=>onReport(room.host)}/>:null}
    <Modal visible={exitOpen} transparent animationType="fade" onRequestClose={()=>setExitOpen(false)}><View style={styles.exitOverlay}><View accessibilityViewIsModal style={styles.exitPanel}><Text accessibilityRole="header" style={styles.title}>{isHost?"End this live room?":"Leave this live room?"}</Text><Text style={styles.body}>{isHost?"The live audio room will end for everyone.":"You can return to Live Rooms anytime."}</Text><RadioAction label={isHost?"End room":"Leave room"} icon="exit-outline" variant="danger" busy={actionBusy} onPress={()=>{setExitOpen(false);if(isHost)onEnd();else onLeave();}}/><RadioAction label="Cancel" icon="close-outline" variant="outline" busy={actionBusy} onPress={()=>setExitOpen(false)}/></View></View></Modal>
  </View>;
}

function RadioAction({ label, icon, variant = "primary", busy, onPress }: { label: string; icon: keyof typeof Ionicons.glyphMap; variant?: "primary" | "danger" | "outline"; busy: boolean; onPress: () => void }) {
  const ink = variant === "outline" ? colors.primaryPressed : colors.white;
  return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ busy, disabled: busy }} disabled={busy} onPress={onPress} style={({ pressed }) => [styles.action, variant === "danger" && styles.actionDanger, variant === "outline" && styles.actionOutline, (pressed || busy) && styles.pressed]}>{busy ? <ActivityIndicator size="small" color={ink} /> : <Ionicons name={icon} size={18} color={ink} />}<Text style={[styles.actionText, { color: ink }]}>{label}</Text></Pressable>;
}

const styles = StyleSheet.create({
  page: { gap: 10 },
  navigation: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  stage: { borderRadius: 24, backgroundColor: colors.radioStage.cafe, padding: 16, gap: 13, overflow: "hidden", alignItems: "center" },
  cafeArch: { position: "absolute", width: "76%", height: 320, top: -60, backgroundColor: colors.radioStage.cafeWarm, borderRadius: 170, alignSelf: "center" },
  cafeHalo: { position: "absolute", width: 160, height: 160, top: 115, borderRadius: 80, borderWidth: 2, borderColor: colors.radioStage.cafeOutline, alignSelf: "center" },
  stageTitle: { fontSize: 23, lineHeight: 29, fontWeight: "800", color: colors.white, textAlign: "center" },
  stageKicker: { fontSize: 13, fontWeight: "800", color: colors.radioStage.cafeGold },
  stageSmall: { color: colors.radioStage.cafeGold, fontSize: 12, lineHeight: 17, fontWeight: "600", textAlign: "center", flexShrink: 1 },
  stageMetrics: { flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: 7 },
  joinedNotice: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 7, alignSelf: "center", maxWidth: "100%", borderRadius: 13, borderWidth: 1, borderColor: colors.callStageBadgeBorder, backgroundColor: colors.callHeroHaloSurface, paddingHorizontal: 12, paddingVertical: 8 },
  joinedNoticeText: { flexShrink: 1, color: colors.textPrimary, fontSize: 12, fontWeight: "800", textAlign: "center" },
  stagePill: { flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 10, paddingVertical: 5, backgroundColor: colors.radioStage.cafeSeat, borderRadius: 18 },
  hostCenter: { alignItems: "center", gap: 4 },
  hostFrame: { padding: 5, borderRadius: 55, borderWidth: 2, borderColor: colors.radioStage.cafeGold },
  hostTag: { flexDirection: "row", gap: 4, alignItems: "center", borderRadius: 16, paddingHorizontal: 10, paddingVertical: 3, backgroundColor: colors.radioStage.cafeSeat },
  hostStageName: { color: colors.white, fontSize: 20, fontWeight: "800", textAlign: "center" },
  followButton: { borderWidth: 1, borderColor: colors.radioStage.cafeGold, borderRadius: 18, paddingHorizontal: 14, minHeight: sizes.touchTarget, flexDirection: "row", alignItems: "center", gap: 6 },
  seatGrid: { width: "100%", flexDirection: "row", flexWrap: "wrap", gap: 6, justifyContent: "center" },
  seat: { minHeight: 100, alignItems: "center", justifyContent: "center", gap: 5, padding: 8, borderRadius: 16, backgroundColor: colors.radioStage.cafeSeat, borderWidth: 1, borderColor: colors.radioStage.cafeOutline },
  seatPortrait: { padding: 3, borderRadius: 31, borderWidth: 1, borderColor: colors.radioStage.cafeRose },
  emptySeat: { width: 52, height: 52, borderRadius: 26, borderWidth: 1, borderStyle: "dashed", borderColor: colors.radioStage.cafeRose, alignItems: "center", justifyContent: "center" },
  seatName: { color: colors.white, fontSize: 12, fontWeight: "700", textAlign: "center" },
  exitOverlay: { flex: 1, backgroundColor: colors.scrim, justifyContent: "center", alignItems: "center", padding: 18 },
  exitPanel: { backgroundColor: colors.white, borderRadius: 20, padding: 20, gap: 13, width: "100%", maxWidth: 420 },
  heroTop: { width: "100%", flexDirection: "row", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 10 },
  eyebrow: { flexDirection: "row", alignItems: "center", gap: 7 },
  status: { backgroundColor: colors.radioStage.cafeSeat, borderRadius: 9, paddingHorizontal: 10, paddingVertical: 6 },
  liveStatus: { backgroundColor: colors.primaryPressed },
  statusText: { fontSize: 11, letterSpacing: 0.2, color: colors.radioStage.cafeGold, fontWeight: "700" },
  liveStatusText: { color: colors.white },
  sessionCard: { borderRadius: 16, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.inputBorder, padding: 14, gap: 12 },
  sectionHeader: { flexDirection: "row", alignItems: "center", gap: 11 },
  sectionIcon: { width: 43, height: 43, borderRadius: 12, backgroundColor: colors.pinkSurfaceSoft, alignItems: "center", justifyContent: "center" },
  headerCopy: { flex: 1, minWidth: 0, gap: 4 },
  title: { color: colors.textPrimary, fontSize: 18, lineHeight: 24, fontWeight: "800" },
  body: { color: colors.textSecondary, fontSize: 13, lineHeight: 19 },
  notice: { color: colors.textSecondary, fontSize: 13, lineHeight: 19, borderRadius: 11, backgroundColor: colors.offlineSurface, padding: 12 },
  action: { minHeight: sizes.touchTarget, alignItems: "center", justifyContent: "center", flexDirection: "row", borderRadius: 12, paddingHorizontal: 14, gap: 7, backgroundColor: colors.primaryButton, maxWidth: "100%" },
  actionDanger: { backgroundColor: colors.error },
  actionOutline: { backgroundColor: colors.pinkSurfaceSoft, borderWidth: 1, borderColor: colors.pinkBorder },
  actionText: { fontWeight: "700", fontSize: 14, textAlign: "center", flexShrink: 1, lineHeight: 19 },
  pressed: { opacity: 0.65 },
  refresh: { width: sizes.touchTarget, height: sizes.touchTarget, borderRadius: 12, borderWidth: 1, borderColor: colors.inputBorder, backgroundColor: colors.white, alignItems: "center", justifyContent: "center" },
  peopleCard: { borderWidth: 1, borderColor: colors.inputBorder, borderRadius: 16, backgroundColor: colors.white, paddingHorizontal: 12, paddingVertical: 5, gap: 4 },
  personRow: { minHeight: 62, paddingVertical: 9, flexDirection: "row", alignItems: "center", gap: 10, flexWrap: "wrap", borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.divider },
  personCopy: { flexGrow: 1, flexBasis: 100, minWidth: 0, gap: 3 },
  personName: { color: colors.textPrimary, fontSize: 14, lineHeight: 20, fontWeight: "700" },
});
