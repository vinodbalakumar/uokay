export const CALL_RECORDING_CONSENT_VERSION = "1";
export const CALL_RECORDING_CONSENT_PURPOSE = "Audio-only call recordings may be retained for restricted safety and moderation review. Recordings are not video or screen captures, and no one may listen live through this feature.";

export type ConsentSnapshot = {
  action: "GRANTED" | "REVOKED";
  version: string;
  purpose: string;
} | null;

export type RecordingInfrastructureReadiness = {
  egressDeployed: boolean;
  encryptedStorageApproved: boolean;
  encryptionInTransitVerified: boolean;
  encryptionAtRestVerified: boolean;
  retentionAndDeletionVerified: boolean;
  moderationAccessAuditVerified: boolean;
};

// No Egress or protected recording storage is implemented or verified here.
// These defaults intentionally cannot be overridden by deployment environment variables.
export const CALL_RECORDING_INFRASTRUCTURE_READINESS: RecordingInfrastructureReadiness = Object.freeze({
  egressDeployed: false,
  encryptedStorageApproved: false,
  encryptionInTransitVerified: false,
  encryptionAtRestVerified: false,
  retentionAndDeletionVerified: false,
  moderationAccessAuditVerified: false,
});

export type RecordingReadinessDecision = {
  eligible: boolean;
  reason: "CALL_NOT_ACTIVE" | "PARTICIPANTS_NOT_CONFIRMED" | "CONSENT_REQUIRED" | "INFRASTRUCTURE_NOT_READY" | "READY";
  mediaScope: "AUDIO_ONLY";
};

export function hasCurrentCallRecordingConsent(snapshot: ConsentSnapshot): boolean {
  return snapshot?.action === "GRANTED"
    && snapshot.version === CALL_RECORDING_CONSENT_VERSION
    && snapshot.purpose === CALL_RECORDING_CONSENT_PURPOSE;
}

export function evaluateCallRecordingReadiness(input: {
  callStatus: string;
  participants: Array<{ userId: string; consent: ConsentSnapshot }>;
  infrastructure: RecordingInfrastructureReadiness;
}): RecordingReadinessDecision {
  const result = (reason: RecordingReadinessDecision["reason"]): RecordingReadinessDecision => ({
    eligible: reason === "READY",
    reason,
    mediaScope: "AUDIO_ONLY",
  });
  if (input.callStatus !== "ACTIVE") return result("CALL_NOT_ACTIVE");
  if (input.participants.length !== 2 || input.participants[0]?.userId === input.participants[1]?.userId) {
    return result("PARTICIPANTS_NOT_CONFIRMED");
  }
  if (!input.participants.every((participant) => hasCurrentCallRecordingConsent(participant.consent))) {
    return result("CONSENT_REQUIRED");
  }
  if (!Object.values(input.infrastructure).every(Boolean)) return result("INFRASTRUCTURE_NOT_READY");
  return result("READY");
}
