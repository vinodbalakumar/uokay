import React, { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Alert, AppState, FlatList, Image, ScrollView, StyleSheet, View } from "react-native";
import { LocalizedPressable as Pressable, LocalizedText as Text } from "./localization";
import { Ionicons } from "@expo/vector-icons";
import { fetch } from "expo/fetch";
import type { AuthSession, CallMode, FeedCard, FeedPage, UserProfile } from "@uokay/contracts";
import { colors as c } from "./theme";
import { callerAllowsCallMode } from "./caller-call-mode";
import { callMode, MomentError, momentsApi, momentsEnabled } from "./services/moments";

const flag = process.env.EXPO_PUBLIC_MOMENTS_QA;
const origin = process.env.EXPO_PUBLIC_API_URL;
export const momentsQaEnabled = momentsEnabled(__DEV__, flag, origin);

export async function canShowMoments(session: AuthSession, signal: AbortSignal) {
  if (!momentsQaEnabled || signal.aborted) return false;
  try {
    await momentsApi(__DEV__, flag, origin, session.accessToken, fetch, signal).list();
    return !signal.aborted;
  } catch {
    return false;
  }
}

export interface MomentsProps {
  session: AuthSession;
  profiles?: readonly UserProfile[];
  onCall?: (profile: UserProfile, mode: CallMode) => void;
  onBlocked: (creatorId: string) => void;
  onUnavailable: () => void;
}

type Api = ReturnType<typeof momentsApi>;
type Action = "unlock" | "report" | "block";

export function MomentsScreen(props: MomentsProps) {
  const [active, setActive] = useState(AppState.currentState === "active");
  useEffect(() => {
    const sub = AppState.addEventListener("change", state => setActive(state === "active"));
    return () => sub.remove();
  }, []);
  if (!momentsQaEnabled || !active) return null;
  return <Timeline key={props.session.user.id} {...props} />;
}

function Timeline({ session, profiles, onCall, onBlocked, onUnavailable }: MomentsProps) {
  const [revision, refresh] = useState(0);
  const [feed, setFeed] = useState<{ api: Api; page: FeedPage; session: AuthSession; signal: AbortSignal }>();
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const mutation = useRef(0);
  const unavailable = useRef(onUnavailable);
  unavailable.current = onUnavailable;

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const api = momentsApi(__DEV__, flag, origin, session.accessToken, fetch, signal);
    pending.current = false;
    setBusy(false);
    setFeed(undefined);
    setMessage("");
    let timer: ReturnType<typeof setTimeout>;
    async function load() {
      try {
        const before = mutation.current;
        const page = await api.list();
        if (signal.aborted) return;
        if (before === mutation.current) setFeed({ api, page, session, signal });
        timer = setTimeout(load, 30000);
      } catch (error) {
        if (signal.aborted) return;
        setFeed(undefined);
        if (error instanceof MomentError && error.status === 404) unavailable.current();
        else setMessage("Couldn’t load Moments. Check your connection and retry.");
      }
    }
    void load();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [session, revision]);

  const reload = () => refresh(n => n + 1);
  if (!feed || feed.session !== session) return message
    ? <View style={s.panel}><Text style={s.body}>{message}</Text><Button label="Retry" id="moments-retry" press={reload} /></View>
    : <ActivityIndicator testID="moments-loading" color={c.primaryButton} />;

  const { api, signal, page } = feed;
  function confirm(action: Action, item: FeedCard) {
    const [title, detail, accept] = {
      unlock: ["Unlock Premium Moment?", "Spend 5 UCoins on this Moment? No real money is used.", "Use 5 UCoins"],
      report: ["Report this Moment?", "This will hide the post and send it for review.", "Report"],
      block: ["Block this creator?", "Their Moments will disappear and contact will be restricted.", "Block"],
    }[action];
    Alert.alert(title, detail, [{ text: "Cancel", style: "cancel" }, {
      text: accept, style: action === "unlock" ? "default" : "destructive", onPress: async () => {
        if (signal.aborted || pending.current) return;
        pending.current = true;
        setBusy(true);
        setMessage("");
        try {
          if (action === "unlock") {
            const unlocked = await api.unlock(item);
            if (signal.aborted) return;
            mutation.current++;
            setFeed(current => current && current.api === api ? {
              ...current, page: { ...current.page, posts: current.page.posts.map(p => p.id === item.id ? unlocked : p) },
            } : current);
            return;
          }
          else if (action === "report") await api.report(item.id);
          else await api.block(item.creatorId);
          if (signal.aborted) return;
          if (action === "block") onBlocked(item.creatorId);
          reload();
        } catch (error) {
          if (signal.aborted) return;
          if (error instanceof MomentError && error.status === 404) reload();
          else Alert.alert(action === "unlock" && error instanceof MomentError && error.status === 400
            ? "Check your UCoin balance" : "Couldn’t confirm the action", "Refresh Moments before trying again.");
        } finally {
          if (!signal.aborted) { pending.current = false; setBusy(false); }
        }
      },
    }]);
  }
  function render(item: FeedCard) {
    const self = item.creatorId === session.user.id;
    const profile = profiles?.find(p => p.id === item.creatorId);
    const mode = callMode(profile);
    const callerModeEnabled = mode !== null && callerAllowsCallMode(session.user, mode);
    const story = item.kind === "STORY";
    return <View key={item.id} style={[s.card, story && s.story]} testID={"moment-" + item.kind}>
      <View style={s.row}>
        <Ionicons name={item.locked ? "lock-closed" : story ? "sparkles" : "heart"} color={c.primaryButton} size={16} />
        <Text translateContent={self || !profile?.nickname} numberOfLines={1} style={s.name}>{self ? "You" : profile?.nickname || "Creator"}</Text>
        {!self && <Pressable accessibilityRole="button" accessibilityLabel="Report or block" testID="moment-options"
          disabled={busy} hitSlop={8} onPress={() => Alert.alert("Safety", undefined, [
            { text: "Report Moment", onPress: () => confirm("report", item) },
            { text: "Block creator", onPress: () => confirm("block", item) },
            { text: "Cancel", style: "cancel" },
          ])}><Ionicons name="ellipsis-horizontal" size={23} color={c.textPrimary} /></Pressable>}
      </View>
      <MomentMedia key={item.id + item.locked} api={api} item={item} />
      <Text style={s.badge}>{story ? "Free story · 24h" : item.kind === "FREE" ? "Free Moment"
        : item.locked ? "Premium Moment · Preview" : "Premium Moment · Unlocked"}</Text>
      {item.locked && <Button id="moment-unlock" label="Unlock for 5 UCoins" disabled={busy} press={() => confirm("unlock", item)} />}
      {!story && !self && profile && mode && onCall && <Button id="moment-call" disabled={busy || !callerModeEnabled}
        label={callerModeEnabled ? mode === "AUDIO" ? "Audio call" : "Video call" : mode === "AUDIO" ? "Audio off in your settings" : "Video off in your settings"} press={() => onCall(profile, mode)} />}
    </View>;
  }
  return <FlatList testID="moments-feed" data={page.posts} contentContainerStyle={s.list}
    keyExtractor={p => p.id} renderItem={({ item }) => render(item)} onRefresh={reload} refreshing={busy}
    ListHeaderComponent={<View style={s.section}>
      <Text style={s.heading}>Live Vibes</Text>
      <Text style={s.body}>Free stories · 24 hours</Text>
      {page.stories.length ? <ScrollView horizontal showsHorizontalScrollIndicator={false}
        contentContainerStyle={s.strip}>{page.stories.map(render)}</ScrollView> : <Text style={s.empty}>No stories right now</Text>}
      <Text style={s.heading}>Moments</Text>
      <Text style={s.body}>UCoins used here have no cash value</Text>
    </View>}
    ListEmptyComponent={<Text testID="moments-empty" style={s.empty}>No Moments yet. Pull down to refresh.</Text>} />;
}

export function MomentMedia({ api, item }: { api: Api; item: FeedCard }) {
  const [uri, setUri] = useState<string>();
  const [attempt, retry] = useState(0);
  const [failed, fail] = useState(false);
  useEffect(() => {
    let live = true;
    fail(false);
    api.media(item).then(value => { if (live) setUri(value); }).catch(() => {
      if (live) { setUri(undefined); fail(true); }
    });
    return () => { live = false; };
  }, [api, item, attempt]);
  if (failed) return <Button id="moment-media-retry" label="Media unavailable · Retry" press={() => retry(n => n + 1)} />;
  return uri ? <Image source={{ uri }} style={s.media} testID={item.locked ? "moment-preview" : "moment-full"}
    accessibilityLabel={item.locked ? "Premium preview" : "Moment"} onError={() => { setUri(undefined); fail(true); }} />
    : <ActivityIndicator style={s.media} color={c.primaryButton} />;
}

function Button({ label, id, press, disabled }: { label: string; id: string; press: () => void; disabled?: boolean }) {
  return <Pressable testID={id} accessibilityRole="button" onPress={press} disabled={disabled}
    style={({ pressed }) => [s.button, (pressed || disabled) && { opacity: 0.65 }]}><Text style={s.action}>{label}</Text></Pressable>;
}

const s = StyleSheet.create({
  list: { padding: 16, paddingBottom: 96, gap: 16, backgroundColor: c.background },
  panel: { padding: 24, gap: 16 },
  heading: { fontSize: 25, fontWeight: "900", letterSpacing: -0.7, color: c.textPrimary },
  section: { gap: 7 },
  body: { fontSize: 14, color: c.textSecondary },
  empty: { padding: 20, marginVertical: 10, borderRadius: 18, backgroundColor: c.lavenderSurface, color: c.textPrimary },
  strip: { gap: 12, paddingVertical: 10 },
  card: { padding: 12, gap: 11, backgroundColor: c.white, borderRadius: 24, borderColor: c.border, borderWidth: 1 },
  story: { width: 166, borderColor: c.pinkBorder, backgroundColor: c.pinkSurfaceSoft },
  row: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 32 },
  name: { fontWeight: "700", fontSize: 15, flex: 1, color: c.textPrimary },
  media: { width: "100%", aspectRatio: 1, borderRadius: 16, backgroundColor: c.lavenderSurface },
  badge: { fontWeight: "700", fontSize: 13, color: c.primaryButton },
  button: { borderRadius: 24, minHeight: 46, justifyContent: "center", paddingHorizontal: 12, backgroundColor: c.primaryButton },
  action: { textAlign: "center", fontWeight: "700", color: c.white },
});
