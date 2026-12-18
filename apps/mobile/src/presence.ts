import type { UserPresence } from "@uokay/contracts";
import { colors } from "./theme";

export function presenceColor(presence: UserPresence): string {
  switch (presence) {
    case "AVAILABLE": return colors.presenceOnline;
    case "BUSY": return colors.presenceBusy;
    case "DO_NOT_DISTURB": return colors.presenceDoNotDisturb;
    case "AWAY": return colors.presenceAway;
    case "OFFLINE": return colors.presenceOffline;
    default: return colors.presenceUnknown;
  }
}

export function presenceLabel(presence: UserPresence): string {
  switch (presence) {
    case "AVAILABLE": return "Online";
    case "BUSY": return "Busy";
    case "DO_NOT_DISTURB": return "Do not disturb";
    case "AWAY": return "Away";
    case "OFFLINE": return "Offline";
    default: return "Status unavailable";
  }
}

export function formatPresenceSchedule(value: string | null | undefined): string | null {
  if (!value) return null;
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return null;
  return date.toLocaleString(undefined, { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}
