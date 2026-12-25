import { useEffect, useRef, useState } from "react";
import { AppState, NativeModules, Platform } from "react-native";
import {
  deriveDecodedFaceRenderGate,
  faceGateEnabled,
  faceObservationKey,
  MAX_FRAME_SAMPLE_AGE_MS,
} from "./video-face-render-gate";

type TrackInfo = { id: string; _peerConnectionId?: number; remote?: boolean };
type Bridge = {
  observe(generation: string, localId: string, remoteId: string, remotePcId: number): Promise<boolean>;
  samples(generation: string): Promise<unknown>;
  stop(generation: string): Promise<void>;
};
let nextGeneration = 0;

function nativeBridge(): Bridge | undefined {
  if (Platform.OS !== "android" && Platform.OS !== "ios") return undefined;
  return NativeModules.UOkayFacePresence as Bridge | undefined;
}

export function useVideoFaceRenderGate(input: {
  callId: string;
  eligible: boolean;
  local: TrackInfo | undefined;
  remote: TrackInfo | undefined;
  remoteParticipantSid: string | null;
}): { enabled: boolean; open: boolean } {
  // Native registration also requires this explicit QA build flag.
  const enabled = faceGateEnabled(process.env.EXPO_PUBLIC_UOKAY_FACE_GATE);
  const remotePcId = input.remote?.remote === true && Number.isSafeInteger(input.remote._peerConnectionId)
    ? input.remote._peerConnectionId ?? null : null;
  const localId = input.local?.remote === false ? input.local.id : null;
  const remoteId = input.remote?.remote === true ? input.remote.id : null;
  const [activation, setActivation] = useState(0);
  const signature = faceObservationKey({
    callId: input.callId, localTrackId: localId, remoteTrackId: remoteId,
    remotePcId, remoteParticipantSid: input.remoteParticipantSid, eligible: input.eligible,
  });
  const versionRef = useRef<{ signature: string | null; epoch: number }>({ signature: null, epoch: 0 });
  if (versionRef.current.signature !== signature) {
    versionRef.current = { signature, epoch: versionRef.current.epoch + 1 };
  }
  const key = signature ? JSON.stringify([signature, versionRef.current.epoch, activation]) : null;
  const [sample, setSample] = useState<{ key: string; validUntil: number; pair: unknown } | null>(null);
  useEffect(() => {
    if (!enabled) return;
    const subscription = AppState.addEventListener("change", state => {
      if (state !== "active") {
        // Distinguish even quickly batched inactive -> active transitions.
        setSample(null);
        setActivation(value => value + 1);
      }
    });
    return () => subscription.remove();
  }, [enabled]);
  const keyRef = useRef(key);
  keyRef.current = key;
  useEffect(() => {
    if (!enabled || !key || !localId || !remoteId || remotePcId === null) return;
    const module = nativeBridge();
    if (!module) return;
    const generation = "uokay-face-" + (++nextGeneration);
    let active = true, attached = false, busy = false;
    let lastAttachAttempt = -1000;
    const tick = async () => {
      if (!active || busy) return;
      busy = true;
      const start = performance.now();
      try {
        if (!attached && start - lastAttachAttempt >= 1_000) {
          lastAttachAttempt = start;
          attached = await module.observe(generation, localId, remoteId, remotePcId);
          if (!active) { await module.stop(generation); return; }
        }
        if (!attached) return;
        const pair = await module.samples(generation);
        if (!active || keyRef.current !== key) return;
        if (!pair || typeof pair !== "object") {
          attached = false; // e.g. native lifecycle cleared its observers on lock
          setSample(null);
          return;
        }
        // Native ages include detector processing time. Also charge the full
        // request round-trip to prevent old in-flight samples reopening video.
        const elapsed = Math.max(0, performance.now() - start);
        const data = pair as { local?: { facePresent?: unknown; ageMs?: unknown }; remote?: { facePresent?: unknown; ageMs?: unknown } };
        const localAge = typeof data.local?.ageMs === "number" && Number.isFinite(data.local.ageMs) && data.local.ageMs >= 0 ? data.local.ageMs + elapsed : Infinity;
        const remoteAge = typeof data.remote?.ageMs === "number" && Number.isFinite(data.remote.ageMs) && data.remote.ageMs >= 0 ? data.remote.ageMs + elapsed : Infinity;
        const candidate = {
          local: { facePresent: data.local?.facePresent, ageMs: localAge },
          remote: { facePresent: data.remote?.facePresent, ageMs: remoteAge },
        };
        const freshness = MAX_FRAME_SAMPLE_AGE_MS - Math.max(localAge, remoteAge);
        setSample({ key, pair: candidate, validUntil: performance.now() + Math.max(0, freshness) });
      } catch {
        if (active && keyRef.current === key) { attached = false; setSample(null); }
      } finally { busy = false; }
    };
    void tick();
    const timer = setInterval(() => {
      // Even if a native request stalls, expire previous positive observations.
      setSample(current => current && current.validUntil <= performance.now() ? null : current);
      void tick();
    }, 150);
    return () => {
      active = false;
      clearInterval(timer);
      void module.stop(generation).catch(() => undefined);
    };
  }, [enabled, key, localId, remoteId, remotePcId]);
  const open = deriveDecodedFaceRenderGate({
    enabled, eligible: key !== null,
    matchingGeneration: Boolean(key && sample?.key === key && sample.validUntil > performance.now()),
    pair: sample?.pair,
  });
  return { enabled, open };
}
