import { jest } from "@jest/globals";
import type { PrismaService } from "./prisma.service.js";
import { CallRecordingConsentService } from "./call-recording-consent.service.js";
import { CALL_RECORDING_CONSENT_PURPOSE, CALL_RECORDING_CONSENT_VERSION } from "./call-recording-policy.js";

describe("CallRecordingConsentService", () => {
  const userFindFirst = jest.fn<(...args: unknown[]) => Promise<{ id: string } | null>>();
  const eventFindFirst = jest.fn<(...args: unknown[]) => Promise<{ action: "GRANTED" | "REVOKED"; version: string; purpose: string; createdAt: Date; revision: number } | null>>();
  const eventCreate = jest.fn<(...args: unknown[]) => Promise<unknown>>();
  const callFindFirst = jest.fn<(...args: unknown[]) => Promise<unknown>>();
  const queryRaw = jest.fn<(...args: unknown[]) => Promise<unknown[]>>();
  const tx = {
    $queryRaw: queryRaw,
    user: { findFirst: userFindFirst },
    callRecordingConsentEvent: { findFirst: eventFindFirst, create: eventCreate },
  };
  const transaction = jest.fn(async (operation: (value: typeof tx) => Promise<unknown>) => operation(tx));
  const prisma = {
    user: { findFirst: userFindFirst },
    callRecordingConsentEvent: { findFirst: eventFindFirst, create: eventCreate },
    callSession: { findFirst: callFindFirst },
    $transaction: transaction,
  } as unknown as PrismaService;
  const service = new CallRecordingConsentService(prisma);

  beforeEach(() => {
    jest.clearAllMocks();
    userFindFirst.mockResolvedValue({ id: "user-a" });
    eventFindFirst.mockResolvedValue(null);
    eventCreate.mockResolvedValue({});
    queryRaw.mockResolvedValue([]);
  });

  it("defaults an account with no history to opted out", async () => {
    await expect(service.getConsent("user-a")).resolves.toEqual({
      enabled: false,
      currentVersion: CALL_RECORDING_CONSENT_VERSION,
      purpose: CALL_RECORDING_CONSENT_PURPOSE,
      changedAt: null,
    });
  });

  it("accepts only an affirmative grant for the exact current version and purpose", async () => {
    await expect(service.grantConsent("user-a", "stale", CALL_RECORDING_CONSENT_PURPOSE)).rejects.toMatchObject({ response: { code: "CALL_RECORDING_CONSENT_VERSION_STALE" } });
    expect(transaction).not.toHaveBeenCalled();
  });

  it("appends a grant under the user row lock with the next event revision", async () => {
    eventFindFirst.mockResolvedValue({ action: "REVOKED", version: "1", purpose: CALL_RECORDING_CONSENT_PURPOSE, createdAt: new Date(), revision: 4 });
    await service.grantConsent("user-a", CALL_RECORDING_CONSENT_VERSION, CALL_RECORDING_CONSENT_PURPOSE);
    expect(queryRaw).toHaveBeenCalledTimes(1);
    expect(eventCreate).toHaveBeenCalledWith({ data: {
      userId: "user-a",
      revision: 5,
      action: "GRANTED",
      version: CALL_RECORDING_CONSENT_VERSION,
      purpose: CALL_RECORDING_CONSENT_PURPOSE,
    } });
  });

  it("appends revocation and keeps actual recording unavailable even with both grants", async () => {
    await service.revokeConsent("user-a");
    expect(eventCreate).toHaveBeenCalledWith({ data: expect.objectContaining({ action: "REVOKED" }) });

    callFindFirst.mockResolvedValue({
      status: "ACTIVE",
      initiatorId: "user-a",
      receiverId: "user-b",
      initiator: { id: "user-a", callRecordingConsentEvents: [{ action: "GRANTED", version: CALL_RECORDING_CONSENT_VERSION, purpose: CALL_RECORDING_CONSENT_PURPOSE }] },
      receiver: { id: "user-b", callRecordingConsentEvents: [{ action: "GRANTED", version: CALL_RECORDING_CONSENT_VERSION, purpose: CALL_RECORDING_CONSENT_PURPOSE }] },
    });
    await expect(service.readinessForCall("user-a", "call-a")).resolves.toMatchObject({ eligible: false, reason: "INFRASTRUCTURE_NOT_READY", mediaScope: "AUDIO_ONLY" });
  });
});
