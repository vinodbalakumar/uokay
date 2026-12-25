import { EgressClient, EncodedFileOutput, EncodedFileType } from "livekit-server-sdk";
import { randomUUID } from "node:crypto";
import { hasCurrentCallRecordingConsent, type ConsentSnapshot } from "./call-recording-policy.js";

/** Source-only until durable per-call consent, both-client indicator acknowledgments,
 * stop reconciliation and private playback/retention have passed device QA. */
export const QA_AUDIO_RECORDING_RUNTIME_READY = false;

export type QaRecordingParticipant = {
  userId: string;
  sessionId: string;
  accountConsent: ConsentSnapshot;
  /** This affirmation must come from the authenticated current session for this call. */
  affirmation: { callId: string; sessionId: string; indicatorAcknowledged: boolean } | null;
};
export function qaRecordingEligible(input: {
  runtimeReady: boolean; enabled: boolean; callId: string; active: boolean; provider: string;
  allowedPair: readonly string[]; participants: readonly QaRecordingParticipant[];
}): boolean {
  const { participants, allowedPair } = input;
  return input.runtimeReady && input.enabled && input.active && input.provider === "LIVEKIT_LOCAL"
    && participants.length === 2 && allowedPair.length === 2
    && new Set(participants.map(p => p.userId)).size === 2 && new Set(allowedPair).size === 2
    && participants.every(p => allowedPair.includes(p.userId) && !!p.sessionId
      && hasCurrentCallRecordingConsent(p.accountConsent)
      && p.affirmation?.callId === input.callId
      && p.affirmation.sessionId === p.sessionId
      && p.affirmation.indicatorAcknowledged === true);
}

type EgressApi = Pick<EgressClient, "startRoomCompositeEgress" | "stopEgress" | "listEgress">;

/** Private artifact identifier; never use the object path as a public playback URL. */
export function newQaAudioRecordingKey(): string {
  return `qa-audio/${randomUUID()}.ogg`;
}

/** Audio-only SDK boundary. No custom template, video, web, image, streaming or public URL output.
 * Egress worker must be separately configured to write exclusively to approved private storage.
 * This adapter is deliberately not wired to runtime or exposed by any HTTP handler yet. */
export class QaAudioEgress {
  constructor(private readonly client: EgressApi) {}

  async start(roomName: string, objectKey: string) {
    if (!/^[a-zA-Z0-9_-]{1,128}$/.test(roomName) ||
      !/^qa-audio\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.ogg$/.test(objectKey)) {
      throw new Error("Invalid QA egress target.");
    }
    return this.client.startRoomCompositeEgress(roomName, new EncodedFileOutput({
      fileType: EncodedFileType.OGG,
      filepath: objectKey,
      disableManifest: true,
    }), { audioOnly: true, videoOnly: false });
  }

  async stop(egressId: string) {
    return this.client.stopEgress(egressId);
  }

  /** Resolve timed-out or uncertain start requests by room; never blindly retry a start. */
  async activeForRoom(roomName: string) {
    return this.client.listEgress({ roomName, active: true });
  }
}
