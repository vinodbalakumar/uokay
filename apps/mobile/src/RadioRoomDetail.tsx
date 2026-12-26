import React from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import type { AuthSession, LiveRoomDetail, UserProfile } from "@uokay/contracts";
import { LiveMediaRoom } from "./LiveMediaRoom.native";
import { getMemberFollow,setMemberFollow } from "./services/api";
import { LocalizedPressable as Pressable, LocalizedText as Text } from "./localization";
import { ProfileAvatar } from "./ProfileAvatar";
import { RoomChat } from "./RoomChat";
import { colors, sizes } from "./theme";

type RadioRoomDetailProps = {
  session: AuthSession;
  room: LiveRoomDetail;
  actionBusy: boolean;
  refreshing: boolean;
  onJoin: () => void;
  onLeave: () => void;
  onEnd: () => void;
  onPromote: (userId: string) => void;
  onRevoke: (userId: string) => void;
  onRefresh: () => void;
  onReport: (profile: UserProfile) => void;
};

/** Radio-only presentation; all join, leave, promotion, and refresh mutations stay with App's existing callbacks. */
export function RadioRoomDetail({ session, room, actionBusy, refreshing, onJoin, onLeave, onEnd, onPromote, onRevoke, onRefresh, onReport }: RadioRoomDetailProps) {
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
  const canPromote = isHost && roomLive && room.speakers.length < 6;
  const role = isHost ? "Host" : me?.role === "SPEAKER" ? "Speaker" : me?.role === "LISTENER" ? "Listener" : "Not in this room";
  const statusLabel = roomLive ? mediaAvailable ? "LIVE" : "Audio unavailable" : "ENDED";

  return <View testID="radio-room-detail" style={styles.page}>
    <View style={styles.hero}>
      <View style={styles.heroTop}><View style={styles.eyebrow}><Ionicons name="radio-outline" color={colors.primaryPressed} size={17} /><Text style={styles.kicker}>UOkay Radio</Text></View><View style={[styles.status, roomLive && mediaAvailable && styles.liveStatus]}><Text style={[styles.statusText, roomLive && mediaAvailable && styles.liveStatusText]}>{statusLabel}</Text></View></View>
      <View style={styles.heroIdentity}>
        <View style={styles.hostAvatar}><ProfileAvatar imageUri={room.host.avatarUrl} fallbackImageUri={room.host.defaultAvatar?.assetKey} displayName={room.host.nickname} gender={room.host.gender} size={48} /></View>
        <View style={styles.identityText}>
          <Text accessibilityRole="header" translateContent={false} style={styles.heading}>{room.title}</Text>
          <Text style={styles.heroCopy}>Hosted by <Text translateContent={false} style={styles.hostName}>{room.host.nickname}</Text></Text>{!isHost?<Pressable testID="radio-host-follow" accessibilityRole="button" accessibilityLabel={follow?"Unfollow host":"Follow host"} accessibilityState={{disabled:followBusy||follow===null}} disabled={followBusy||follow===null} onPress={()=>void toggleFollow()} style={{minHeight:48,flexDirection:"row",alignItems:"center",gap:6}}><Ionicons name={follow?"checkmark-circle":"person-add-outline"} size={18} color={colors.primaryButton}/><Text style={styles.heroCopy}>{follow===null?"Checking follow…":follow?"Following":"Follow"}</Text></Pressable>:null}{followError?<Text accessibilityRole="alert" style={styles.heroCopy}>{followError}</Text>:null}
          <View style={styles.language}><Ionicons name="globe-outline" size={14} color={colors.textSecondary} /><Text translateContent={false} style={styles.heroCopy}>{room.language}</Text></View>
        </View>
      </View>
      <View style={styles.metrics}>
        <View style={styles.metric}><Text style={styles.metricValue}>{room.listenerCount}</Text><Text style={styles.heroCopy}>listeners</Text></View>
        <View style={styles.metricSeparator} />
        <View style={styles.metric}><Text style={styles.metricValue}>{room.speakers.length}</Text><Text style={styles.heroCopy}>speakers</Text></View>
        <View style={styles.metricSeparator} />
        <View style={styles.metric}><Ionicons name="headset-outline" size={20} color={colors.primaryPressed} /><Text style={styles.heroCopy}>Free audio · no gifts</Text></View>
      </View>
    </View>

    <View style={styles.sessionCard}>
      <View style={styles.sectionHeader}><View style={styles.sectionIcon}><Ionicons name="headset-outline" size={21} color={colors.primaryPressed} /></View><View style={styles.headerCopy}><Text style={styles.title}>Your role</Text><Text style={styles.body}>{role}</Text></View></View>
      {!roomLive ? <Text accessibilityLiveRegion="polite" style={styles.notice}>This room has ended. You can return to the rooms list.</Text>
        : !me && !mediaAvailable ? <Text accessibilityLiveRegion="polite" style={styles.notice}>Live audio and video are unavailable for this room.</Text>
        : !me ? <RadioAction label="Join as listener" icon="headset-outline" busy={actionBusy} onPress={onJoin} />
        : isHost ? <RadioAction label="End room" icon="stop-circle-outline" variant="danger" busy={actionBusy} onPress={onEnd} />
        : <RadioAction label="Leave room" icon="exit-outline" variant="outline" busy={actionBusy} onPress={onLeave} />}
      {roomLive && mediaAvailable && me ? <LiveMediaRoom session={session} roomId={room.id} initialMode="AUDIO" moderatedAudio /> : null}
      {roomLive && mediaAvailable && !me ? <Text style={styles.notice}>Join as a listener to connect to this live room.</Text> : null}
      {roomLive && !mediaAvailable && me ? <Text accessibilityLiveRegion="polite" style={styles.notice}>Live audio and video are unavailable for this room.</Text> : null}
    </View>

    <View style={styles.sectionHeader}>
      <View style={styles.headerCopy}><Text accessibilityRole="header" style={styles.title}>People in this room</Text><Text style={styles.body}>{room.speakers.length} <Text>speakers</Text> · {room.listenerCount} <Text>listeners</Text></Text></View>
      <Pressable accessibilityRole="button" accessibilityLabel="Refresh room" disabled={refreshing} accessibilityState={{ disabled: refreshing, busy: refreshing }} onPress={onRefresh} style={({ pressed }) => [styles.refresh, pressed && styles.pressed]}>{refreshing ? <ActivityIndicator size="small" color={colors.primaryButton} /> : <Ionicons name="refresh-outline" size={21} color={colors.textPrimary} />}</Pressable>
    </View>
    <View style={styles.peopleCard}>
      {room.participants.length === 0 ? <Text style={styles.body}>No participants are currently listed.</Text> : room.participants.map(participant => <View key={participant.user.id} style={styles.personRow}>
        <ProfileAvatar imageUri={participant.user.avatarUrl} fallbackImageUri={participant.user.defaultAvatar?.assetKey} displayName={participant.user.nickname} gender={participant.user.gender} size={42} />
        <View style={styles.personCopy}><Text translateContent={false} numberOfLines={2} style={styles.personName}>{participant.user.nickname}</Text>{participant.user.id === session.user.id ? <Text style={styles.body}>You</Text> : null}</View>
        <View style={[styles.roleBadge, participant.role === "HOST" && styles.hostBadge]}><Text style={[styles.roleText, participant.role === "HOST" && styles.hostBadgeText]}>{participant.role === "HOST" ? "Host" : participant.role === "SPEAKER" ? "Speaker" : "Listener"}</Text></View>
        {canPromote && participant.role === "LISTENER" ? <RadioAction label="Allow to speak" icon="mic-outline" variant="outline" busy={actionBusy} onPress={() => onPromote(participant.user.id)} /> : null}
        {isHost && roomLive && participant.role === "SPEAKER" && participant.user.id !== session.user.id ? <RadioAction label="Mute speaker" icon="mic-off-outline" variant="outline" busy={actionBusy} onPress={() => onRevoke(participant.user.id)} /> : null}
      </View>)}
      {isHost && roomLive && room.speakers.length >= 6 ? <Text style={styles.notice}>Speaker capacity reached (6 of 6).</Text> : null}
    </View>
    <RoomChat key={room.id} session={session} roomId={room.id} isMember={Boolean(me)} roomLive={roomLive} onReport={onReport} />
  </View>;
}

function RadioAction({ label, icon, variant = "primary", busy, onPress }: { label: string; icon: keyof typeof Ionicons.glyphMap; variant?: "primary" | "danger" | "outline"; busy: boolean; onPress: () => void }) {
  const ink = variant === "outline" ? colors.primaryPressed : colors.white;
  return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ busy, disabled: busy }} disabled={busy} onPress={onPress} style={({ pressed }) => [styles.action, variant === "danger" && styles.actionDanger, variant === "outline" && styles.actionOutline, (pressed || busy) && styles.pressed]}>{busy ? <ActivityIndicator size="small" color={ink} /> : <Ionicons name={icon} size={18} color={ink} />}<Text style={[styles.actionText, { color: ink }]}>{label}</Text></Pressable>;
}

const styles = StyleSheet.create({
  page: { gap: 10 },
  hero: { borderRadius: 16, padding: 10, backgroundColor: colors.pinkSurfaceSoft, borderColor: colors.pinkBorderSoft, borderWidth: 1, gap: 8 },
  heroTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 10 },
  eyebrow: { flexDirection: "row", alignItems: "center", gap: 7 },
  kicker: { color: colors.primaryPressed, fontSize: 13, fontWeight: "700", letterSpacing: 0.4 },
  status: { backgroundColor: colors.offlineSurface, borderRadius: 9, paddingHorizontal: 10, paddingVertical: 6 },
  liveStatus: { backgroundColor: colors.primaryPressed },
  statusText: { fontSize: 11, letterSpacing: 0.2, color: colors.textSecondary, fontWeight: "700" },
  liveStatusText: { color: colors.white },
  heroIdentity: { flexDirection: "row", alignItems: "center", gap: 13 },
  hostAvatar: { borderRadius: 36, borderWidth: 1, borderColor: colors.pinkBorder, padding: 3 },
  identityText: { flex: 1, minWidth: 0, gap: 6 },
  heading: { color: colors.textPrimary, fontSize: 23, lineHeight: 29, letterSpacing: -0.4, fontWeight: "800" },
  heroCopy: { color: colors.textSecondary, fontSize: 12, lineHeight: 18, fontWeight: "500" },
  hostName: { color: colors.textPrimary, fontWeight: "700" },
  language: { flexDirection: "row", alignItems: "center", gap: 5 },
  metrics: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 10, paddingTop: 14, borderTopWidth: 1, borderTopColor: colors.border },
  metric: { flex: 1, minWidth: 65, gap: 3 },
  metricValue: { color: colors.textPrimary, fontSize: 21, lineHeight: 26, fontWeight: "700" },
  metricSeparator: { width: 1, height: 35, backgroundColor: colors.border },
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
  roleBadge: { borderRadius: 8, paddingHorizontal: 9, paddingVertical: 5, backgroundColor: colors.offlineSurface },
  roleText: { color: colors.textSecondary, fontSize: 11, lineHeight: 16, fontWeight: "600" },
  hostBadge: { backgroundColor: colors.blueSurface },
  hostBadgeText: { color: colors.secondaryPressed },
});
