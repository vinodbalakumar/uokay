export type AndroidBackAction = "system" | "home" | "spin" | "discover" | "friends" | "rooms" | "auth" | "report-return" | "person-return" | "close-room-create" | "stay" | "call" | "terminal-call" | "existing";

const engaged = new Set(["QUEUED", "RINGING", "ACTIVE"]);
const terminal = new Set(["ENDED", "CANCELLED", "DECLINED", "MISSED", "FAILED"]);

// Root Back retains Android's system behavior only at Home/Welcome. No
// hardware Back action accepts, cancels or ends a real call.
export function androidBackAction(screen: string, currentCallStatus?: string | null, matching = false, roomCreateOpen = false): AndroidBackAction {
  if (screen === "report") return "report-return";
  if (currentCallStatus && engaged.has(currentCallStatus)) return screen === "call" ? "stay" : "call";
  if (screen === "call") return !currentCallStatus || terminal.has(currentCallStatus) ? "terminal-call" : "stay";
  if (matching) return "stay";
  switch (screen) {
    case "welcome": case "home": return "system";
    case "discover": case "friends": case "history": case "games": return "home";
    case "rooms": return roomCreateOpen ? "close-room-create" : "home";
    case "spin-history": case "spin-rules": return "spin";
    case "person": return "person-return";
    case "chat": return "friends";
    case "room": return "rooms";
    case "verify": return "auth";
    default: return "existing";
  }
}
