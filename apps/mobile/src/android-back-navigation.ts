export type AndroidBackAction = "confirm-exit" | "home" | "spin" | "discover" | "friends" | "rooms" | "auth" | "report-return" | "person-return" | "close-room-create" | "stay" | "call" | "terminal-call" | "existing";

const engaged = new Set(["QUEUED", "RINGING", "ACTIVE"]);
const terminal = new Set(["ENDED", "CANCELLED", "DECLINED", "MISSED", "FAILED"]);

// Home/Welcome require a deliberate second Back before Android may close. No
// hardware Back action accepts, cancels or ends a real call.
export function androidBackAction(screen: string, currentCallStatus?: string | null, matching = false, roomCreateOpen = false): AndroidBackAction {
  if (screen === "report") return "report-return";
  if (currentCallStatus === "ACTIVE") {
    if (screen === "call") return "home";
    if (screen === "home" || screen === "welcome") return "stay";
  } else if (currentCallStatus && engaged.has(currentCallStatus)) return screen === "call" ? "stay" : "call";
  if (screen === "call") return !currentCallStatus || terminal.has(currentCallStatus) ? "terminal-call" : "stay";
  if (matching) return "stay";
  switch (screen) {
    case "welcome": case "home": return "confirm-exit";
    case "discover": case "friends": case "history": return "home";
    case "games": return "discover";
    case "rooms": return roomCreateOpen ? "close-room-create" : "home";
    case "spin-history": case "spin-rules": return "spin";
    case "person": return "person-return";
    case "chat": return "friends";
    case "room": return "rooms";
    case "verify": return "auth";
    default: return "existing";
  }
}

export const ROOT_BACK_CONFIRM_MS = 2_000;
export type RootBackArm = { screen: string; armedAtMs: number };

/** Only two consecutive Back presses on the same root in the short window permit exit. */
export function confirmRootBack(screen: string, previous: RootBackArm | null, nowMs: number): { exit: boolean; next: RootBackArm | null } {
  if (screen !== "home" && screen !== "welcome") return { exit: false, next: null };
  if (!Number.isFinite(nowMs)) return { exit: false, next: null };
  if (previous?.screen === screen && nowMs >= previous.armedAtMs && nowMs - previous.armedAtMs <= ROOT_BACK_CONFIRM_MS) {
    return { exit: true, next: null };
  }
  return { exit: false, next: { screen, armedAtMs: nowMs } };
}
