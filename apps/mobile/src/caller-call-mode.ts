import type { CallMode } from "@uokay/contracts";

export type CallerCallPreferences = { audioCallsEnabled?: boolean; videoCallsEnabled?: boolean };

/** Direct-call API checks the initiator's own availability as well as the target's. */
export function callerAllowsCallMode(caller: CallerCallPreferences | null | undefined, mode: CallMode): boolean {
  return (mode === "AUDIO" ? caller?.audioCallsEnabled : caller?.videoCallsEnabled) === true;
}

export function callerCallModeDisabledHint(mode: CallMode): string {
  return `${mode === "AUDIO" ? "Audio" : "Video"} calls are off in your Call Settings.`;
}
