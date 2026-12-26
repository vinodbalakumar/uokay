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

/** Native-only playback service; unsupported platforms fail closed. */
export async function startRoomListenerBackgroundAudio(_roomId: string): Promise<CallBackgroundAudioReadiness> {
  return { ready: false, reason: "unsupported-platform" };
}

export async function stopRoomListenerBackgroundAudio(_roomId: string): Promise<void> {}

export function subscribeRoomListenerBackgroundAudioStopped(_roomId: string, _onStopped: () => void): () => void {
  return () => undefined;
}
