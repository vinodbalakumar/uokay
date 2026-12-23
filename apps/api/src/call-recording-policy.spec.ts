import {
  CALL_RECORDING_CONSENT_PURPOSE,
  CALL_RECORDING_CONSENT_VERSION,
  evaluateCallRecordingReadiness,
  type RecordingInfrastructureReadiness,
} from "./call-recording-policy.js";

const readyInfrastructure: RecordingInfrastructureReadiness = {
  egressDeployed: true,
  encryptedStorageApproved: true,
  encryptionInTransitVerified: true,
  encryptionAtRestVerified: true,
  retentionAndDeletionVerified: true,
  moderationAccessAuditVerified: true,
};
const granted = { action: "GRANTED" as const, version: CALL_RECORDING_CONSENT_VERSION, purpose: CALL_RECORDING_CONSENT_PURPOSE };

describe("call recording readiness policy", () => {
  it("fails closed for an existing account with no consent history", () => {
    expect(evaluateCallRecordingReadiness({
      callStatus: "ACTIVE",
      participants: [{ userId: "a", consent: null }, { userId: "b", consent: granted }],
      infrastructure: readyInfrastructure,
    })).toMatchObject({ eligible: false, reason: "CONSENT_REQUIRED", mediaScope: "AUDIO_ONLY" });
  });

  it("requires both distinct active-call participants to have the current version and purpose", () => {
    expect(evaluateCallRecordingReadiness({ callStatus: "RINGING", participants: [{ userId: "a", consent: granted }, { userId: "b", consent: granted }], infrastructure: readyInfrastructure })).toMatchObject({ eligible: false, reason: "CALL_NOT_ACTIVE" });
    expect(evaluateCallRecordingReadiness({ callStatus: "ACTIVE", participants: [{ userId: "a", consent: granted }], infrastructure: readyInfrastructure })).toMatchObject({ eligible: false, reason: "PARTICIPANTS_NOT_CONFIRMED" });
    expect(evaluateCallRecordingReadiness({ callStatus: "ACTIVE", participants: [{ userId: "a", consent: granted }, { userId: "b", consent: { ...granted, version: "old" } }], infrastructure: readyInfrastructure })).toMatchObject({ eligible: false, reason: "CONSENT_REQUIRED" });
    expect(evaluateCallRecordingReadiness({ callStatus: "ACTIVE", participants: [{ userId: "a", consent: granted }, { userId: "b", consent: { ...granted, action: "REVOKED" } }], infrastructure: readyInfrastructure })).toMatchObject({ eligible: false, reason: "CONSENT_REQUIRED" });
  });

  it("fails closed until every recording infrastructure safeguard is verified", () => {
    expect(evaluateCallRecordingReadiness({
      callStatus: "ACTIVE",
      participants: [{ userId: "a", consent: granted }, { userId: "b", consent: granted }],
      infrastructure: { ...readyInfrastructure, encryptedStorageApproved: false },
    })).toMatchObject({ eligible: false, reason: "INFRASTRUCTURE_NOT_READY" });
  });

  it("reports audio-only eligibility only when consent and every safeguard are present", () => {
    expect(evaluateCallRecordingReadiness({
      callStatus: "ACTIVE",
      participants: [{ userId: "a", consent: granted }, { userId: "b", consent: granted }],
      infrastructure: readyInfrastructure,
    })).toEqual({ eligible: true, reason: "READY", mediaScope: "AUDIO_ONLY" });
  });
});
