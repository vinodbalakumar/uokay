import { AppState, NativeModules, Platform } from "react-native";
import { BACKGROUND_WAITING_LEASE_INTEGRATED, BACKGROUND_ACTIVE_CALL_CONTROLLER_INTEGRATED, activeCallOverlayDecision, waitingOverlayDecision, type BackgroundWaitingLease, type ConfirmedActiveCallSnapshot } from "./background-waiting-overlay";

type Bridge = {
  permissionStatus(): Promise<boolean>;
  requestPermission(userOptedIn: boolean): Promise<boolean>;
  armVerifiedLease(id: string, mode: "AUDIO" | "VIDEO", ttlMs: number, optedIn: boolean): Promise<boolean>;
  armConfirmedActiveCall(id:string, mode:"AUDIO" | "VIDEO", connected:boolean, muted:boolean, elapsedMs:number, ttlMs:number, optedIn:boolean): Promise<boolean>;
  revokeLease(id: string): Promise<void>;
  stop(): Promise<void>;
};
function bridge(): Bridge | undefined {
  return Platform.OS === "android" ? NativeModules.UOkayWaitingOverlay as Bridge | undefined : undefined;
}

function configured(): boolean {
  return BACKGROUND_WAITING_LEASE_INTEGRATED && process.env.EXPO_PUBLIC_UOKAY_WAITING_OVERLAY === "1";
}

/** Never run on startup. Future UI must call only after explicit opt-in. */
export async function requestWaitingOverlayPermission(optedIn: boolean): Promise<boolean> {
  if (!configured() || !optedIn || AppState.currentState !== "active") return false;
  try { return await bridge()?.requestPermission(true) === true; } catch { return false; }
}

/** Future integration supplies only the accepted, unexpired authenticated admission
 * from the exact account and currently registered installation. Do not renew silently. */
export async function prepareWaitingOverlay(input: {
  optedIn: boolean; accountId: string; installationId: string; registrationId: string; lease: BackgroundWaitingLease | null;
}): Promise<boolean> {
  if (!configured() || !input.optedIn || AppState.currentState !== "active" || !input.lease ||
      input.lease.installationId !== input.installationId || input.lease.registrationId !== input.registrationId) return false;
  const module = bridge();
  if (!module) return false;
  try {
    const permissionGranted = await module.permissionStatus();
    const decision = waitingOverlayDecision({
      featureEnabled: configured(), authenticatedLeaseIntegration: BACKGROUND_WAITING_LEASE_INTEGRATED,
      optedIn: input.optedIn, permissionGranted, foreground: false, accountId: input.accountId,
      lease: input.lease, nowMs: Date.now(),
    });
    if (!decision.show || AppState.currentState !== "active") return false;
    return await module.armVerifiedLease(input.lease.id, input.lease.mode, decision.ttlMs, true) === true;
  } catch { return false; }
}
export async function revokeWaitingOverlay(leaseId: string): Promise<void> {
  try { await bridge()?.revokeLease(leaseId); } catch {}
}
export async function stopWaitingOverlay(): Promise<void> {
  try { await bridge()?.stop(); } catch {}
}

/** Explicit active-call minimization can use a separately verified controller;
 * this is not a waiting lease and does not mute, unmute, reconnect or end calls. */
export async function prepareActiveCallOverlay(input: {optedIn:boolean; accountId:string; call:ConfirmedActiveCallSnapshot | null; isCurrent:()=>boolean}): Promise<boolean> {
  const enabled = BACKGROUND_ACTIVE_CALL_CONTROLLER_INTEGRATED && process.env.EXPO_PUBLIC_UOKAY_WAITING_OVERLAY === "1";
  if (!enabled || !input.optedIn || !input.isCurrent() || AppState.currentState !== "active" || !input.call) return false;
  const module = bridge();
  if (!module) return false;
  try {
    const decision = activeCallOverlayDecision({featureEnabled:enabled,controllerIntegrated:BACKGROUND_ACTIVE_CALL_CONTROLLER_INTEGRATED,
      optedIn:input.optedIn,permissionGranted:await module.permissionStatus(),foreground:false,accountId:input.accountId,call:input.call,nowMs:Date.now()});
    if (!decision.show || AppState.currentState !== "active") return false;
    return await module.armConfirmedActiveCall(input.call.id,input.call.mode,true,decision.muted,decision.durationMs,decision.ttlMs,true) === true;
  } catch { return false; }
}