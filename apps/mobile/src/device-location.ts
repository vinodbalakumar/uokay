import type { AuthSession, AuthenticatedUserProfile, DeviceLocationEstimate } from "@uokay/contracts";
import * as Location from "expo-location";
import { getCalendars, getLocales } from "expo-localization";
import { AppState, Platform } from "react-native";
import { shouldRequestContextualPermission } from "./contextual-permission";
import { countryFromDeviceRegion, limited, resolveApproximateLocation } from "./location-fallback";
import { refreshProfileLocation, saveDeviceLocation } from "./services/api";

const inFlight = new Map<string, Promise<AuthenticatedUserProfile>>();
const attemptedPermission = new Set<string>();
const active = () => AppState.currentState === "active";

async function nativeApproximateLocation(accountId: string, explicitPermissionAction: boolean): Promise<DeviceLocationEstimate | null> {
  if ((Platform.OS !== "android" && Platform.OS !== "ios") || !active()) return null;
  let permission = await limited(() => Location.getForegroundPermissionsAsync(), 3000);
  // Never prompt again after a denial. The account already opted in; the
  // first foreground native permission is still a distinct, explicit OS choice.
  if (shouldRequestContextualPermission(permission, explicitPermissionAction, active()) && !attemptedPermission.has(accountId)) {
    attemptedPermission.add(accountId);
    permission = await limited(() => Location.requestForegroundPermissionsAsync(), 20000);
  }
  if (!permission.granted || !active()) return null;
  if (!(await limited(() => Location.hasServicesEnabledAsync(), 3000))) return null;
  if (!active()) return null;
  const position = await limited(() => Location.getCurrentPositionAsync({
    accuracy: Location.Accuracy.Low,
    mayShowUserSettingsDialog: false,
  }), 9000);
  if (!active()) return null;
  // Coordinate values exist only in this foreground execution and are given
  // to the OS reverse geocoder; they never reach our API or persistent storage.
  const places = await limited(() => Location.reverseGeocodeAsync({
    latitude: position.coords.latitude,
    longitude: position.coords.longitude,
  }), 8000);
  const place = places.find(candidate => /^[A-Za-z]{2}$/.test(candidate.isoCountryCode ?? ""));
  if (!place || !place.isoCountryCode || !active()) return null;
  return {
    source: "DEVICE_GPS",
    city: place.city?.trim() || null,
    state: place.region?.trim() || null,
    countryCode: place.isoCountryCode.toUpperCase(),
  };
}

export function refreshForegroundApproximateLocation(session: AuthSession, saved: AuthenticatedUserProfile, explicitPermissionAction = false): Promise<AuthenticatedUserProfile> {
  if (!saved.autoLocationEnabled || session.user.id !== saved.id || !active()) return Promise.resolve(saved);
  const existing = inFlight.get(saved.id);
  // An explicit settings/onboarding action must not be swallowed by an automatic no-prompt refresh.
  if (existing) return explicitPermissionAction
    ? existing.then(profile => refreshForegroundApproximateLocation(session, profile, true))
    : existing;
  const task = resolveApproximateLocation(saved, {
    gps: () => nativeApproximateLocation(saved.id, explicitPermissionAction),
    submit: estimate => limited(() => saveDeviceLocation(session, estimate), 9000),
    internet: () => limited(() => refreshProfileLocation(session), 9000),
    estimatedCountry: () => {
      try {
        return countryFromDeviceRegion(getCalendars()[0]?.timeZone, getLocales()[0]?.regionCode);
      } catch { return null; }
    },
    active,
  }).catch(() => saved).finally(() => { if (inFlight.get(saved.id) === task) inFlight.delete(saved.id); });
  inFlight.set(saved.id, task);
  return task;
}
