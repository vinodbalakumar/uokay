import type { LiveRoomSummary } from "@uokay/contracts";

export const GROUP_LIVE_ROOM_CATEGORY = "RADIO" as const;

/** Only the backend's verified, connected radio rooms belong in Group. */
export function liveRadioRooms(rooms: readonly LiveRoomSummary[], language = "all") {
  const selected = language.trim().toLowerCase();
  return rooms.filter(room => room.category === GROUP_LIVE_ROOM_CATEGORY && room.status === "LIVE"
    && room.provider === "LIVEKIT_LOCAL" && (selected === "all" || room.language.trim().toLowerCase() === selected));
}

/** Languages must come from actual room responses or authenticated profile settings. */
export function liveRadioLanguages(rooms: readonly LiveRoomSummary[], profileLanguages: readonly string[], selected = "all") {
  const result = new Map<string, string>();
  for (const value of [...profileLanguages, ...liveRadioRooms(rooms).map(room => room.language), selected]) {
    const name = value.trim();
    const key = name.toLowerCase();
    if (key && key !== "all" && !result.has(key)) result.set(key, name);
  }
  return ["all", ...result.values()];
}

/** Two-up cards only when each room retains enough actual content width and readable text. */
export function liveRadioColumnCount(contentWidth: number, fontScale: number): 1 | 2 {
  return Number.isFinite(contentWidth) && contentWidth >= 660
    && Number.isFinite(fontScale) && fontScale > 0 && fontScale <= 1.2 ? 2 : 1;
}
