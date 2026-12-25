/** Display-only privacy gate. No face identifiers, pixels, recording, or transport redaction. */
export const MAX_FRAME_SAMPLE_AGE_MS = 900;
export type DecodedFaceSample = { facePresent: boolean; ageMs: number };
export type DecodedFacePair = { local: DecodedFaceSample | null; remote: DecodedFaceSample | null };

export function faceGateEnabled(value: string | undefined): boolean {
  return value === "1";
}

function freshPresent(value: unknown): value is DecodedFaceSample {
  if (!value || typeof value !== "object") return false;
  const sample = value as Partial<DecodedFaceSample>;
  return sample.facePresent === true && typeof sample.ageMs === "number" && Number.isFinite(sample.ageMs) &&
    sample.ageMs >= 0 && sample.ageMs <= MAX_FRAME_SAMPLE_AGE_MS;
}

/** Both observed camera tracks must have a fresh face rectangle in the current generation. */
export function deriveDecodedFaceRenderGate(input: {
  enabled: boolean;
  eligible: boolean;
  matchingGeneration: boolean;
  pair: unknown;
}): boolean {
  if (!input.enabled) return true; // normal builds are unchanged, not privacy-enabled
  if (!input.eligible || !input.matchingGeneration || !input.pair || typeof input.pair !== "object") return false;
  const pair = input.pair as Partial<DecodedFacePair>;
  return freshPresent(pair.local) && freshPresent(pair.remote);
}

/** Track replacement, camera mute, reconnect, background or call end invalidates earlier samples. */
export function faceObservationKey(input: {
  callId: string; localTrackId: string | null; remoteTrackId: string | null;
  remotePcId: number | null; remoteParticipantSid: string | null;
  eligible: boolean;
}): string | null {
  if (!input.eligible || !input.callId || !input.localTrackId || !input.remoteTrackId ||
      input.localTrackId === input.remoteTrackId || !input.remoteParticipantSid || input.remotePcId === null || !Number.isSafeInteger(input.remotePcId) || input.remotePcId < 0 || input.remotePcId > 2147483647) return null;
  return JSON.stringify([input.callId, input.localTrackId, input.remoteTrackId, input.remotePcId, input.remoteParticipantSid]);
}
