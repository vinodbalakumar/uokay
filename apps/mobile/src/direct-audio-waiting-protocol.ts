import {
  DIRECT_AUDIO_WAITING_PROTOCOL,
  type DirectAudioWaitingCapability,
  type MatchPreferences,
} from "@uokay/contracts";

export function isDirectAudioWaitingCapability(value: unknown): value is DirectAudioWaitingCapability {
  if (value === null || typeof value !== "object") return false;
  const capability = value as { protocol?: unknown; available?: unknown };
  return capability.protocol === DIRECT_AUDIO_WAITING_PROTOCOL && capability.available === true;
}

/** Unknown routes, stale server responses, and network errors all disable this opt-in. */
export async function readDirectAudioWaitingReadiness(
  read: () => Promise<unknown>,
): Promise<boolean> {
  try {
    return isDirectAudioWaitingCapability(await read());
  } catch {
    return false;
  }
}

/** Keep false out of the payload: older API DTOs reject unknown properties. */
export function waitingRoomJoinBody(mode: "AUDIO" | "VIDEO", directAudioJoin = false) {
  return directAudioJoin && mode === "AUDIO" ? { mode, directAudioJoin: true } : { mode };
}

/** Only an explicit Join Audio Waiting Room action adds the versioned protocol. */
export function randomMatchBody(preferences: MatchPreferences, directAudioWaitingJoin = false) {
  return {
    ...preferences,
    ...(directAudioWaitingJoin && preferences.mode === "AUDIO"
      ? { directAudioWaitingProtocol: DIRECT_AUDIO_WAITING_PROTOCOL }
      : {}),
  };
}
