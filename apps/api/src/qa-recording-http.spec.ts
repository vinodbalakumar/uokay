import { jest } from "@jest/globals";
import type { PrismaService } from "./prisma.service.js";
import type { CallRecordingConsentService } from "./call-recording-consent.service.js";
jest.unstable_mockModule("./user-auth.guard.js", () => ({ UserAuthGuard: class MockUserAuthGuard {} }));
jest.unstable_mockModule("./prisma.service.js", () => ({ PrismaService: class MockPrismaService {} }));
jest.unstable_mockModule("./call-recording-consent.service.js", () => ({ CallRecordingConsentService: class MockConsent {} }));
const { CallRecordingReadinessController } = await import("./call-recording-consent.controller.js");
const actor = {sub:"user",sid:"session",typ:"user" as const};
const callId = "00000000-0000-4000-8000-000000000001";

describe("QA recording call HTTP contract", () => {
  it("retains legacy readiness fields and provides explicit OFF/no offer", async () => {
    const readinessForCall = jest.fn(async (..._args:unknown[])=>({eligible:false,reason:"INFRASTRUCTURE_NOT_READY",mediaScope:"AUDIO_ONLY"}));
    const tx = jest.fn();
    const controller = new CallRecordingReadinessController({readinessForCall} as unknown as CallRecordingConsentService, {$transaction:tx} as unknown as PrismaService);
    expect((await controller.readiness(actor,callId)).data).toMatchObject({
      eligible:false, reason:"INFRASTRUCTURE_NOT_READY", mediaScope:"AUDIO_ONLY",
      qaRecording:{ready:false,canOffer:false,state:"OFF",canWithdraw:false},
    });
    expect(readinessForCall).toHaveBeenCalledWith(actor.sub,callId);
    expect(tx).not.toHaveBeenCalled();
  });
  it("affirmative HTTP request cannot bypass hard recording gate", async () => {
    const tx = jest.fn();
    const controller = new CallRecordingReadinessController({} as CallRecordingConsentService, {$transaction:tx} as unknown as PrismaService);
    await expect(controller.affirm(actor,callId,{accepted:true,indicatorAcknowledged:true,version:"1",purpose:"explicit"})).rejects.toMatchObject({status:409});
    expect(tx).not.toHaveBeenCalled();
  });
});
