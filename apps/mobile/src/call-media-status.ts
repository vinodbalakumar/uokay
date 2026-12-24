export type CallMediaMode = "AUDIO" | "VIDEO";

export function callMediaStatusLabel(
  connection: string,
  mode: CallMediaMode,
  remoteAudioSubscribed: boolean,
  remoteVideoSubscribed: boolean,
): string {
  if (connection === "reconnecting" || connection === "signalReconnecting") return "Reconnecting call media…";
  if (connection !== "connected") return "Connecting call media…";
  if (!remoteAudioSubscribed) return "Waiting for the other person’s audio…";
  if (mode === "AUDIO") return "Remote audio track ready";
  return remoteVideoSubscribed ? "Remote audio and video tracks ready" : "Remote audio track ready; waiting for video.";
}
