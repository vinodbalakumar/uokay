/**
 * Restricted playback authorization boundary for future QA recording artifact repository.
 * No playback route is registered, and the runtime readiness constant stays false.
 */
export const QA_AUDIO_PLAYBACK_READY = false;
export const QA_AUDIO_PLAYBACK_TTL_SECONDS = 60;

export type QaRecordingArtifact = {
  id: string;
  objectKey: string;
  state: "PENDING" | "COMPLETE" | "FAILED" | "DELETING" | "DELETED";
  expiresAt: Date;
  audioOnlyVerified: boolean;
  privateStorageVerified: boolean;
};
type PlaybackDependencies = {
  audit: (event: { adminId: string; artifactId: string; action: "QA_RECORDING_PLAYBACK_REQUEST" }) => Promise<void>;
  /** Storage implementation must enforce private object and bounded expiry; never return permanent public URI. */
  signPrivateRead: (objectKey: string, expiresIn: number) => Promise<string>;
};
export async function issueQaRecordingPlayback(input: {
  admin: { id: string; role: string };
  artifact: QaRecordingArtifact;
  now: Date;
}, dependencies: PlaybackDependencies): Promise<{ url: string; expiresIn: number }> {
  if (!QA_AUDIO_PLAYBACK_READY || input.admin.role !== "ADMIN") throw new Error("Recording playback unavailable.");
  return issueVerifiedQaRecordingPlayback(input, dependencies);
}
/** Internal policy for mocked staging/security tests; runtime caller must enforce hard readiness. */
export async function issueVerifiedQaRecordingPlayback(input: {
  admin: { id: string; role: string };
  artifact: QaRecordingArtifact;
  now: Date;
}, dependencies: PlaybackDependencies): Promise<{ url: string; expiresIn: number }> {
  const { admin, artifact, now } = input;
  if (admin.role !== "ADMIN" || !admin.id || !artifact.id ||
      artifact.state !== "COMPLETE" || !artifact.audioOnlyVerified || !artifact.privateStorageVerified ||
      !/^qa-audio\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.ogg$/.test(artifact.objectKey)) {
    throw new Error("Recording playback unavailable.");
  }
  const secondsRemaining = Math.floor((artifact.expiresAt.getTime() - now.getTime()) / 1000);
  const expiresIn = Math.min(QA_AUDIO_PLAYBACK_TTL_SECONDS, secondsRemaining);
  if (!Number.isFinite(expiresIn) || expiresIn <= 0) throw new Error("Recording playback unavailable.");
  // If audit write fails, do not release any signed access.
  await dependencies.audit({ adminId: admin.id, artifactId: artifact.id, action: "QA_RECORDING_PLAYBACK_REQUEST" });
  const url = await dependencies.signPrivateRead(artifact.objectKey, expiresIn);
  const parsed = new URL(url);
  if (parsed.protocol !== "https:" || parsed.username || parsed.password || !parsed.search || parsed.hash) {
    throw new Error("Recording playback unavailable.");
  }
  return { url, expiresIn };
}
