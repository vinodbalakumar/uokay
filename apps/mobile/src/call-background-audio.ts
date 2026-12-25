export type CallBackgroundAudioReadiness =
  | { ready: true }
  | { ready: false; reason: string };

export async function startCallBackgroundAudio(_callId: string): Promise<CallBackgroundAudioReadiness> {
  return { ready: false, reason: "unsupported-platform" };
}

export async function stopCallBackgroundAudio(_callId: string): Promise<void> {}

export function subscribeCallBackgroundAudioStopped(_callId: string, _onStopped: () => void): () => void {
  return () => undefined;
}
