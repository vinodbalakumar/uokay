import { Ionicons } from "@expo/vector-icons";
import type { AuthSession, RoomMessage as RoomMessageView, UserProfile } from "@uokay/contracts";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, View } from "react-native";
import { LocalizedPressable as Pressable, LocalizedText as Text, LocalizedTextInput as TextInput } from "./localization";
import { ApiRequestError, getRoomMessages, sendRoomMessage } from "./services/api";
import { colors } from "./theme";

export function RoomChat({ session, roomId, isMember, roomLive, onReport }: { session: AuthSession; roomId: string; isMember: boolean; roomLive: boolean; onReport: (profile: UserProfile) => void }) {
  const [messages, setMessages] = useState<RoomMessageView[]>([]);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const busy = useRef(false);

  const refresh = useCallback(async (initial = false) => {
    if (!isMember || busy.current) return;
    busy.current = true;
    if (initial) setLoading(true);
    try {
      setMessages(await getRoomMessages(session, roomId));
      setError("");
    } catch (cause) {
      setError(cause instanceof ApiRequestError ? cause.message : "Could not load room chat.");
    } finally {
      busy.current = false;
      setLoading(false);
    }
  }, [session, roomId, isMember]);

  useEffect(() => { void refresh(true); }, [refresh]);
  useEffect(() => {
    if (!isMember || !roomLive) return;
    const timer = setInterval(() => void refresh(), 3000);
    return () => clearInterval(timer);
  }, [isMember, roomLive, refresh]);

  const submit = async () => {
    const body = draft.trim();
    if (!body || sending || !isMember || !roomLive) return;
    setSending(true);
    setError("");
    try {
      const created = await sendRoomMessage(session, roomId, body);
      setMessages((current) => [...current.filter((message) => message.id !== created.id), created].slice(-50));
      setDraft("");
    } catch (cause) {
      setError(cause instanceof ApiRequestError ? cause.message : "Could not send this room message.");
    } finally {
      setSending(false);
    }
  };

  return <View style={styles.card}>
    <View style={styles.header}><View style={styles.icon}><Ionicons name="chatbubbles-outline" size={20} color={colors.primaryButton} /></View><View style={{ flex: 1 }}><Text style={styles.title}>Room chat</Text><Text style={styles.subtitle}>Messages are visible to current room members.</Text></View><Text style={styles.local}>LOCAL</Text></View>
    {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
    {!roomLive ? <Text style={styles.empty}>This room has ended. Chat is unavailable.</Text> : !isMember ? <Text style={styles.empty}>Join the room to read or send messages.</Text> : loading ? <View style={styles.loading}><ActivityIndicator color={colors.primaryButton} /><Text style={styles.empty}>Loading chat…</Text></View> : <ScrollView style={styles.list} contentContainerStyle={styles.listContent}>
      {messages.length === 0 ? <Text style={styles.empty}>No messages yet. Say hello to the room.</Text> : messages.map((message) => {
        const mine = message.sender.id === session.user.id;
        return <View key={message.id} style={[styles.message, mine && styles.mine]}>
          <View style={styles.messageTop}><Text translateContent={mine} style={styles.sender}>{mine ? "You" : message.sender.nickname}</Text>{!mine ? <Pressable accessibilityRole="button" accessibilityLabel={`Report ${message.sender.nickname}`} onPress={() => onReport(message.sender)} hitSlop={8}><Ionicons name="flag-outline" size={15} color={colors.error} /></Pressable> : null}</View>
          <Text translateContent={false} style={styles.body}>{message.body}</Text>
          <Text style={styles.time}>{new Date(message.createdAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}</Text>
        </View>;
      })}
    </ScrollView>}
    {isMember && roomLive ? <View style={styles.composer}><TextInput accessibilityLabel="Room message" value={draft} onChangeText={setDraft} placeholder="Write a room message…" placeholderTextColor={colors.textMuted} maxLength={1000} multiline style={styles.input} editable={!sending} onSubmitEditing={() => void submit()} /><Pressable accessibilityRole="button" accessibilityLabel="Send room message" accessibilityState={{ disabled: !draft.trim() || sending }} disabled={!draft.trim() || sending} onPress={() => void submit()} style={[styles.send, (!draft.trim() || sending) && styles.sendDisabled]}>{sending ? <ActivityIndicator color={colors.white} size="small" /> : <Ionicons name="send" size={17} color={colors.white} />}</Pressable></View> : <Text style={styles.empty}>{roomLive ? "Join the room to chat." : "This room has ended. Chat is read-only."}</Text>}
  </View>;
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: 18, padding: 14, gap: 11 },
  header: { flexDirection: "row", alignItems: "center", gap: 10 },
  icon: { width: 36, height: 36, borderRadius: 12, backgroundColor: colors.pinkSurface, alignItems: "center", justifyContent: "center" },
  title: { color: colors.textPrimary, fontSize: 16, fontWeight: "800" },
  subtitle: { color: colors.textMuted, fontSize: 10, marginTop: 2 },
  local: { color: colors.primaryButton, backgroundColor: colors.pinkSurface, borderRadius: 30, overflow: "hidden", paddingHorizontal: 8, paddingVertical: 5, fontSize: 9, fontWeight: "900" },
  list: { height: 250, borderTopWidth: 1, borderBottomWidth: 1, borderColor: colors.border },
  listContent: { paddingVertical: 10, gap: 9 },
  message: { alignSelf: "flex-start", maxWidth: "90%", backgroundColor: colors.background, borderRadius: 12, padding: 9, gap: 4 },
  mine: { alignSelf: "flex-end", backgroundColor: colors.pinkSurface },
  messageTop: { flexDirection: "row", alignItems: "center", gap: 10 },
  sender: { color: colors.primaryButton, fontSize: 11, fontWeight: "800" },
  body: { color: colors.textPrimary, fontSize: 13, lineHeight: 18 },
  time: { alignSelf: "flex-end", color: colors.textMuted, fontSize: 9 },
  empty: { color: colors.textMuted, fontSize: 11, lineHeight: 17, paddingVertical: 8 },
  loading: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 60 },
  error: { color: colors.error, fontSize: 11 },
  composer: { flexDirection: "row", alignItems: "flex-end", gap: 8 },
  input: { flex: 1, minHeight: 44, maxHeight: 100, borderRadius: 13, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.white, color: colors.textPrimary, paddingHorizontal: 12, paddingVertical: 10, fontSize: 13 },
  send: { width: 43, height: 43, borderRadius: 14, backgroundColor: colors.primaryButton, alignItems: "center", justifyContent: "center" },
  sendDisabled: { opacity: 0.45 },
});
