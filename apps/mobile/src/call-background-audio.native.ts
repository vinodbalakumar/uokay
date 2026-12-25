import { NativeEventEmitter, NativeModules, Platform } from "react-native";

export type CallBackgroundAudioReadiness =
  | { ready: true }
  | { ready: false; reason: string };

type AndroidBackgroundAudioBridge = {
  start(callId: string): Promise<CallBackgroundAudioReadiness>;
  stop(callId: string): Promise<void>;
  addListener(eventName: string): void;
  removeListeners(count: number): void;
};

function bridge(): AndroidBackgroundAudioBridge | undefined {
  return NativeModules.UOkayCallBackgroundAudio as AndroidBackgroundAudioBridge | undefined;
}

/** Call only for the audio portion of accepted calls, with a foreground activity and microphone permission. */
export async function startCallBackgroundAudio(callId: string): Promise<CallBackgroundAudioReadiness> {
  if (!callId.trim()) return { ready: false, reason: "invalid-call" };
  // iOS background audio mode is declared in native configuration; LiveKit
  // must still establish AVAudioSession and actual microphone capture.
  if (Platform.OS === "ios") return { ready: true };
  if (Platform.OS !== "android") return { ready: false, reason: "unsupported-platform" };
  const module = bridge();
  if (!module) return { ready: false, reason: "native-module-unavailable" };
  try {
    const status = await module.start(callId);
    return status?.ready === true ? { ready: true } :
      { ready: false, reason: (status && !status.ready ? status.reason : undefined) ?? "foreground-service-unavailable" };
  } catch {
    return { ready: false, reason: "foreground-service-unavailable" };
  }
}

export async function stopCallBackgroundAudio(callId: string): Promise<void> {
  if (Platform.OS === "android") await bridge()?.stop(callId);
}

export function subscribeCallBackgroundAudioStopped(callId: string, onStopped: () => void): () => void {
  const module = Platform.OS === "android" ? bridge() : undefined;
  if (!module) return () => undefined;
  const subscription = new NativeEventEmitter(module).addListener(
    "UOkayCallBackgroundAudioStopped",
    (stoppedId: unknown) => { if (stoppedId === callId) onStopped(); },
  );
  return () => subscription.remove();
}
