import { jest } from "@jest/globals";
import { CallsService } from "./calls.service.js";
import type { PrismaService } from "./prisma.service.js";

const viewerId = "d5192b92-d6d8-4f1b-a693-1fc13bb8b5a7";
const otherId = "9bcba31e-4882-4750-8fe0-75dd335c9247";

function user(id: string, nickname: string) {
  return {
    id,
    phoneE164: "+919876543210",
    countryCode: "+91",
    dateOfBirth: new Date("1990-01-01T00:00:00.000Z"),
    nickname,
    avatarUrl: null,
    bio: null,
    languages: ["English"],
    interests: ["Music"],
    gender: "MALE" as const,
    callAvailability: "AUDIO" as const,
    audioCallsEnabled: true,
    videoCallsEnabled: true,
    defaultAvatarId: null,
    status: "ACTIVE" as const,
    isDevelopmentSeed: false,
    acceptedTermsAt: new Date("2026-01-01T00:00:00.000Z"),
    acceptedTermsVersion: "1.0",
    lastSeenAt: null,
    createdAt: new Date("2026-01-01T00:00:00.000Z"),
    updatedAt: new Date("2026-01-01T00:00:00.000Z"),
  };
}

function call(initiatorId: string, receiverId: string, status: "QUEUED" | "RINGING" | "ACTIVE" | "ENDED" | "CANCELLED" = "ENDED") {
  const initiator = user(initiatorId, initiatorId === viewerId ? "Viewer" : "Other member");
  const receiver = user(receiverId, receiverId === viewerId ? "Viewer" : "Other member");
  return {
    id: `call-${initiatorId}-${receiverId}`,
    initiatorId,
    receiverId,
    mode: "AUDIO" as const,
    status,
    provider: "LOCAL_SIMULATION",
    createdAt: new Date(),
    lastActivityAt: new Date(),
    startedAt: new Date(),
    endedAt: new Date(),
    initiator,
    receiver,
  };
}

describe("CallsService history direction", () => {
  it("marks calls to the viewer as incoming and keeps the caller profile", async () => {
    const prisma = {
      callSession: {
        findMany: async () => [call(otherId, viewerId)],
        count: async () => 1,
      },
      $transaction: async (operations: Promise<unknown>[]) => Promise.all(operations),
    };
    const service = new CallsService(prisma as unknown as PrismaService);
    const history = await service.history(viewerId, 1, 20);
    expect(history.items[0]).toMatchObject({ direction: "INCOMING", participant: { id: otherId, nickname: "Other member" } });
    expect(history.items[0]).not.toHaveProperty("participant.phoneE164");
  });

  it("marks calls made by the viewer as outgoing and keeps the recipient profile", async () => {
    const prisma = {
      callSession: {
        findMany: async () => [call(viewerId, otherId)],
        count: async () => 1,
      },
      $transaction: async (operations: Promise<unknown>[]) => Promise.all(operations),
    };
    const service = new CallsService(prisma as unknown as PrismaService);
    const history = await service.history(viewerId, 1, 20);
    expect(history.items[0]).toMatchObject({ direction: "OUTGOING", participant: { id: otherId, nickname: "Other member" } });
    expect(history.items[0]).not.toHaveProperty("participant.phoneE164");
  });
});

describe("CallsService state transitions", () => {
  it("returns the viewer's live call with direction for app restart recovery", async () => {
    const active = call(otherId, viewerId, "ACTIVE");
    const findFirst = jest.fn<() => Promise<typeof active | null>>().mockResolvedValue(active);
    const prisma = { user: { findFirst: async () => ({ id: viewerId }) }, callSession: { updateMany: async () => ({ count: 0 }), findFirst } };
    const service = new CallsService(prisma as unknown as PrismaService);

    await expect(service.current(viewerId)).resolves.toMatchObject({
      id: active.id,
      status: "ACTIVE",
      direction: "INCOMING",
      participant: { id: otherId },
    });
    expect(findFirst).toHaveBeenCalledWith(expect.objectContaining({
      where: { status: { in: ["QUEUED", "RINGING", "ACTIVE"] }, OR: [{ initiatorId: viewerId }, { receiverId: viewerId }] },
    }));
  });

  it("clears stale active sessions before returning the current call", async () => {
    const updateMany = jest.fn<() => Promise<{ count: number }>>().mockResolvedValue({ count: 1 });
    const findFirst = jest.fn<() => Promise<null>>().mockResolvedValue(null);
    const prisma = { user: { findFirst: async () => ({ id: viewerId }) }, callSession: { updateMany, findFirst } };
    const service = new CallsService(prisma as unknown as PrismaService);

    await expect(service.current(viewerId)).resolves.toBeNull();
    expect(updateMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { status: "ACTIVE", lastActivityAt: { lte: expect.any(Date) } },
      data: expect.objectContaining({ status: "ENDED" }),
    }));
  });

  it("cancels a queued request when the request is fetched after its expiry", async () => {
    const queued = {
      ...call(viewerId, viewerId, "QUEUED"),
      receiverId: null,
      createdAt: new Date(Date.now() - 3 * 60 * 1000),
      initiator: user(viewerId, "Viewer"),
      receiver: null,
    };
    const expired = { ...queued, status: "CANCELLED" as const, endedAt: new Date() };
    const findUnique = jest.fn<() => Promise<typeof queued | typeof expired>>()
      .mockResolvedValueOnce(queued)
      .mockResolvedValueOnce(expired);
    const updateMany = jest.fn<() => Promise<{ count: number }>>().mockResolvedValue({ count: 1 });
    const prisma = { callSession: { findUnique, updateMany } };
    const service = new CallsService(prisma as unknown as PrismaService);

    await expect(service.get(viewerId, queued.id)).resolves.toMatchObject({ id: queued.id, status: "CANCELLED" });
    expect(updateMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: queued.id, status: "QUEUED" },
      data: expect.objectContaining({ status: "CANCELLED" }),
    }));
  });

  it("rejects an accept when another request already changed the ringing state", async () => {
    const ringing = call(otherId, viewerId, "RINGING");
    const updateMany = jest.fn<() => Promise<{ count: number }>>().mockResolvedValue({ count: 0 });
    const findUnique = jest.fn<() => Promise<typeof ringing>>().mockResolvedValue(ringing);
    const findFirst = jest.fn<() => Promise<{ blockerId: string } | null>>().mockResolvedValue(null);
    const tx = {
      $queryRaw: async () => [],
      callSession: { findUnique, updateMany },
      userBlock: { findFirst },
      user: { findFirst: async () => ({ id: viewerId }) },
    };
    const prisma = { $transaction: async <T>(callback: (transaction: typeof tx) => Promise<T>) => callback(tx) };
    const service = new CallsService(prisma as unknown as PrismaService);

    await expect(service.accept(viewerId, ringing.id)).rejects.toMatchObject({
      response: { code: "CALL_NOT_ACCEPTABLE" },
    });
    expect(updateMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: ringing.id, receiverId: viewerId, status: "RINGING" },
      data: expect.objectContaining({ status: "ACTIVE" }),
    }));
  });

  it("does not allow a call to be accepted after either participant blocks the other", async () => {
    const ringing = call(otherId, viewerId, "RINGING");
    const updateMany = jest.fn<() => Promise<{ count: number }>>();
    const findUnique = jest.fn<() => Promise<typeof ringing>>().mockResolvedValue(ringing);
    const findFirst = jest.fn<() => Promise<{ blockerId: string } | null>>().mockResolvedValue({ blockerId: otherId });
    const tx = {
      $queryRaw: async () => [],
      callSession: { findUnique, updateMany },
      userBlock: { findFirst },
      user: { findFirst: async () => ({ id: viewerId }) },
    };
    const prisma = { $transaction: async <T>(callback: (transaction: typeof tx) => Promise<T>) => callback(tx) };
    const service = new CallsService(prisma as unknown as PrismaService);

    await expect(service.accept(viewerId, ringing.id)).rejects.toMatchObject({
      response: { code: "CALL_NOT_ACCEPTABLE" },
    });
    expect(updateMany).not.toHaveBeenCalled();
  });

  it("rejects cancellation if the call stopped being queued or ringing", async () => {
    const ringing = call(viewerId, otherId, "RINGING");
    const updateMany = jest.fn<() => Promise<{ count: number }>>().mockResolvedValue({ count: 0 });
    const findUnique = jest.fn<() => Promise<typeof ringing>>().mockResolvedValue(ringing);
    const prisma = {
      callSession: { findUnique, updateMany },
    };
    const service = new CallsService(prisma as unknown as PrismaService);

    await expect(service.cancel(viewerId, ringing.id)).rejects.toMatchObject({
      response: { code: "CALL_NOT_CANCELLABLE" },
    });
    expect(updateMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: ringing.id, initiatorId: viewerId, status: { in: ["QUEUED", "RINGING"] } },
    }));
  });
});

describe("CallsService Matrimony introduction calls", () => {
  function serviceFor(options: { accepted?: boolean; consentingProfiles?: boolean; engaged?: boolean; videoEnabled?: boolean; initiatorAudioEnabled?: boolean; blocked?: boolean; underage?: boolean } = {}) {
    let createInput: unknown;
    let participantQuery: unknown;
    const participant = {
      ...user(otherId, "Other member"),
      lastSeenAt: new Date(),
      defaultAvatar: null,
      initiatedCalls: [],
      receivedCalls: [],
    };
    const tx = {
      $queryRaw: async () => [],
      matrimonyInterest: {
        findFirst: async () => options.accepted === false ? null : { senderId: viewerId, receiverId: otherId },
      },
      matrimonyProfile: {
        findMany: async () => options.consentingProfiles === false ? [] : [viewerId, otherId].map((id) => ({ userId: id, user: { status: "ACTIVE", dateOfBirth: options.underage && id === otherId ? new Date(Date.UTC(new Date().getUTCFullYear() - 17, 0, 1)) : new Date("1990-01-01") } })),
      },
      user: {
        findFirst: async (input: { where: { id?: string; audioCallsEnabled?: boolean; videoCallsEnabled?: boolean }; select?: { id: boolean } }) => {
          if (input.where.id === viewerId && input.where.audioCallsEnabled && options.initiatorAudioEnabled === false) return null;
          if (input.where.id === viewerId && input.select?.id) return { id: viewerId };
          participantQuery = input;
          if (input.where.id === otherId && input.where.videoCallsEnabled && options.videoEnabled === false) return null;
          return participant;
        },
      },
      userBlock: { findFirst: async () => options.blocked ? { id: "block-id" } : null },
      callSession: {
        updateMany: async () => ({ count: 0 }),
        findFirst: async () => options.engaged ? { id: "existing-call" } : null,
        create: async (input: unknown) => {
          createInput = input;
          return { id: "new-call", mode: "AUDIO", status: "RINGING", provider: "LOCAL_SIMULATION", startedAt: null, endedAt: null, receiver: participant };
        },
      },
    };
    const prisma = { $transaction: async <T>(callback: (transaction: typeof tx) => Promise<T>) => callback(tx) };
    return { service: new CallsService(prisma as unknown as PrismaService), created: () => createInput, participantQuery: () => participantQuery };
  }

  it("rejects a call unless an accepted interest connects the two members", async () => {
    const fixture = serviceFor({ accepted: false });
    await expect(fixture.service.startMatrimonyIntroductionCall(viewerId, "interest-id", "AUDIO")).rejects.toMatchObject({ response: { code: "MATRIMONY_MUTUAL_CONSENT_REQUIRED" } });
    expect(fixture.created()).toBeUndefined();
  });

  it("requires both members to retain active, adult, opted-in profiles", async () => {
    const fixture = serviceFor({ consentingProfiles: false });
    await expect(fixture.service.startMatrimonyIntroductionCall(viewerId, "interest-id", "AUDIO")).rejects.toMatchObject({ response: { code: "MATRIMONY_OPT_IN_REQUIRED" } });
    expect(fixture.created()).toBeUndefined();
    const underage = serviceFor({ underage: true });
    await expect(underage.service.startMatrimonyIntroductionCall(viewerId, "interest-id", "AUDIO")).rejects.toMatchObject({ response: { code: "MATRIMONY_OPT_IN_REQUIRED" } });
    expect(underage.created()).toBeUndefined();
  });

  it("starts a call only after consent checks and delegates to online call availability rules", async () => {
    const fixture = serviceFor();
    await expect(fixture.service.startMatrimonyIntroductionCall(viewerId, "interest-id", "AUDIO")).resolves.toMatchObject({ id: "new-call", participant: { id: otherId } });
    expect(fixture.created()).toMatchObject({ data: { initiatorId: viewerId, receiverId: otherId, mode: "AUDIO", status: "RINGING" } });
    expect(fixture.participantQuery()).toMatchObject({ where: { id: otherId, audioCallsEnabled: true } });
    expect(fixture.participantQuery()).toMatchObject({ where: { OR: [
      { presencePreference: "ONLINE" },
      { presencePreference: "AWAY", OR: [
        { presencePreferenceStartsAt: { gt: expect.any(Date) } },
        { presencePreferenceExpiresAt: { lte: expect.any(Date) } },
      ] },
    ] } });
  });

  it("keeps mode preferences and existing-call validation enforced", async () => {
    const videoDisabled = serviceFor({ videoEnabled: false });
    await expect(videoDisabled.service.startMatrimonyIntroductionCall(viewerId, "interest-id", "VIDEO")).rejects.toMatchObject({ response: { code: "PARTICIPANT_UNAVAILABLE" } });
    expect(videoDisabled.created()).toBeUndefined();
    const engaged = serviceFor({ engaged: true });
    await expect(engaged.service.startMatrimonyIntroductionCall(viewerId, "interest-id", "AUDIO")).rejects.toMatchObject({ response: { code: "CALL_ALREADY_ENGAGED" } });
    expect(engaged.created()).toBeUndefined();
    const callerDisabled = serviceFor({ initiatorAudioEnabled: false });
    await expect(callerDisabled.service.startMatrimonyIntroductionCall(viewerId, "interest-id", "AUDIO")).rejects.toMatchObject({ response: { code: "CALL_NOT_STARTABLE" } });
    expect(callerDisabled.created()).toBeUndefined();
    const blocked = serviceFor({ blocked: true });
    await expect(blocked.service.startMatrimonyIntroductionCall(viewerId, "interest-id", "AUDIO")).rejects.toMatchObject({ response: { code: "PARTICIPANT_UNAVAILABLE" } });
    expect(blocked.created()).toBeUndefined();
  });
});

describe("CallsService matchmaking exclusivity", () => {
  const preferences = { mode: "AUDIO" as const, languages: [], interests: [] };

  it("rejects a second match while the caller has a queued, ringing, or active call", async () => {
    const tx = {
      $queryRaw: async () => [],
      userBlock: { findMany: async () => [], findFirst: async () => null },
      user: {
        findUnique: async () => ({ gender: "MALE", discoveryPreference: "WOMEN" }),
        findFirst: async (args: { where: { id?: string | { notIn: string[] } }; select?: unknown }) => {
          if (args.select && args.where.id === viewerId) return { id: viewerId };
          return null;
        },
      },
      callSession: {
        findFirst: async () => ({ id: "existing-call" }),
        findMany: async () => [],
        updateMany: async () => ({ count: 0 }),
        create: async () => { throw new Error("Must not create another call"); },
      },
    };
    const prisma = { $transaction: async <T>(callback: (transaction: typeof tx) => Promise<T>) => callback(tx) };
    const service = new CallsService(prisma as unknown as PrismaService);

    await expect(service.startMatch(viewerId, preferences)).rejects.toMatchObject({
      response: { code: "CALL_ALREADY_ENGAGED" },
    });
  });

  it("skips a candidate that became engaged after selection and queues when no other peer is eligible", async () => {
    const busyPeer = user(otherId, "Busy peer");
    let candidateSelectionCount = 0;
    const createdCall = {
      id: "queued-call",
      initiatorId: viewerId,
      receiverId: null,
      mode: "AUDIO",
      status: "QUEUED",
      provider: "LOCAL_SIMULATION",
      createdAt: new Date(),
      startedAt: null,
      endedAt: null,
      receiver: null,
    };
    const receivedCallFilters: unknown[] = [];
    const tx = {
      $queryRaw: async () => [],
      userBlock: { findMany: async () => [], findFirst: async () => null },
      user: {
        findUnique: async () => ({ gender: "MALE", discoveryPreference: "WOMEN" }),
        findFirst: async (args: { where: { id?: string | { notIn: string[] }; initiatedCalls?: unknown }; select?: unknown }) => {
          if (args.select && args.where.id === viewerId) return { id: viewerId };
          if (args.where.id === otherId && args.where.initiatedCalls) return null;
          if (typeof args.where.id === "object") {
            candidateSelectionCount++;
            receivedCallFilters.push(args.where);
            return candidateSelectionCount === 1 ? busyPeer : null;
          }
          return null;
        },
      },
      callSession: {
        findFirst: async () => null,
        findMany: async () => [],
        updateMany: async () => ({ count: 0 }),
        create: async (args: { data: { receiverId: string | null; status: string } }) => {
          expect(args.data).toMatchObject({ receiverId: null, status: "QUEUED" });
          return createdCall;
        },
      },
    };
    const prisma = { $transaction: async <T>(callback: (transaction: typeof tx) => Promise<T>) => callback(tx) };
    const service = new CallsService(prisma as unknown as PrismaService);

    await expect(service.startMatch(viewerId, preferences)).resolves.toMatchObject({ status: "QUEUED", participant: null });
    expect(receivedCallFilters[0]).toMatchObject({
      initiatedCalls: { none: { status: { in: ["QUEUED", "RINGING", "ACTIVE"] } } },
      receivedCalls: { none: { status: { in: ["QUEUED", "RINGING", "ACTIVE"] } } },
    });
  });

  it("pairs a compatible queued request atomically when a new matching user starts", async () => {
    const queuedPeer = {
      ...user(otherId, "Queued peer"),
      gender: "FEMALE" as const,
      discoveryPreference: "MEN" as const,
      lastSeenAt: new Date(),
      languages: ["Telugu"],
      interests: ["Music"],
    };
    const queuedCall = {
      id: "queued-request",
      initiatorId: otherId,
      receiverId: null,
      mode: "AUDIO",
      status: "QUEUED",
      provider: "LOCAL_SIMULATION",
      createdAt: new Date(),
      startedAt: null,
      endedAt: null,
      initiator: queuedPeer,
      receiver: null,
    };
    const pairedCall = { ...queuedCall, receiverId: viewerId, status: "RINGING", receiver: user(viewerId, "Viewer") };
    const lockRequests: unknown[] = [];
    const callUpdates: unknown[] = [];
    let queuedFetches = 0;
    const tx = {
      $queryRaw: async (query: unknown) => { lockRequests.push(query); return []; },
      userBlock: {
        findMany: async () => [],
        findFirst: async () => null,
      },
      user: {
        findUnique: async () => ({ gender: "MALE", discoveryPreference: "WOMEN" }),
        findFirst: async (args: { where: { id?: string }; select?: unknown }) => {
          if (args.where.id === viewerId) return { id: viewerId };
          if (args.where.id === otherId) return queuedPeer;
          return null;
        },
      },
      callSession: {
        updateMany: async (args: unknown) => {
          callUpdates.push(args);
          return { count: callUpdates.length === 1 ? 0 : 1 };
        },
        findMany: async () => [queuedCall],
        findUnique: async () => ++queuedFetches === 1 ? queuedCall : pairedCall,
        findFirst: async () => null,
        create: async () => { throw new Error("Should pair the queued request instead of creating a new one"); },
      },
    };
    const prisma = { $transaction: async <T>(callback: (transaction: typeof tx) => Promise<T>) => callback(tx) };
    const service = new CallsService(prisma as unknown as PrismaService);

    await expect(service.startMatch(viewerId, { mode: "AUDIO", languages: ["Telugu"], interests: ["Music"] }))
      .resolves.toMatchObject({ id: "queued-request", status: "RINGING", direction: "INCOMING", participant: { id: otherId } });
    expect(callUpdates.at(-1)).toMatchObject({
      where: { id: "queued-request", status: "QUEUED", receiverId: null },
      data: { receiverId: viewerId, status: "RINGING" },
    });
    expect(lockRequests).toHaveLength(2);
  });
});
