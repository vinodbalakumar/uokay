import { Ionicons } from "@expo/vector-icons";
import type { AuthSession, RoomSpeakerRequest } from "@uokay/contracts";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";
import { LocalizedPressable as Pressable, LocalizedText as Text } from "./localization";
import { acceptRoomSpeakerRequest, ApiRequestError, cancelRoomSpeakerRequest, declineRoomSpeakerRequest, getMyRoomSpeakerRequest, getRoomSpeakerRequests, requestRoomSpeaker } from "./services/api";
import { colors } from "./theme";
import { newPendingRoomRequestCount } from "./room-pending-notice";

export function RoomSpeakerRequests({ session, roomId, isHost, isListener, roomLive, speakerCount, maxSpeakers = 6, radio = false, waitlist = false, mediaReady = radio, onRoomChange }: { session: AuthSession; roomId: string; isHost: boolean; isListener: boolean; roomLive: boolean; speakerCount: number; maxSpeakers?: number; radio?: boolean; waitlist?: boolean; mediaReady?:boolean; onRoomChange: () => void }) {
  const [requests, setRequests] = useState<RoomSpeakerRequest[]>([]);
  const [mine, setMine] = useState<RoomSpeakerRequest | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState("");
  const fetching = useRef(false);
  const mutation = useRef(false);
  const readGeneration=useRef(0);
  const previousPending=useRef<Set<string>|null>(null);
  const noticeTimer=useRef<ReturnType<typeof setTimeout>|null>(null);
  const [notice,setNotice]=useState("");
  useEffect(()=>()=>{if(noticeTimer.current)clearTimeout(noticeTimer.current)},[]);

  const refresh = useCallback(async () => {
    if (fetching.current || mutation.current || !roomLive || (!isHost && !isListener)) return;
    fetching.current = true;
    const generation=++readGeneration.current;
    try {
      if (isHost) {const rows=await getRoomSpeakerRequests(session, roomId);if(generation===readGeneration.current){const previous=previousPending.current;const added=newPendingRoomRequestCount(previous,rows);if(added){const message=`${added} new speaking ${added===1?"request":"requests"}`;setNotice(message);if(noticeTimer.current)clearTimeout(noticeTimer.current);noticeTimer.current=setTimeout(()=>setNotice(current=>current===message?"":current),3500);}previousPending.current=new Set(rows.filter(row=>row.status==="PENDING").map(row=>row.id));setRequests(rows);}}
      else {const row=await getMyRoomSpeakerRequest(session, roomId);if(generation===readGeneration.current)setMine(row);}
      if(generation===readGeneration.current)setError("");
    } catch (cause) {
      if(generation===readGeneration.current)setError(cause instanceof ApiRequestError ? cause.message : "Could not refresh speaking requests.");
    } finally {
      fetching.current = false;
      setLoading(false);
    }
  }, [session, roomId, roomLive, isHost, isListener]);

  useEffect(() => {
    if (!roomLive || (!isHost && !isListener)) return;
    previousPending.current=null;setNotice("");if(noticeTimer.current)clearTimeout(noticeTimer.current);
    setLoading(true);
    void refresh();
    const timer = setInterval(() => void refresh(), 4000);
    return () => clearInterval(timer);
  }, [refresh, roomLive, isHost, isListener]);

  async function perform(id: string, operation: () => Promise<RoomSpeakerRequest>) {
    if (mutation.current) return;
    mutation.current = true;
    ++readGeneration.current;
    setBusyId(id);
    setError("");
    try {
      const result = await operation();
      if (isHost) setRequests((current) => current.filter((item) => item.id !== result.id));
      else setMine(result);
      onRoomChange();
    } catch (cause) {
      setError(cause instanceof ApiRequestError ? cause.message : "The speaking request could not be updated.");
    } finally {
      mutation.current = false;
      setBusyId("");
      void refresh();
    }
  }

  if (!roomLive || (!isHost && !isListener)) return null;
  return <View style={styles.card}>
    <View style={styles.header}><View style={styles.icon}><Ionicons name="mic-outline" size={19} color={colors.primaryButton} /></View><View style={{ flex: 1 }}><Text style={styles.title}>{isHost ? radio || waitlist ? "Speaker waitlist" : "Speaking requests" : radio || waitlist ? "Join waitlist" : "Take the mic"}</Text><Text style={styles.caption}>Host approval required</Text></View>{loading ? <ActivityIndicator color={colors.primaryButton} size="small" /> : null}</View>
    {notice ? <Text accessibilityLiveRegion="polite" style={styles.notice}>{notice}</Text> : null}
    {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
    {isHost ? requests.length === 0 ? <Text style={styles.empty}>No listeners are waiting to speak.</Text> : requests.map((item) => <View key={item.id} style={styles.row}><View style={{ flex: 1 }}><Text translateContent={false} style={styles.name}>{item.requester.nickname}</Text><Text style={styles.caption}>Requested {new Date(item.createdAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}</Text></View><Pressable accessibilityRole="button" accessibilityLabel={`Approve ${item.requester.nickname} to speak`} accessibilityState={{ disabled: Boolean(busyId) || speakerCount >= maxSpeakers }} disabled={Boolean(busyId) || speakerCount >= maxSpeakers} onPress={() => void perform(item.id, () => acceptRoomSpeakerRequest(session, roomId, item.id))} style={[styles.accept, busyId === item.id && styles.dim]}><Ionicons name="checkmark" size={17} color={colors.white} /></Pressable><Pressable accessibilityRole="button" accessibilityLabel={`Decline ${item.requester.nickname}'s speaking request`} accessibilityState={{ disabled: Boolean(busyId) }} disabled={Boolean(busyId)} onPress={() => void perform(item.id, () => declineRoomSpeakerRequest(session, roomId, item.id))} style={[styles.decline, busyId === item.id && styles.dim]}><Ionicons name="close" size={17} color={colors.error} /></Pressable></View>) : mine?.status === "PENDING" ? <View style={styles.row}><Text style={[styles.empty, { flex: 1 }]}>Your request is waiting for the host.</Text><Pressable accessibilityRole="button" accessibilityState={{ disabled: Boolean(busyId) }} disabled={Boolean(busyId)} onPress={() => void perform("mine", () => cancelRoomSpeakerRequest(session, roomId))} style={styles.cancel}><Text style={styles.cancelText}>Cancel</Text></Pressable></View> : mine?.status === "ACCEPTED" ? <Text style={styles.empty}>{mediaReady?"The host approved you as a speaker. Enable your microphone only when you are ready.":"The host approved you as a speaker. Audio is unavailable in this room."}</Text> : mine?.status === "DECLINED" ? <View style={styles.row}><Text style={[styles.empty, { flex: 1 }]}>The host declined this request.</Text><Action label="Request again" disabled={Boolean(busyId)} onPress={() => void perform("mine", () => requestRoomSpeaker(session, roomId))} /></View> : mine?.status === "CANCELLED" ? <View style={styles.row}><Text style={[styles.empty, { flex: 1 }]}>Your previous request was cancelled.</Text><Action label="Request again" disabled={Boolean(busyId)} onPress={() => void perform("mine", () => requestRoomSpeaker(session, roomId))} /></View> : <View style={styles.row}><Text style={[styles.empty, { flex: 1 }]}>{mediaReady?"Ask the host to invite you on stage. Your microphone stays off until you enable it.":"Ask the host to invite you on stage. Audio is unavailable in this room."}</Text><Action label={radio || waitlist ? "Join waitlist" : "Request to speak"} disabled={Boolean(busyId)} onPress={() => void perform("mine", () => requestRoomSpeaker(session, roomId))} /></View>}
    {isHost && speakerCount >= maxSpeakers ? <Text style={styles.caption}>Speaker capacity reached ({maxSpeakers} of {maxSpeakers}). Requests cannot be approved until a spot opens.</Text> : null}
  </View>;
}

function Action({ label, disabled, onPress }: { label: string; disabled: boolean; onPress: () => void }) {
  return <Pressable accessibilityRole="button" accessibilityState={{ disabled }} disabled={disabled} onPress={onPress} style={[styles.action, disabled && styles.dim]}><Text style={styles.actionText}>{label}</Text></Pressable>;
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: 18, padding: 14, gap: 10 },
  header: { flexDirection: "row", alignItems: "center", gap: 9 },
  icon: { width: 35, height: 35, borderRadius: 12, backgroundColor: colors.pinkSurface, alignItems: "center", justifyContent: "center" },
  title: { color: colors.textPrimary, fontSize: 15, fontWeight: "800" },
  caption: { color: colors.textMuted, fontSize: 10, marginTop: 3 },
  row: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 40 },
  name: { color: colors.textPrimary, fontSize: 12, fontWeight: "800" },
  empty: { color: colors.textMuted, fontSize: 11, lineHeight: 17 },
  error: { color: colors.error, fontSize: 11 },
  notice: { color: colors.secondaryPressed, fontSize: 12, fontWeight: "800", backgroundColor: colors.blueSurface, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 7 },
  accept: { width: 48, height: 48, borderRadius: 12, backgroundColor: colors.primaryButton, alignItems: "center", justifyContent: "center" },
  decline: { width: 48, height: 48, borderRadius: 12, backgroundColor: colors.errorSurface, alignItems: "center", justifyContent: "center" },
  cancel: { minHeight: 48, justifyContent: "center", paddingHorizontal: 11, paddingVertical: 8, borderWidth: 1, borderColor: colors.border, borderRadius: 10 },
  cancelText: { color: colors.textSecondary, fontSize: 11, fontWeight: "700" },
  action: { minHeight: 48, justifyContent: "center", paddingHorizontal: 12, paddingVertical: 10, borderRadius: 11, backgroundColor: colors.primary },
  actionText: { color: colors.textPrimary, fontSize: 11, fontWeight: "800" },
  dim: { opacity: 0.45 },
});
