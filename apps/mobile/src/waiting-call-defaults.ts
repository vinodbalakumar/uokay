import type {CallMode,CallSession} from "@uokay/contracts";
export type ConfirmedWaiting = {userId:string;mode:CallMode;confirmedAt:number};
type WaitingCall = CallSession & {waitingRoomOrigin?:boolean};
/** Older live servers omit the origin marker. Conservatively mute incoming
 * same-mode calls received just after a locally confirmed lease, including a
 * race where renewal is rejected because the incoming reservation now exists. */
export function waitingCallOrigin(call:WaitingCall, userId:string, waiting:ConfirmedWaiting|null, now:number):boolean {
  if (call.direction === "OUTGOING") return false;
  if (typeof call.waitingRoomOrigin === "boolean") return call.waitingRoomOrigin;
  if (call.direction !== "INCOMING") return false;
  return Boolean(waiting && waiting.userId===userId && waiting.mode===call.mode && now>=waiting.confirmedAt && now-waiting.confirmedAt<=45000);
}
