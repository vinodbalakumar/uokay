import type { CallMode, UserProfile } from "@uokay/contracts";

/** Client-side affordance only; the call API remains responsible for final eligibility. */
export function canStartProfileCall(profile: UserProfile, mode: CallMode): boolean {
  if (!profile.online || profile.presence !== "AVAILABLE") return false;
  return mode === "AUDIO" ? profile.audioCallsEnabled : profile.videoCallsEnabled;
}

/** Keeps server ranking intact inside available and non-available groups. */
export function prioritizeAvailableProfiles(profiles: readonly UserProfile[]): UserProfile[] {
  return [
    ...profiles.filter(profile => profile.online && profile.presence === "AVAILABLE"),
    ...profiles.filter(profile => !(profile.online && profile.presence === "AVAILABLE")),
  ];
}

export function connectColumnCount(width: number, height: number): 1 | 2 {
  return width >= 720 && width / Math.max(1, height) < 1.9 ? 2 : 1;
}

/** Compact portrait dimensions for horizontal Connect cards. */
export function connectProfilePhotoSize(width: number, height: number): { width: number; height: number } {
  const columns = connectColumnCount(width, height);
  const cardWidth = columns === 2
    ? (Math.min(width, 980) - 46) / 2
    : Math.max(0, Math.min(width, 680) - 32);
  const photoWidth = Math.max(80, Math.min(108, Math.round(cardWidth * 0.28)));
  return { width: photoWidth, height: Math.max(128, Math.min(148, Math.round(photoWidth * 1.37))) };
}

/** Reserve metadata rows consistently even when their real content is absent. Font scaling remains unrestricted. */
export function profileMetadataSlotHeight(lineHeight: number, lines: number, fontScale: number, extra = 0): number {
  const scale = Number.isFinite(fontScale) && fontScale > 0 ? Math.max(1, fontScale) : 1;
  return Math.ceil(lineHeight * lines * scale) + extra;
}

/** Keep card metadata compact by default while reserving a second line for larger accessibility text. */
export function profileMetadataLineCount(fontScale: number): 1 | 2 {
  return Number.isFinite(fontScale) && fontScale >= 1.3 ? 2 : 1;
}

/** Presentation only: do not persist the default or replace a member's own biography. */
export function publicProfileAbout(bio: string | null | undefined): string {
  return bio?.trim() || "Every conversation starts with a hello.";
}

/** A public location is an opted-in place label, not a detected coordinate or placeholder. */
function validPlacePart(part: string): boolean {
  const normalized = part.toLocaleLowerCase().replace(/[._]/g, " ").replace(/\s+/g, " ").trim();
  if (/^(?:n\s*\/\s*a|n\s*a|unknown(?:\s+(?:location|city|state|country|region))?|(?:location|city|state|country|region)\s+unknown|undefined|null|none|nil|not (?:available|provided|shared|set|specified)|unavailable|invalid(?: location)?|no location(?: available)?|location (?:not shared|not available|unavailable|hidden|disabled)|unspecified|undetermined|anonymous|pending)$/iu.test(normalized)) return false;
  return part.length <= 150 && /\p{L}/u.test(part) && /^[\p{L}\p{M}\p{N}\p{Pd} .’'()]+$/u.test(part);
}

export function publicLocationPresentation(showLocation: boolean, locationName: string | null | undefined, compact = true): { text: string; accessibilityLabel: string } | null {
  if (showLocation !== true || typeof locationName !== "string" || /[\p{Cc}\p{Cf}]/u.test(locationName)) return null;
  const label = locationName.normalize("NFC").replace(/\s+/g, " ").trim();
  if (!label || label.length > 240) return null;
  const estimate = /^(?:Approx\.\s*|Approximate(?: location)?(?:\s*:\s*|\s+|$)|Estimated country(?: \(device region\))?(?:\s*:\s*|\s+|$))(.+)$/iu.exec(label);
  // A bare qualifier is not a location.
  if (!estimate && /^(?:approx\.?|approximate(?: location)?|estimated country(?: \(device region\))?)[: ]*$/iu.test(label)) return null;
  const place = (estimate ? estimate[1] : label).trim();
  const parts = place.split(",").map(part => part.trim()).filter(Boolean);
  // Never treat a malformed or sentinel component as a real location.
  if (!parts.length || parts.some(part => !validPlacePart(part))) return null;
  const unique = [...new Map(parts.map(part => [part.toLocaleLowerCase(), part])).values()];
  const detail = unique.join(", ");
  return {
    text: (estimate ? "≈ " : "") + (compact ? unique[0] : detail),
    accessibilityLabel: estimate ? "Approximate location: " + detail : detail,
  };
}

export function connectProfileLocation(showLocation: boolean, locationName: string | null | undefined): string | null {
  return publicLocationPresentation(showLocation, locationName)?.text ?? null;
}

export function connectProfileStatus(profile: Pick<UserProfile, "online" | "presence" | "busyCallEstimate">): string {
  if (profile.presence === "AVAILABLE") return profile.online ? "Online" : "Offline";
  if (profile.presence === "BUSY") {
    const estimate = profile.busyCallEstimate;
    if (estimate?.approximate === true && estimate.variable === true && Number.isFinite(estimate.lowerMinutes) && Number.isFinite(estimate.upperMinutes) && estimate.lowerMinutes >= 0 && estimate.upperMinutes > estimate.lowerMinutes) {
      return `Busy · about ${estimate.lowerMinutes}–${estimate.upperMinutes} min`;
    }
    return "Busy";
  }
  if (profile.presence === "AWAY") return "Away";
  if (profile.presence === "DO_NOT_DISTURB") return "Do not disturb";
  if (profile.presence === "OFFLINE") return "Offline";
  return "Status unavailable";
}


export function publicProfileAvailability(profile: UserProfile, fresh = true, blocked = false) {
  if (blocked) return { label: "Blocked", presence: "UNKNOWN" as const };
  if (!fresh) return { label: "Status unavailable", presence: "UNKNOWN" as const };
  return { label: connectProfileStatus(profile), presence: profile.presence === "AVAILABLE" && !profile.online ? "OFFLINE" as const : profile.presence };
}
export function publicProfileCallEnabled(profile: UserProfile, mode: CallMode, callerModes: readonly CallMode[], busy: boolean, fresh = true, blocked = false) {
  return fresh && !blocked && !busy && callerModes.includes(mode) && canStartProfileCall(profile, mode);
}

/** Card-only presentation: one pin in the UI, approximation spelled out rather than a second glyph. */
export function cardLocationPresentation(showLocation:boolean,locationName:string|null|undefined){
 const location=publicLocationPresentation(showLocation,locationName);
 return location?{text:location.text.replace(/^≈ /u,""),approximate:location.text.startsWith("≈ "),accessibilityLabel:location.accessibilityLabel}:null;
}
