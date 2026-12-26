import React, { useEffect, useRef, useState } from "react";
import { Platform, Switch, Text, View } from "react-native";
import * as Notifications from "expo-notifications";
import * as SecureStore from "expo-secure-store";
import type { AuthSession } from "@uokay/contracts";
import { createForegroundNotificationHandler, opensFavouriteNotification, QUIET_FOREGROUND_BEHAVIOR } from "./foreground-notification-policy";
import { nativeNotificationPermissionDecision } from "./native-notification-permission";
import { registerNativePushDevice, unregisterNativePushDevice } from "./services/api";
import { authorizedNativePushEvents, createNotificationResponseGate, incomingCallNotificationId } from "./incoming-call-push-policy";
import { colors } from "./theme";

const PERMISSION_PROMPTED_KEY = "uokay.native-push-permission-prompted";
// Default OFF until controlled native/backend delivery is proven.
const INCOMING_CALL_PUSH_QA = process.env.EXPO_PUBLIC_INCOMING_CALL_PUSH_QA === "true";
const incomingChoiceKey = (userId: string) => "uokay.incoming-call-push." + userId;
async function readIncomingChoice(session: AuthSession): Promise<boolean> {
  return INCOMING_CALL_PUSH_QA && (await SecureStore.getItemAsync(incomingChoiceKey(session.user.id))) === "yes";
}
async function revokeIncomingChoice(session: AuthSession, favourite: boolean): Promise<void> {
  if (favourite) {
    const token = await Notifications.getDevicePushTokenAsync();
    await registerToken(session, token.data, true, false);
  } else await unregisterNativePushDevice(session);
  await SecureStore.deleteItemAsync(incomingChoiceKey(session.user.id));
}

// Fail closed before a signed-in component mounts (no automatic presentation).
const quietHandler = { handleNotification: async () => QUIET_FOREGROUND_BEHAVIOR };
if (Platform.OS === "ios" || Platform.OS === "android") Notifications.setNotificationHandler(quietHandler);

export type FavouritePushEnableResult = "registered" | "permission-denied" | "native-unavailable";

function providerForCurrentPlatform() {
  if (Platform.OS === "ios") return "APNS" as const;
  if (Platform.OS === "android") return "FCM" as const;
  return null;
}

function environmentForCurrentBuild() {
  return __DEV__ ? "DEVELOPMENT" as const : "PRODUCTION" as const;
}

async function requestPermissionAfterUserChoice(): Promise<boolean> {
  const current = await Notifications.getPermissionsAsync();
  const prompted = (await SecureStore.getItemAsync(PERMISSION_PROMPTED_KEY)) === "yes";
  const decision = nativeNotificationPermissionDecision({ granted: current.granted, canAskAgain: current.canAskAgain, promptedOnThisInstall: prompted });
  if (decision === "ready") return true;
  if (decision === "blocked") return false;
  // Persist before the native call so an interrupted or denied prompt is never repeated automatically.
  await SecureStore.setItemAsync(PERMISSION_PROMPTED_KEY, "yes");
  return (await Notifications.requestPermissionsAsync()).granted;
}

async function registerToken(session: AuthSession, token: string, favourite: boolean, incoming: boolean) {
  const provider = providerForCurrentPlatform();
  if (!provider) return;
  return registerNativePushDevice(session, {
    provider,
    environment: environmentForCurrentBuild(),
    token,
    authorizedEvents: authorizedNativePushEvents(favourite, incoming),
  });
}

export async function enableFavouriteOnlinePush(session: AuthSession): Promise<FavouritePushEnableResult> {
  const provider = providerForCurrentPlatform();
  if (!provider) return "native-unavailable";
  try {
    if (!(await requestPermissionAfterUserChoice())) return "permission-denied";
    if (Platform.OS === "android") {
      await Notifications.setNotificationChannelAsync("default", {
        name: "UOkay notifications",
        importance: Notifications.AndroidImportance.DEFAULT,
      });
    }
    const token = await Notifications.getDevicePushTokenAsync();
    await registerToken(session, token.data, true, await readIncomingChoice(session));
    return "registered";
  } catch {
    // Missing native APNs/FCM project configuration and network errors are a safe no-op.
    return "native-unavailable";
  }
}

async function syncGrantedToken(session: AuthSession, favourite: boolean): Promise<void> {
  const provider = providerForCurrentPlatform();
  if (!provider) return;
  try {
    if (INCOMING_CALL_PUSH_QA && (await SecureStore.getItemAsync(incomingChoiceKey(session.user.id))) === "revoking") {
      await revokeIncomingChoice(session, favourite);
      return;
    }
    const incoming = await readIncomingChoice(session);
    if (!favourite && !incoming) return;
    if (!(await Notifications.getPermissionsAsync()).granted) return;
    const token = await Notifications.getDevicePushTokenAsync();
    await registerToken(session, token.data, favourite, incoming);
  } catch {
    // The inbox remains usable when native delivery is unavailable.
  }
}

export function NativePushRegistration({ session, favouriteAlertsEnabled, onOpenFavourites, onOpenIncomingCall }: {
  session: AuthSession | null;
  favouriteAlertsEnabled: boolean;
  onOpenFavourites: () => void;
  onOpenIncomingCall: (id: string, userId: string) => void;
}) {
  const responseGate=useRef(createNotificationResponseGate()).current;
  const foregroundState = useRef({ userId: session?.user.id ?? null, favouriteAlertsEnabled });
  foregroundState.current = { userId: session?.user.id ?? null, favouriteAlertsEnabled };
  useEffect(() => {
    if (Platform.OS !== "ios" && Platform.OS !== "android") return;
    let active = true;
    const handleNotification = createForegroundNotificationHandler(() => active ? foregroundState.current : { userId: null, favouriteAlertsEnabled: false }, () => Notifications.getPermissionsAsync());
    Notifications.setNotificationHandler({ handleNotification });
    return () => { active = false; Notifications.setNotificationHandler(quietHandler); };
  }, []);

  useEffect(() => {
    if (!session || (!favouriteAlertsEnabled && !INCOMING_CALL_PUSH_QA)) return;
    void syncGrantedToken(session, favouriteAlertsEnabled);
    const tokenSubscription = Notifications.addPushTokenListener(() => {
      void syncGrantedToken(session, favouriteAlertsEnabled);
    });
    return () => tokenSubscription.remove();
  }, [session, favouriteAlertsEnabled]);

  useEffect(() => {
    const ticket=responseGate.enter(session?.user.id??null);
    // Do not clear a legitimate initial cold-start tap before session restore.
    if(ticket.clearStored)void Notifications.clearLastNotificationResponseAsync().catch(()=>undefined);
    if(!session)return()=>responseGate.leave(ticket);
    const isCurrent=()=>responseGate.current(ticket)&&foregroundState.current.userId===session.user.id;
    const open = (response: Notifications.NotificationResponse | null) => {
      if (!response || !isCurrent() || response.actionIdentifier!==Notifications.DEFAULT_ACTION_IDENTIFIER) return;
      if(!responseGate.claim(ticket,response.notification.request.identifier))return;
      if (favouriteAlertsEnabled && foregroundState.current.favouriteAlertsEnabled && opensFavouriteNotification(response.notification)) onOpenFavourites();
      const id = incomingCallNotificationId(response.notification);
      if (id && INCOMING_CALL_PUSH_QA) {
        const requestedUserId = session.user.id;
        void readIncomingChoice(session).then(allowed => {
          if (allowed && isCurrent()) onOpenIncomingCall(id, requestedUserId);
        }).catch(() => undefined);
      }
      if(isCurrent())void Notifications.clearLastNotificationResponseAsync().catch(() => undefined);
    };
    const subscription = Notifications.addNotificationResponseReceivedListener(open);
    if(ticket.readStored)void Notifications.getLastNotificationResponseAsync().then(open).catch(() => undefined);
    return () => {responseGate.leave(ticket);subscription.remove();};
  }, [session, favouriteAlertsEnabled, onOpenFavourites, onOpenIncomingCall,responseGate]);

  return null;
}

export async function disableFavouriteOnlinePush(session: AuthSession): Promise<void> {
  // Disabling favourite alerts must not unregister independently authorized incoming calls.
  try {
    if (await readIncomingChoice(session)) {
      const token = await Notifications.getDevicePushTokenAsync();
      await registerToken(session, token.data, false, true);
    } else await unregisterNativePushDevice(session);
  } catch { /* backend favourite preference independently suppresses those alerts */ }
}

/** Compact explicit opt-in inside the existing notification settings; never prompts on startup. */
export function IncomingCallPushControl({ session, favouriteAlertsEnabled }: { session: AuthSession; favouriteAlertsEnabled: boolean }) {
  const [enabled, setEnabled] = useState(false);
  const [busy, setBusy] = useState(true);
  const [notice, setNotice] = useState("");
  const [revoking, setRevoking] = useState(false);
  const account = useRef(session.user.id);
  account.current = session.user.id;
  useEffect(() => {
    let active = true;
    setBusy(true);
    void SecureStore.getItemAsync(incomingChoiceKey(session.user.id)).then(value => { if (active) { setEnabled(value === "yes" || value === "revoking"); setRevoking(value === "revoking"); } })
      .catch(() => { if (active) setEnabled(false); })
      .finally(() => { if (active) setBusy(false); });
    return () => { active = false; };
  }, [session.user.id]);
  if (!INCOMING_CALL_PUSH_QA || !providerForCurrentPlatform()) return null;
  const change = async (next: boolean) => {
    if (busy) return;
    const userId = session.user.id;
    setBusy(true); setNotice("");
    try {
      if (next) {
        if (Platform.OS === "android") await Notifications.setNotificationChannelAsync("uokay-incoming-calls", { name: "Incoming calls", importance: Notifications.AndroidImportance.HIGH });
        if (!(await requestPermissionAfterUserChoice())) { setNotice("Allow notifications in device Settings."); return; }
        const token = await Notifications.getDevicePushTokenAsync();
        await SecureStore.setItemAsync(incomingChoiceKey(userId), "yes");
        try { await registerToken(session, token.data, favouriteAlertsEnabled, true); } catch (error) { await SecureStore.setItemAsync(incomingChoiceKey(userId), "revoking"); if (account.current === userId) { setEnabled(true); setRevoking(true); } throw error; }
      } else {
        await SecureStore.setItemAsync(incomingChoiceKey(userId), "revoking");
        if (account.current === userId) setRevoking(true);
        await revokeIncomingChoice(session, favouriteAlertsEnabled);
      }
      if (account.current === userId) { setEnabled(next); setRevoking(false); }
    } catch { if (account.current === userId) setNotice("Could not update incoming call alerts. Try again."); }
    finally { if (account.current === userId) setBusy(false); }
  };
  return <View style={{ borderRadius: 16, padding: 14, backgroundColor: colors.white, gap: 4 }}>
    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
      <Text style={{ flex: 1, color: colors.textPrimary, fontWeight: "700" }}>Incoming call alerts (QA)</Text>
      <Switch accessibilityLabel="Incoming call alerts" value={enabled} disabled={busy} onValueChange={(value) => void change(value)} />
    </View>
    {revoking ? <Text style={{ color: colors.textMuted }}>Turning alerts off; retry if needed.</Text> : null}
    {notice ? <Text accessibilityLiveRegion="polite" style={{ color: colors.textMuted }}>{notice}</Text> : null}
  </View>;
}
