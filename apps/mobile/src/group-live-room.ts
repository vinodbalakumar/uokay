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

/** The sixth guest seat is unavailable until the server explicitly advertises seven total speakers. */
export function radioStageCapacity(capacity?: number): number { return capacity === 7 ? 7 : 6; }
export function radioGuestSlots<T extends { role: string; user: { id: string }; joinedAt: string }>(speakers: readonly T[], hostId: string, capacity?: number) {
  const guests = speakers.filter(p=>p.role === "SPEAKER" && p.user.id !== hostId).sort((a,b)=>a.joinedAt.localeCompare(b.joinedAt) || a.user.id.localeCompare(b.user.id));
  return Array.from({length: 6}, (_, index)=>({ participant: guests[index] ?? null, available: index < radioStageCapacity(capacity)-1 }));
}
export function radioStageColumns(width: number, fontScale: number): 2 | 3 { return width < 290 || fontScale > 1.4 ? 2 : 3; }
