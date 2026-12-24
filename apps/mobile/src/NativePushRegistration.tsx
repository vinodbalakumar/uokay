import { useEffect, useRef } from "react";
import { Platform } from "react-native";
import * as Notifications from "expo-notifications";
import * as SecureStore from "expo-secure-store";
import type { AuthSession } from "@uokay/contracts";
import { createForegroundNotificationHandler, opensFavouriteNotification, QUIET_FOREGROUND_BEHAVIOR } from "./foreground-notification-policy";
import { nativeNotificationPermissionDecision } from "./native-notification-permission";
import { registerNativePushDevice, unregisterNativePushDevice } from "./services/api";

const PERMISSION_PROMPTED_KEY = "uokay.native-push-permission-prompted";
const FAVORITE_EVENTS = ["FAVOURITE_AVAILABLE"] as const;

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

async function registerToken(session: AuthSession, token: string) {
  const provider = providerForCurrentPlatform();
  if (!provider) return;
  await registerNativePushDevice(session, {
    provider,
    environment: environmentForCurrentBuild(),
    token,
    authorizedEvents: [...FAVORITE_EVENTS],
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
    await registerToken(session, token.data);
    return "registered";
  } catch {
    // Missing native APNs/FCM project configuration and network errors are a safe no-op.
    return "native-unavailable";
  }
}

async function syncGrantedToken(session: AuthSession): Promise<void> {
  const provider = providerForCurrentPlatform();
  if (!provider) return;
  try {
    if (!(await Notifications.getPermissionsAsync()).granted) return;
    const token = await Notifications.getDevicePushTokenAsync();
    await registerToken(session, token.data);
  } catch {
    // The inbox remains usable when native delivery is unavailable.
  }
}

export function NativePushRegistration({ session, favouriteAlertsEnabled, onOpenFavourites }: {
  session: AuthSession | null;
  favouriteAlertsEnabled: boolean;
  onOpenFavourites: () => void;
}) {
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
    if (!session || !favouriteAlertsEnabled) return;
    void syncGrantedToken(session);
    const tokenSubscription = Notifications.addPushTokenListener((token) => {
      void registerToken(session, token.data).catch(() => undefined);
    });
    return () => tokenSubscription.remove();
  }, [session, favouriteAlertsEnabled]);

  useEffect(() => {
    const open = (response: Notifications.NotificationResponse | null) => {
      if (!response || !session) return;
      if (favouriteAlertsEnabled && response.actionIdentifier === Notifications.DEFAULT_ACTION_IDENTIFIER && opensFavouriteNotification(response.notification)) onOpenFavourites();
      void Notifications.clearLastNotificationResponseAsync().catch(() => undefined);
    };
    const subscription = Notifications.addNotificationResponseReceivedListener(open);
    void Notifications.getLastNotificationResponseAsync().then(open).catch(() => undefined);
    return () => subscription.remove();
  }, [session, favouriteAlertsEnabled, onOpenFavourites]);

  return null;
}

export async function disableFavouriteOnlinePush(session: AuthSession): Promise<void> {
  await unregisterNativePushDevice(session).catch(() => undefined);
}
