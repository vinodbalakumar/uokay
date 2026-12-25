import { jest } from "@jest/globals";
import { EncodedFileType } from "livekit-server-sdk";
import { CALL_RECORDING_CONSENT_PURPOSE, CALL_RECORDING_CONSENT_VERSION } from "./call-recording-policy.js";
import { QaAudioEgress, QA_AUDIO_RECORDING_RUNTIME_READY, newQaAudioRecordingKey, qaRecordingEligible } from "./qa-audio-egress.js";

const participant = (userId: string) => ({
  userId, sessionId: userId + "-session",
  accountConsent: { action: "GRANTED" as const, purpose: CALL_RECORDING_CONSENT_PURPOSE, version: CALL_RECORDING_CONSENT_VERSION },
  affirmation: { callId: "call", sessionId: userId + "-session", indicatorAcknowledged: true },
});
const valid = () => ({
  runtimeReady: true, enabled: true, callId: "call", active: true, provider: "LIVEKIT_LOCAL",
  allowedPair: ["a", "b"], participants: [participant("a"), participant("b")],
});

describe("QA audio-only Egress safety boundary", () => {
  it("is hard disabled at runtime", () => {
    expect(QA_AUDIO_RECORDING_RUNTIME_READY).toBe(false);
    expect(qaRecordingEligible({ ...valid(), runtimeReady: QA_AUDIO_RECORDING_RUNTIME_READY })).toBe(false);
  });
  it("requires exact QA pair, current account grants and distinct participants", () => {
    expect(qaRecordingEligible(valid())).toBe(true);
    expect(qaRecordingEligible({ ...valid(), allowedPair: ["a", "c"] })).toBe(false);
    expect(qaRecordingEligible({ ...valid(), participants: [participant("a"), participant("a")] })).toBe(false);
  });
  it("rejects admin OFF, terminal and non-LiveKit calls", () => {
    expect(qaRecordingEligible({ ...valid(), enabled: false })).toBe(false);
    expect(qaRecordingEligible({ ...valid(), active: false })).toBe(false);
    expect(qaRecordingEligible({ ...valid(), provider: "P2P" })).toBe(false);
  });
  it("rejects legacy clients and missing, stale or withdrawn call affirmation", () => {
    const b = participant("b");
    expect(qaRecordingEligible({ ...valid(), participants: [participant("a"), { ...b, affirmation: null }] })).toBe(false);
    expect(qaRecordingEligible({ ...valid(), participants: [participant("a"), { ...b, sessionId: "new" }] })).toBe(false);
    expect(qaRecordingEligible({ ...valid(), participants: [participant("a"), { ...b, affirmation: { ...b.affirmation, indicatorAcknowledged: false } }] })).toBe(false);
    expect(qaRecordingEligible({ ...valid(), participants: [participant("a"), { ...b, accountConsent: null }] })).toBe(false);
  });
  it("starts only an OGG audio file and explicitly requests no video", async () => {
    const start = jest.fn(async (..._args: unknown[]) => ({ egressId: "egress" }));
    const stop = jest.fn(async (..._args: unknown[]) => ({}));
    const list = jest.fn(async (..._args: unknown[]) => []);
    const sdk = new QaAudioEgress({ startRoomCompositeEgress: start, stopEgress: stop, listEgress: list } as unknown as ConstructorParameters<typeof QaAudioEgress>[0]);
    const key = newQaAudioRecordingKey();
    await sdk.start("call-room", key);
    expect(start).toHaveBeenCalledWith("call-room", expect.objectContaining({ fileType: EncodedFileType.OGG, filepath: key, disableManifest: true }), { audioOnly: true, videoOnly: false });
    await sdk.stop("egress");
    expect(stop).toHaveBeenCalledWith("egress");
    await sdk.activeForRoom("call-room");
    expect(list).toHaveBeenCalledWith({ roomName: "call-room", active: true });
    await expect(sdk.start("call-room", "https://public.example/file")).rejects.toThrow();
    expect(start).toHaveBeenCalledTimes(1);
  });
});
