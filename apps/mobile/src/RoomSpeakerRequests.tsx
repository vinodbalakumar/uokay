import { Ionicons } from "@expo/vector-icons";
import type { AuthSession, RoomSpeakerRequest } from "@uokay/contracts";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";
import { LocalizedPressable as Pressable, LocalizedText as Text } from "./localization";
import { acceptRoomSpeakerRequest, ApiRequestError, cancelRoomSpeakerRequest, declineRoomSpeakerRequest, getMyRoomSpeakerRequest, getRoomSpeakerRequests, requestRoomSpeaker } from "./services/api";
import { colors } from "./theme";

export function RoomSpeakerRequests({ session, roomId, isHost, isListener, roomLive, speakerCount, onRoomChange }: { session: AuthSession; roomId: string; isHost: boolean; isListener: boolean; roomLive: boolean; speakerCount: number; onRoomChange: () => void }) {
  const [requests, setRequests] = useState<RoomSpeakerRequest[]>([]);
  const [mine, setMine] = useState<RoomSpeakerRequest | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState("");
  const fetching = useRef(false);

  const refresh = useCallback(async () => {
    if (fetching.current || !roomLive || (!isHost && !isListener)) return;
    fetching.current = true;
    try {
      if (isHost) setRequests(await getRoomSpeakerRequests(session, roomId));
      else setMine(await getMyRoomSpeakerRequest(session, roomId));
      setError("");
    } catch (cause) {
      setError(cause instanceof ApiRequestError ? cause.message : "Could not refresh speaking requests.");
    } finally {
      fetching.current = false;
      setLoading(false);
    }
  }, [session, roomId, roomLive, isHost, isListener]);

  useEffect(() => {
    if (!roomLive || (!isHost && !isListener)) return;
    setLoading(true);
    void refresh();
    const timer = setInterval(() => void refresh(), 4000);
    return () => clearInterval(timer);
  }, [refresh, roomLive, isHost, isListener]);

  async function perform(id: string, operation: () => Promise<RoomSpeakerRequest>) {
    setBusyId(id);
    setError("");
    try {
      const result = await operation();
      if (isHost) setRequests((current) => current.filter((item) => item.id !== result.id));
      else setMine(result);
      onRoomChange();
      void refresh();
    } catch (cause) {
      setError(cause instanceof ApiRequestError ? cause.message : "The speaking request could not be updated.");
      void refresh();
    } finally {
      setBusyId("");
    }
  }

  if (!roomLive || (!isHost && !isListener)) return null;
  return <View style={styles.card}>
    <View style={styles.header}><View style={styles.icon}><Ionicons name="mic-outline" size={19} color={colors.primaryButton} /></View><View style={{ flex: 1 }}><Text style={styles.title}>{isHost ? "Speaking requests" : "Take the mic"}</Text><Text style={styles.caption}>LOCAL ROOM · Host approval required</Text></View>{loading ? <ActivityIndicator color={colors.primaryButton} size="small" /> : null}</View>
    {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
    {isHost ? requests.length === 0 ? <Text style={styles.empty}>No listeners are waiting to speak.</Text> : requests.map((item) => <View key={item.id} style={styles.row}><View style={{ flex: 1 }}><Text style={styles.name}>{item.requester.nickname}</Text><Text style={styles.caption}>Requested {new Date(item.createdAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}</Text></View><Pressable accessibilityRole="button" accessibilityLabel={`Approve ${item.requester.nickname} to speak`} accessibilityState={{ disabled: Boolean(busyId) }} disabled={Boolean(busyId)} onPress={() => void perform(item.id, () => acceptRoomSpeakerRequest(session, roomId, item.id))} style={[styles.accept, busyId === item.id && styles.dim]}><Ionicons name="checkmark" size={17} color={colors.white} /></Pressable><Pressable accessibilityRole="button" accessibilityLabel={`Decline ${item.requester.nickname}'s speaking request`} accessibilityState={{ disabled: Boolean(busyId) }} disabled={Boolean(busyId)} onPress={() => void perform(item.id, () => declineRoomSpeakerRequest(session, roomId, item.id))} style={[styles.decline, busyId === item.id && styles.dim]}><Ionicons name="close" size={17} color={colors.error} /></Pressable></View>) : mine?.status === "PENDING" ? <View style={styles.row}><Text style={[styles.empty, { flex: 1 }]}>Your request is waiting for the host.</Text><Pressable accessibilityRole="button" accessibilityState={{ disabled: Boolean(busyId) }} disabled={Boolean(busyId)} onPress={() => void perform("mine", () => cancelRoomSpeakerRequest(session, roomId))} style={styles.cancel}><Text style={styles.cancelText}>Cancel</Text></Pressable></View> : mine?.status === "ACCEPTED" ? <Text style={styles.empty}>The host approved you as a speaker. In local mode, your microphone remains off.</Text> : mine?.status === "DECLINED" ? <View style={styles.row}><Text style={[styles.empty, { flex: 1 }]}>The host declined this request.</Text><Action label="Request again" disabled={Boolean(busyId)} onPress={() => void perform("mine", () => requestRoomSpeaker(session, roomId))} /></View> : mine?.status === "CANCELLED" ? <View style={styles.row}><Text style={[styles.empty, { flex: 1 }]}>Your previous request was cancelled.</Text><Action label="Request again" disabled={Boolean(busyId)} onPress={() => void perform("mine", () => requestRoomSpeaker(session, roomId))} /></View> : <View style={styles.row}><Text style={[styles.empty, { flex: 1 }]}>Ask the host to invite you on stage. Your microphone stays off in local mode.</Text><Action label="Request to speak" disabled={Boolean(busyId)} onPress={() => void perform("mine", () => requestRoomSpeaker(session, roomId))} /></View>}
    {isHost && speakerCount >= 6 ? <Text style={styles.caption}>Speaker capacity reached (6 of 6). Requests cannot be approved until a spot opens.</Text> : null}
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
  accept: { width: 35, height: 35, borderRadius: 12, backgroundColor: colors.primaryButton, alignItems: "center", justifyContent: "center" },
  decline: { width: 35, height: 35, borderRadius: 12, backgroundColor: colors.errorSurface, alignItems: "center", justifyContent: "center" },
  cancel: { paddingHorizontal: 11, paddingVertical: 8, borderWidth: 1, borderColor: colors.border, borderRadius: 10 },
  cancelText: { color: colors.textSecondary, fontSize: 11, fontWeight: "700" },
  action: { paddingHorizontal: 12, paddingVertical: 10, borderRadius: 11, backgroundColor: colors.primary },
  actionText: { color: colors.textPrimary, fontSize: 11, fontWeight: "800" },
  dim: { opacity: 0.45 },
});
