/** No authenticated server-backed wait lease currently survives app background. */
export const BACKGROUND_WAITING_LEASE_INTEGRATED = false;
export const MAX_BACKGROUND_WAIT_LEASE_MS = 15_000;

export type BackgroundWaitingLease = {
  id: string;
  accountId: string;
  mode: "AUDIO" | "VIDEO";
  installationId: string;
  registrationId: string;
  backgroundEnabled: true;

  expiresAtMs: number;
};

export type WaitingOverlayDecision = { show: false; reason: string } | { show: true; ttlMs: number };

export function waitingOverlayDecision(input: {
  featureEnabled: boolean; authenticatedLeaseIntegration: boolean; optedIn: boolean;
  permissionGranted: boolean; foreground: boolean; accountId: string | null;
  lease: BackgroundWaitingLease | null; nowMs: number;
}): WaitingOverlayDecision {
  if (!input.featureEnabled || !input.authenticatedLeaseIntegration) return { show: false, reason: "background-waiting-unavailable" };
  if (!input.optedIn) return { show: false, reason: "opt-in-required" };
  if (!input.permissionGranted) return { show: false, reason: "overlay-permission-required" };
  if (input.foreground) return { show: false, reason: "in-app-bubble-only" };
  const lease = input.lease;
  if (!input.accountId || !lease || !lease.id || lease.accountId !== input.accountId || lease.backgroundEnabled !== true || (lease.mode !== "AUDIO" && lease.mode !== "VIDEO") || !lease.installationId || !lease.registrationId ||
      !Number.isFinite(input.nowMs) || !Number.isFinite(lease.expiresAtMs) || lease.expiresAtMs <= input.nowMs) {
    return { show: false, reason: "waiting-lease-unavailable" };
  }
  return { show: true, ttlMs: Math.min(MAX_BACKGROUND_WAIT_LEASE_MS, lease.expiresAtMs - input.nowMs) };
}

/** No permission prompt or fake status when background waiting is disabled. */
export function waitingOverlayFallback(reason: string): string {
  return reason === "overlay-permission-required"
    ? "Floating waiting bubble is unavailable. Return to UOkay to manage waiting."
    : "Background waiting is unavailable. Keep UOkay open to receive calls.";
}

/** Call only on a successful authenticated POST waiting-room/:id/background reply.
 * The matching request context must still refer to the same account and registered install.
 * A transport rejection, foreground-only lease, wrong mode/ID or expired reply cannot arm. */
export function acceptBackgroundWaitingAdmission(response: unknown, request: {
  accountId: string; id: string; mode: "AUDIO" | "VIDEO"; installationId: string; registrationId: string;
}, nowMs: number): BackgroundWaitingLease | null {
  if (!response || typeof response !== "object" || !request.accountId || !request.id ||
      !request.installationId || !request.registrationId || !Number.isFinite(nowMs)) return null;
  const value = response as { id?: unknown; mode?: unknown; expiresAt?: unknown; backgroundEnabled?: unknown };
  if (value.id !== request.id || value.mode !== request.mode || (value.mode !== "AUDIO" && value.mode !== "VIDEO") ||
      value.backgroundEnabled !== true || typeof value.expiresAt !== "string") return null;
  const expiresAtMs = Date.parse(value.expiresAt);
  if (!Number.isFinite(expiresAtMs) || expiresAtMs <= nowMs) return null;
  return {...request, backgroundEnabled:true, expiresAtMs};
}
/** Separate from waiting eligibility: an active controller must certify live
 * transport, account ownership and local mute state before outside display. */
export const BACKGROUND_ACTIVE_CALL_CONTROLLER_INTEGRATED = false;
export type ConfirmedActiveCallSnapshot = {
  id: string; accountId: string; mode: "AUDIO" | "VIDEO"; status: "ACTIVE";
  mediaConnected: true; muted: boolean; durationMs: number; observedAtMs: number;
};
export function activeCallOverlayDecision(input: {
  featureEnabled: boolean; controllerIntegrated: boolean; optedIn: boolean; permissionGranted: boolean;
  accountId: string; foreground: boolean; call: ConfirmedActiveCallSnapshot | null; nowMs: number;
}): {show:false} | {show:true; ttlMs:number; durationMs:number; muted:boolean} {
  const call = input.call;
  if (!input.featureEnabled || !input.controllerIntegrated || !input.optedIn || !input.permissionGranted ||
      input.foreground || !call || !call.id || call.accountId !== input.accountId || call.status !== "ACTIVE" ||
      call.mediaConnected !== true || typeof call.muted !== "boolean" || !Number.isFinite(call.durationMs) ||
      call.durationMs < 0 || !Number.isFinite(call.observedAtMs) || !Number.isFinite(input.nowMs) ||
      input.nowMs < call.observedAtMs || input.nowMs - call.observedAtMs >= MAX_BACKGROUND_WAIT_LEASE_MS) return {show:false};
  const age = input.nowMs - call.observedAtMs;
  return {show:true,ttlMs:MAX_BACKGROUND_WAIT_LEASE_MS-age,durationMs:call.durationMs+age,muted:call.muted};
}
/** Derive from the actual accepted call plus the registered local SDK controller,
 * not page/screen visibility, signaling alone, or an enabled-looking button. */
export function confirmedActiveOverlaySnapshot(input: {
  accountId: string;
  call: { id: string; status: string; mode: string; provider: string; startedAt?: string | null } | null;
  controller: { callId: string; mediaConnected: boolean; microphoneEnabled: boolean } | null;
  stoppedCallId: string | null;
  nowMs: number;
}): ConfirmedActiveCallSnapshot | null {
  const { call, controller, nowMs } = input;
  if (!input.accountId || !call || !controller || !call.id || controller.callId !== call.id ||
      call.status !== "ACTIVE" || (call.provider !== "LIVEKIT_LOCAL" && call.provider !== "P2P") ||
      (call.mode !== "AUDIO" && call.mode !== "VIDEO") || input.stoppedCallId === call.id ||
      controller.mediaConnected !== true || typeof controller.microphoneEnabled !== "boolean" ||
      !call.startedAt || !Number.isFinite(nowMs)) return null;
  const start = Date.parse(call.startedAt);
  if (!Number.isFinite(start) || start > nowMs) return null;
  return {id:call.id,accountId:input.accountId,mode:call.mode,status:"ACTIVE",
    mediaConnected:true,muted:!controller.microphoneEnabled,durationMs:nowMs-start,observedAtMs:nowMs};
}