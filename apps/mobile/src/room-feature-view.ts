import type { LiveRoomSummary } from "@uokay/contracts";

/** Never display simulation rows or other categories as connected audio rooms. */
export function eligibleFlirtRooms(rooms: readonly LiveRoomSummary[]): LiveRoomSummary[] {
  return rooms.filter(room => room.category === "FLIRT_LOUNGE_18_PLUS" && room.status === "LIVE" && room.provider === "LIVEKIT_LOCAL");
}
