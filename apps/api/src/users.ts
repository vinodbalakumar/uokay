import type { User } from "@prisma/client";
import { ForbiddenException } from "@nestjs/common";
import { automaticLocationSource, detectedLocationLabel, normalizedIsoCountry } from "./location-detection.js";
import type { AuthenticatedUserProfile, DefaultAvatarSummary, UserPresence, UserProfile, LocationSource } from "@uokay/contracts";

type ProfileRecord = Pick<User,
  "id" | "dateOfBirth" | "nickname" | "avatarUrl" | "bio" | "languages" | "interests" | "lastSeenAt" | "callAvailability" |
  "gender" | "audioCallsEnabled" | "videoCallsEnabled" | "defaultAvatarId"
> & {
  celebrityApproved?: boolean;
  locationName?: string | null;
  autoLocationEnabled?: boolean;
  showLocation?: boolean;
  locationCity?: string | null;
  locationState?: string | null;
  locationCountry?: string | null;
  locationCountryCode?: string | null;
  locationSource?: LocationSource | null;
  locationIsApproximate?: boolean | null;
  locationDetectedAt?: Date | null;
  locationUpdatedAt?: Date | null;
  offlineSinceAt?: Date | null;
  presencePreference?: User["presencePreference"];
  presencePreferenceStartsAt?: Date | null;
  presencePreferenceExpiresAt?: Date | null;
  defaultAvatar?: DefaultAvatarSummary | null;
  initiatedCalls?: Array<{ id: string }>;
  receivedCalls?: Array<{ id: string }>;
};

export function toUserProfile(user: ProfileRecord, options: { activeCall?: boolean } = {}): UserProfile {
  const presence = resolvePresence(user, options.activeCall);
  const offlineSinceAt = presence === "OFFLINE" ? getOfflineSinceAt(user) : null;
  const locationName = publicLocationName(user);
  return {
    id: user.id,
    nickname: user.nickname,
    celebrityApproved: user.celebrityApproved === true,
    age: user.dateOfBirth ? calculateAge(user.dateOfBirth) : null,
    presence,
    offlineSinceAt: offlineSinceAt?.toISOString() ?? null,
    avatarUrl: user.avatarUrl,
    bio: user.bio,
    languages: user.languages,
    locationName,
    showLocation: user.showLocation === true,
    interests: user.interests,
    online: presence === "AVAILABLE" || presence === "BUSY" || presence === "DO_NOT_DISTURB",
    // A signaling ACTIVE state is not proof of billable media. Keep estimates unknown
    // until a trusted media-connected and billing/reservation snapshot is available.
    busyCallEstimate: null,
    // Legacy single-choice clients get a usable default mode. The separate flags
    // remain authoritative for new clients and server-side call authorization.
    callAvailability: typeof user.audioCallsEnabled === "boolean" && typeof user.videoCallsEnabled === "boolean"
      ? user.audioCallsEnabled ? "AUDIO" : user.videoCallsEnabled ? "VIDEO" : null
      : user.callAvailability,
    gender: user.gender,
    audioCallsEnabled: user.audioCallsEnabled,
    videoCallsEnabled: user.videoCallsEnabled,
    defaultAvatarId: user.defaultAvatarId,
    defaultAvatar: user.defaultAvatar ?? null,
  };
}

function resolvePresence(user: ProfileRecord, activeCallOverride?: boolean): UserPresence {
  const busy = activeCallOverride === true || Boolean(
    user.initiatedCalls?.length || user.receivedCalls?.length,
  );
  if (busy) return "BUSY";
  if (user.presencePreference === "OFFLINE") return "OFFLINE";
  const timestamp = user.lastSeenAt;
  if (timestamp === null) return "OFFLINE";
  if (!(timestamp instanceof Date) || !Number.isFinite(timestamp.getTime())) return "UNKNOWN";
  if (user.offlineSinceAt instanceof Date && Number.isFinite(user.offlineSinceAt.getTime()) && user.offlineSinceAt.getTime() >= timestamp.getTime()) return "OFFLINE";
  if (timestamp.getTime() <= Date.now() - 5 * 60 * 1000) return "OFFLINE";
  if (user.presencePreference === "DO_NOT_DISTURB") return "DO_NOT_DISTURB";
  if (user.presencePreference === "AWAY" && user.presencePreferenceExpiresAt && user.presencePreferenceExpiresAt.getTime() > Date.now()
    && (!user.presencePreferenceStartsAt || user.presencePreferenceStartsAt.getTime() <= Date.now())) return "AWAY";
  // A fresh heartbeat alone cannot prove that a user is free for a call. The
  // API requires both active-call relations to be queried before saying available.
  if (!Array.isArray(user.initiatedCalls) || !Array.isArray(user.receivedCalls)) return "UNKNOWN";
  return "AVAILABLE";
}

function getOfflineSinceAt(user: ProfileRecord): Date | null {
  const seen = user.lastSeenAt;
  const disconnected = user.offlineSinceAt;
  if (user.presencePreference === "OFFLINE") {
    return disconnected instanceof Date && Number.isFinite(disconnected.getTime()) ? disconnected : null;
  }
  if (disconnected instanceof Date && Number.isFinite(disconnected.getTime()) && (!seen || disconnected.getTime() >= seen.getTime())) return disconnected;
  if (seen instanceof Date && Number.isFinite(seen.getTime())) return new Date(seen.getTime() + 5 * 60 * 1000);
  return disconnected instanceof Date && Number.isFinite(disconnected.getTime()) ? disconnected : null;
}

export function toAuthenticatedUserProfile(user: ProfileRecord & Pick<User, "fullName" | "discoveryPreference" | "onboardingStep" | "onboardingCompleted">): AuthenticatedUserProfile {
  return {
    ...toUserProfile(user),
    presencePreference: user.presencePreference ?? "ONLINE",
    presencePreferenceStartsAt: user.presencePreferenceStartsAt?.toISOString() ?? null,
    presencePreferenceExpiresAt: user.presencePreferenceExpiresAt?.toISOString() ?? null,
    fullName: user.fullName,
    dateOfBirth: user.dateOfBirth?.toISOString().slice(0, 10) ?? null,
    discoveryPreference: user.discoveryPreference,
    onboardingStep: user.onboardingStep,
    onboardingCompleted: user.onboardingCompleted,
    manualLocationName: user.locationName?.trim() || null,
    autoLocationEnabled: user.autoLocationEnabled === true,
    locationCity: user.locationCity ?? null,
    locationState: user.locationState ?? null,
    locationCountry: user.locationCountry ?? null,
    locationCountryCode: user.locationCountryCode ?? null,
    locationSource: user.locationSource ?? null,
    locationIsApproximate: user.locationIsApproximate ?? null,
    locationDetectedAt: user.locationDetectedAt?.toISOString() ?? null,
    locationUpdatedAt: user.locationUpdatedAt?.toISOString() ?? null,
  };
}

/** Shares only the country component of the existing consented automatic location. */
export function publicCreatorCountryCode(user:ProfileRecord):string|null {
  if(user.showLocation!==true||user.autoLocationEnabled!==true||user.locationName?.trim())return null;
  const fields={locationCity:user.locationCity??null,locationState:user.locationState??null,locationCountry:user.locationCountry??null,locationCountryCode:user.locationCountryCode??null,locationSource:user.locationSource??null,locationIsApproximate:user.locationIsApproximate??null};
  if(!fields.locationCountry?.trim()||!automaticLocationSource(fields))return null;
  return normalizedIsoCountry(fields.locationCountryCode);
}

function publicLocationName(user: ProfileRecord): string | null {
  if (user.showLocation !== true) return null;
  const manual = user.locationName?.trim() || null;
  // Automatic detection consent and public sharing are separate. Never
  // publish a retained automatic result when its consent has been withdrawn.
  if (manual || user.autoLocationEnabled !== true) return manual;
  return detectedLocationLabel({
    locationCity: user.locationCity ?? null, locationState: user.locationState ?? null,
    locationCountry: user.locationCountry ?? null, locationCountryCode: user.locationCountryCode ?? null,
    locationSource: user.locationSource ?? null,
    ...(user.locationIsApproximate === undefined ? {} : { locationIsApproximate: user.locationIsApproximate }),
  });
}

export function calculateAge(dateOfBirth: Date, now = new Date()): number {
  let age = now.getUTCFullYear() - dateOfBirth.getUTCFullYear();
  const birthdayPending =
    now.getUTCMonth() < dateOfBirth.getUTCMonth() ||
    (now.getUTCMonth() === dateOfBirth.getUTCMonth() && now.getUTCDate() < dateOfBirth.getUTCDate());
  if (birthdayPending) age -= 1;
  return age;
}

export function parseDateOnly(value: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value ? null : date;
}

export function assertAccountCanSignIn(status: "ACTIVE" | "SUSPENDED" | "DELETION_PENDING" | undefined): void {
  if (status !== undefined && status !== "ACTIVE") {
    throw new ForbiddenException({ code: "ACCOUNT_UNAVAILABLE", message: "This account is not available for sign-in." });
  }
}
