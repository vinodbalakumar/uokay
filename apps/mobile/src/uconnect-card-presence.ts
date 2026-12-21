import type { UserPresence } from "@uokay/contracts";

export function uconnectCardPresenceCopy(presence: UserPresence) {
  switch (presence) {
    case "AVAILABLE": return "Online";
    case "BUSY": return "Busy";
    case "AWAY": return "Away";
    case "DO_NOT_DISTURB": return "Do not disturb";
    case "OFFLINE": return "Offline";
    default: return "Status unavailable";
  }
}
