import { jest } from "@jest/globals";
import { configuration } from "./config.js";
import { callModeAvailability, CallsService } from "./calls.service.js";
import type { PrismaService } from "./prisma.service.js";
import type { NativePushDispatcher } from "./native-push.service.js";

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
    expect(history.items[0]?.connectedDurationSeconds).toBe(0);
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

  it("loads both current engaged-call relations for every peer and preserves current online/busy mode availability", async () => {
    const available = { ...user(otherId, "Other member"), lastSeenAt: new Date(), initiatedCalls: [], receivedCalls: [], videoCallsEnabled: false };
    const busy = { ...available, receivedCalls: [{ id: "other-active" }] };
    const findMany = jest.fn(async (_args: unknown) => [
      { ...call(otherId, viewerId), initiator: available },
      { ...call(viewerId, otherId), receiver: busy },
    ]);
    const prisma = {
      callSession: { findMany, count: async () => 2 },
      $transaction: async (operations: Promise<unknown>[]) => Promise.all(operations),
    };
    const history = await new CallsService(prisma as unknown as PrismaService).history(viewerId, 1, 20);
    for (const relation of ["initiator", "receiver"]) {
      expect(findMany).toHaveBeenCalledWith(expect.objectContaining({
        include: expect.objectContaining({ [relation]: { include: expect.objectContaining({
          initiatedCalls: { where: { status: { in: ["QUEUED", "RINGING", "ACTIVE"] } }, select: { id: true } },
          receivedCalls: { where: { status: { in: ["QUEUED", "RINGING", "ACTIVE"] } }, select: { id: true } },
        }) } }),
      }));
    }
    expect(history.items[0]).toMatchObject({ direction: "INCOMING", participant: { id: otherId, presence: "AVAILABLE", online: true, audioCallsEnabled: true, videoCallsEnabled: false } });
    expect(history.items[1]).toMatchObject({ direction: "OUTGOING", participant: { id: otherId, presence: "BUSY" } });
  });

  it("reports connected duration only from actual start and end timestamps", async () => {
    const connected = { ...call(otherId, viewerId), startedAt: new Date("2026-12-01T00:00:00.500Z"), endedAt: new Date("2026-12-01T00:02:10.900Z") };
    const notConnected = { ...call(otherId, viewerId, "CANCELLED"), startedAt: null, endedAt: new Date("2026-12-01T00:02:10.900Z") };
    const prisma = {
      callSession: { findMany: async () => [connected, notConnected], count: async () => 2 },
      $transaction: async (operations: Promise<unknown>[]) => Promise.all(operations),
    };
    const service = new CallsService(prisma as unknown as PrismaService);
    const history = await service.history(viewerId, 1, 20);
    expect(history.items.map((item) => item.connectedDurationSeconds)).toEqual([130, null]);
  });

  it("disables history interaction when either participant has blocked the other", async () => {
    const blocked = { ...call(otherId, viewerId), initiator: { ...user(otherId, "Other member"), blocksMade: [{ id: "block-id" }], blocksReceived: [] } };
    const prisma = {
      callSession: { findMany: async () => [blocked], count: async () => 1 },
      $transaction: async (operations: Promise<unknown>[]) => Promise.all(operations),
    };
    const service = new CallsService(prisma as unknown as PrismaService);
    const history = await service.history(viewerId, 1, 20);
    expect(history.items[0]?.interactionAllowed).toBe(false);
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
      orderBy: [{ status: "desc" }, { createdAt: "desc" }, { id: "desc" }],
    }));
  });

  it("exposes Waiting Room origin only to the receiving account, without leaking lease IDs", async () => {
    const ringing = { ...call(otherId, viewerId, "RINGING"), receiverWaitingLeaseId: "private-lease-id" };
    const prisma = { user: { findFirst: async () => ({ id: viewerId }) }, callSession: { updateMany: async () => ({ count: 0 }), findFirst: async () => ringing, findUnique: async () => ringing } };
    const service = new CallsService(prisma as unknown as PrismaService);
    const current = await service.current(viewerId);
    expect(current).toMatchObject({ waitingRoomOrigin: true, direction: "INCOMING" });
    expect(JSON.stringify(current)).not.toContain("private-lease-id");
    expect(await service.get(viewerId, ringing.id)).toMatchObject({ waitingRoomOrigin: true });
    expect(await service.get(otherId, ringing.id)).not.toHaveProperty("waitingRoomOrigin");
    expect(await service.current(otherId)).not.toHaveProperty("waitingRoomOrigin");
  });

  it("declines only a ringing call addressed to the authenticated receiver", async () => {
    const ringing = call(otherId, viewerId, "RINGING");
    const declined = { ...ringing, status: "DECLINED" as const, endedAt: new Date() };
    const findUnique = jest.fn<() => Promise<typeof ringing | typeof declined>>().mockResolvedValueOnce(ringing).mockResolvedValueOnce(declined);
    const updateMany = jest.fn<() => Promise<{ count: number }>>().mockResolvedValue({ count: 1 });
    const service = new CallsService({ callSession: { findUnique, updateMany } } as unknown as PrismaService);

    await expect(service.decline(viewerId, ringing.id)).resolves.toMatchObject({ status: "DECLINED" });
    expect(updateMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: ringing.id, receiverId: viewerId, status: "RINGING" },
      data: expect.objectContaining({ status: "DECLINED" }),
    }));
  });

  it("commits a timed out ringing call as missed when accept races its TTL", async () => {
    const ringing = { ...call(otherId, viewerId, "RINGING"), createdAt: new Date(Date.now() - 120_000) };
    const missed = { ...ringing, status: "MISSED" as const, endedAt: new Date() };
    const findUnique = jest.fn<() => Promise<typeof ringing | typeof missed>>()
      .mockResolvedValueOnce(ringing)
      .mockResolvedValueOnce(ringing)
      .mockResolvedValueOnce(missed);
    const updateMany = jest.fn<() => Promise<{ count: number }>>().mockResolvedValue({ count: 1 });
    const transaction = async <T>(operation: (tx: { $queryRaw: () => Promise<unknown[]>; callSession: { findUnique: typeof findUnique; updateMany: typeof updateMany } }) => Promise<T>) => operation({
      $queryRaw: async () => [],
      callSession: { findUnique, updateMany },
    });
    const service = new CallsService({ $transaction: transaction } as unknown as PrismaService);

    await expect(service.accept(viewerId, ringing.id)).resolves.toMatchObject({ status: "MISSED" });
    expect(updateMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: ringing.id, status: "RINGING", receiverId: viewerId },
      data: expect.objectContaining({ status: "MISSED" }),
    }));
  });

  it("records a timed out recipient ringing call as missed, not caller-cancelled", async () => {
    const ringing = { ...call(otherId, viewerId, "RINGING"), createdAt: new Date(Date.now() - 120_000) };
    const missed = { ...ringing, status: "MISSED" as const, endedAt: new Date() };
    const findUnique = jest.fn<() => Promise<typeof ringing | typeof missed>>().mockResolvedValueOnce(ringing).mockResolvedValueOnce(missed);
    const updateMany = jest.fn<() => Promise<{ count: number }>>().mockResolvedValue({ count: 1 });
    const service = new CallsService({ callSession: { findUnique, updateMany } } as unknown as PrismaService);

    await expect(service.get(viewerId, ringing.id)).resolves.toMatchObject({ status: "MISSED" });
    expect(updateMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: ringing.id, status: "RINGING", receiverId: { not: null } },
      data: expect.objectContaining({ status: "MISSED" }),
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
      callSession: { findUnique, updateMany, findFirst: async () => null },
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

  it("revalidates active adult presence, freshness and call mode for both participants before acceptance", async () => {
    const ringing = call(otherId, viewerId, "RINGING");
    const participantQueries: unknown[] = [];
    const updateMany = jest.fn<() => Promise<{ count: number }>>().mockResolvedValue({ count: 1 });
    const tx = {
      $queryRaw: async () => [],
      callSession: { findUnique: async () => ringing, updateMany },
      userBlock: { findFirst: async () => null },
      user: {
        findFirst: async (args: { where: unknown }) => { participantQueries.push(args.where); return null; },
      },
    };
    const prisma = { $transaction: async <T>(callback: (transaction: typeof tx) => Promise<T>) => callback(tx) };
    const service = new CallsService(prisma as unknown as PrismaService);

    await expect(service.accept(viewerId, ringing.id)).rejects.toMatchObject({ response: { code: "CALL_NOT_ACCEPTABLE" } });
    expect(participantQueries).toHaveLength(2);
    expect(participantQueries).toContainEqual(expect.objectContaining({ id: viewerId, status: "ACTIVE", dateOfBirth: { lte: expect.any(Date) }, lastSeenAt: { gt: expect.any(Date) }, audioCallsEnabled: true }));
    expect(participantQueries).toContainEqual(expect.objectContaining({ id: otherId, status: "ACTIVE", dateOfBirth: { lte: expect.any(Date) }, lastSeenAt: { gt: expect.any(Date) }, audioCallsEnabled: true }));
    expect(updateMany).not.toHaveBeenCalled();
  });

  it("cancels unanswered calls once and returns the same terminal receipt on retry", async()=>{
    const ringing={...call(viewerId,otherId,"RINGING"),startedAt:null,endedAt:null};
    const terminated={...ringing,status:"CANCELLED" as const,endedAt:new Date()};
    let current:typeof ringing|typeof terminated=ringing;
    const updateMany=jest.fn(async()=>{current=terminated;return {count:1};});
    const svc=new CallsService({callSession:{findUnique:async()=>current,updateMany}} as unknown as PrismaService);
    await expect(svc.cancel(viewerId,ringing.id)).resolves.toMatchObject({status:"CANCELLED",startedAt:null});
    await expect(svc.cancel(viewerId,ringing.id)).resolves.toMatchObject({status:"CANCELLED",startedAt:null});
    expect(updateMany).toHaveBeenCalledTimes(1);
    await expect(svc.cancel(otherId,ringing.id)).rejects.toMatchObject({response:{code:"CALL_NOT_CANCELLABLE"}});
  });

  it("ends an accepted race instead of leaving a call ringing after cancel", async()=>{
    const ringing={...call(viewerId,otherId,"RINGING"),startedAt:null,endedAt:null};
    const active={...ringing,status:"ACTIVE" as const,startedAt:new Date()};
    const ended={...active,status:"ENDED" as const,endedAt:new Date()};
    let current:typeof ringing|typeof active|typeof ended=ringing;
    const updateMany=jest.fn(async()=>{if(current.status==="RINGING"){current=active;return {count:0};}current=ended;return {count:1};});
    const svc=new CallsService({callSession:{findUnique:async()=>current,updateMany}} as unknown as PrismaService);
    await expect(svc.cancel(viewerId,ringing.id)).resolves.toMatchObject({status:"ENDED"});
    expect(updateMany).toHaveBeenCalledTimes(2);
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
  function serviceFor(options: { accepted?: boolean; consentingProfiles?: boolean; engaged?: boolean; receiverEngaged?: boolean; videoEnabled?: boolean; initiatorAudioEnabled?: boolean; blocked?: boolean; underage?: boolean; callerUnderageAtCall?: boolean; targetUnderageAtCall?: boolean } = {}, dispatcher?: NativePushDispatcher) {
    let createInput: unknown;
    let participantQuery: unknown;
    const availabilityQueries: unknown[] = [];
    const participant = {
      ...user(otherId, "Other member"),
      dateOfBirth: options.targetUnderageAtCall ? new Date(Date.UTC(new Date().getUTCFullYear() - 17, 0, 1)) : new Date("1990-01-01T00:00:00.000Z"),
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
        findFirst: async (input: { where: { id?: string; audioCallsEnabled?: boolean; videoCallsEnabled?: boolean; dateOfBirth?: unknown; lastSeenAt?: unknown }; select?: { id: boolean } }) => {
          availabilityQueries.push(input);
          if (input.where.id === viewerId && input.where.dateOfBirth && options.callerUnderageAtCall) return null;
          if (input.where.id === otherId && input.where.dateOfBirth && options.targetUnderageAtCall) return null;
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
        findFirst: async (args: { where: { OR: Array<{ initiatorId?: string; receiverId?: string }> } }) => options.engaged || (options.receiverEngaged && args.where.OR.some(party => party.initiatorId === otherId || party.receiverId === otherId)) ? { id: "existing-call" } : null,
        create: async (input: unknown) => {
          createInput = input;
          return { id: "new-call", mode: "AUDIO", status: "RINGING", provider: "LOCAL_SIMULATION", startedAt: null, endedAt: null, receiver: participant };
        },
      },
    };
    const prisma = { $transaction: async <T>(callback: (transaction: typeof tx) => Promise<T>) => callback(tx) };
    return { service: new CallsService(prisma as unknown as PrismaService, dispatcher), created: () => createInput, participantQuery: () => participantQuery, availabilityQueries: () => availabilityQueries };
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
    expect(fixture.participantQuery()).toMatchObject({ where: { dateOfBirth: { lte: expect.any(Date) }, lastSeenAt: { gt: expect.any(Date) } } });
    expect(fixture.participantQuery()).toMatchObject({ where: { OR: [
      { presencePreference: "ONLINE" },
      { presencePreference: "AWAY", OR: [
        { presencePreferenceStartsAt: { gt: expect.any(Date) } },
        { presencePreferenceExpiresAt: { lte: expect.any(Date) } },
      ] },
    ] } });
    expect(fixture.availabilityQueries()).toContainEqual(expect.objectContaining({
      where: expect.objectContaining({ id: viewerId, dateOfBirth: { lte: expect.any(Date) }, lastSeenAt: { gt: expect.any(Date) }, audioCallsEnabled: true }),
    }));
  });

  it("signals only a committed direct ring and does not fail the call when push fails", async () => {
    const notify = jest.fn(async () => { throw new Error("provider unavailable"); });
    const dispatcher = { notifyCommittedIncomingCall: notify } as unknown as NativePushDispatcher;
    const fixture = serviceFor({}, dispatcher);
    await expect(fixture.service.startDirectCall(viewerId, otherId, "AUDIO")).resolves.toMatchObject({ id: "new-call", status: "RINGING" });
    expect(notify).toHaveBeenCalledTimes(1);
    expect(notify).toHaveBeenCalledWith("new-call");
    const rejected = serviceFor({ receiverEngaged: true }, dispatcher);
    await expect(rejected.service.startDirectCall(viewerId, otherId, "AUDIO")).rejects.toMatchObject({ response: { code: "PARTICIPANT_UNAVAILABLE" } });
    expect(notify).toHaveBeenCalledTimes(1);
  });

  it("requires direct call initiators and targets to be active adults with fresh presence and matching call-mode preference", async () => {
    const eligible = serviceFor();
    await expect(eligible.service.startDirectCall(viewerId, otherId, "AUDIO")).resolves.toMatchObject({ status: "RINGING" });
    expect(eligible.availabilityQueries()).toContainEqual(expect.objectContaining({
      where: expect.objectContaining({ id: viewerId, status: "ACTIVE", dateOfBirth: { lte: expect.any(Date) }, lastSeenAt: { gt: expect.any(Date) }, audioCallsEnabled: true }),
    }));
    expect(eligible.availabilityQueries()).toContainEqual(expect.objectContaining({
      where: expect.objectContaining({ id: otherId, status: "ACTIVE", dateOfBirth: { lte: expect.any(Date) }, lastSeenAt: { gt: expect.any(Date) }, audioCallsEnabled: true }),
    }));

    const underageCaller = serviceFor({ callerUnderageAtCall: true });
    await expect(underageCaller.service.startDirectCall(viewerId, otherId, "AUDIO")).rejects.toMatchObject({ response: { code: "CALL_NOT_STARTABLE" } });
    const underageTarget = serviceFor({ targetUnderageAtCall: true });
    await expect(underageTarget.service.startDirectCall(viewerId, otherId, "AUDIO")).rejects.toMatchObject({ response: { code: "PARTICIPANT_UNAVAILABLE" } });
  });

  it("rejects a new incoming direct call to an already engaged recipient without creating a record", async () => {
    const fixture = serviceFor({ receiverEngaged: true });
    await expect(fixture.service.startDirectCall(viewerId, otherId, "AUDIO")).rejects.toMatchObject({ response: { code: "PARTICIPANT_UNAVAILABLE" } });
    expect(fixture.created()).toBeUndefined();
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
    const candidateRevalidationFilters: unknown[] = [];
    const tx = {
      $queryRaw: async (query: { sql?: string }) => query.sql?.includes("SKIP LOCKED") ? [{ id: otherId }] : [],
      userBlock: { findMany: async () => [], findFirst: async () => null },
      user: {
        findUnique: async () => ({ gender: "MALE", discoveryPreference: "WOMEN" }),
        findFirst: async (args: { where: { id?: string | { notIn: string[] }; initiatedCalls?: unknown }; select?: unknown }) => {
          if (args.select && args.where.id === viewerId) return { id: viewerId };
          if (args.where.id === otherId && args.where.initiatedCalls) { candidateRevalidationFilters.push(args.where); return null; }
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
      status: "ACTIVE",
      offlineSinceAt: null,
      dateOfBirth: { lte: expect.any(Date) },
      lastSeenAt: { gt: expect.any(Date) },
      AND: expect.arrayContaining([expect.objectContaining({ OR: expect.any(Array) })]),
      initiatedCalls: { none: { status: { in: ["QUEUED", "RINGING", "ACTIVE"] } } },
      receivedCalls: { none: { status: { in: ["QUEUED", "RINGING", "ACTIVE"] } } },
    });
    expect(candidateRevalidationFilters[0]).toMatchObject({ status: "ACTIVE", offlineSinceAt: null, dateOfBirth: { lte: expect.any(Date) }, lastSeenAt: { gt: expect.any(Date) }, AND: expect.arrayContaining([expect.objectContaining({ OR: expect.any(Array) })]) });
  });

  it("records selected waiting opt-in on a locked random reservation without creating active media", async () => {
    const waitingLeaseId = "a6111111-b222-4333-8444-c55555555555";
    const candidate = { ...user(otherId,"Waiting peer"), gender:"FEMALE", discoveryPreference:"MEN", audioCallsEnabled:false,
      waitingCallLeaseId:waitingLeaseId,waitingCallMode:"AUDIO",waitingCallExpiresAt:new Date(Date.now()+45000) };
    const create=jest.fn(async () => ({ ...call(viewerId,otherId,"RINGING"),receiver:candidate }));
    const tx={
      $queryRaw:async(query:{sql?:string})=>query.sql?.includes("SKIP LOCKED")?[{id:otherId}]:[],
      userBlock:{findMany:async()=>[],findFirst:async()=>null},
      user:{
        findUnique:async(args:{where:{id:string}})=>args.where.id===viewerId?{gender:"MALE",discoveryPreference:"WOMEN"}:{gender:"FEMALE",discoveryPreference:"MEN"},
        findFirst:async(args:{where:{id?:string|object;initiatedCalls?:unknown}})=>{
          if(args.where.id===viewerId)return {id:viewerId};
          if(typeof args.where.id==="object"||args.where.id===otherId)return candidate;
          return null;
        },
      },
      callSession:{findFirst:async()=>null,findMany:async()=>[],updateMany:async()=>({count:0}),create},
    };
    const svc=new CallsService({$transaction:async<T>(callback:(value:typeof tx)=>Promise<T>)=>callback(tx)} as unknown as PrismaService);
    await expect(svc.startMatch(viewerId,preferences)).resolves.toMatchObject({status:"RINGING"});
    expect(create).toHaveBeenCalledWith(expect.objectContaining({data:expect.objectContaining({
      receiverId:otherId,receiverWaitingLeaseId:waitingLeaseId,mode:"AUDIO",status:"RINGING",
    })}));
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
    const participantReservationQueries: unknown[] = [];
    let queuedFetches = 0;
    const tx = {
      $queryRaw: async (query: { sql?: string }) => { lockRequests.push(query); return query.sql?.includes("SKIP LOCKED") ? [{ id: otherId }] : []; },
      userBlock: {
        findMany: async () => [],
        findFirst: async () => null,
      },
      user: {
        findUnique: async () => ({ gender: "MALE", discoveryPreference: "WOMEN" }),
        findFirst: async (args: { where: { id?: string; dateOfBirth?: unknown; lastSeenAt?: unknown; audioCallsEnabled?: boolean }; select?: unknown }) => {
          participantReservationQueries.push(args.where);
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
    expect(participantReservationQueries).toContainEqual(expect.objectContaining({
      id: viewerId,
      status: "ACTIVE",
      dateOfBirth: { lte: expect.any(Date) },
      lastSeenAt: { gt: expect.any(Date) },
      audioCallsEnabled: true,
    }));
    expect(participantReservationQueries).toContainEqual(expect.objectContaining({
      id: otherId,
      status: "ACTIVE",
      dateOfBirth: { lte: expect.any(Date) },
      lastSeenAt: { gt: expect.any(Date) },
      audioCallsEnabled: true,
    }));
    expect(lockRequests).toHaveLength(2);
  });
});

describe("random call media filters", () => {
  it("keeps audio and video eligibility tied to the selected mode", () => {
    expect(callModeAvailability("AUDIO")).toEqual({ audioCallsEnabled: true });
    expect(callModeAvailability("VIDEO")).toEqual({ videoCallsEnabled: true });
  });
});

describe("No second call while engaged", () => {
  it("honors only a stored random waiting opt-in at explicit accept, preserving presence and busy checks",async()=>{
    const base=call(otherId,viewerId,"RINGING");
    for(const waiting of [true,false]){
      const ringing={...base,receiverWaitingLeaseId:waiting?"a6111111-b222-4333-8444-c55555555555":null};
      let accepted=false;
      const filters:Array<Record<string,unknown>>=[];
      const tx={
        $queryRaw:async()=>[],
        user:{findFirst:async(args:{where:Record<string,unknown>})=>{
          filters.push(args.where);
          if(args.where.id===viewerId&&args.where.audioCallsEnabled===true)return null;
          return {id:args.where.id};
        }},
        userBlock:{findFirst:async()=>null},
        callSession:{
          findUnique:async()=>accepted?{...ringing,status:"ACTIVE"}:ringing,
          findFirst:async()=>null,
          updateMany:async()=>{accepted=true;return {count:1};},
        },
      };
      const svc=new CallsService({$transaction:async<T>(callback:(value:typeof tx)=>Promise<T>)=>callback(tx)} as unknown as PrismaService);
      if(waiting){
        await expect(svc.accept(viewerId,ringing.id)).resolves.toMatchObject({status:"ACTIVE"});
        expect(filters.find(f=>f.id===viewerId)).toMatchObject({status:"ACTIVE",acceptedPrivacyAt:{not:null},offlineSinceAt:null,OR:expect.any(Array)});
        expect(filters.find(f=>f.id===otherId)).toMatchObject({audioCallsEnabled:true});
      }else{
        await expect(svc.accept(viewerId,ringing.id)).rejects.toMatchObject({response:{code:"CALL_NOT_ACCEPTABLE"}});
      }
      expect(accepted).toBe(waiting);
    }
  });

  it.each([viewerId, otherId])("rejects accepting a different call while either party is engaged", async (busyUserId) => {
    const ringing = call(otherId, viewerId, "RINGING");
    const updateMany = jest.fn<() => Promise<{ count: number }>>();
    const findFirst = jest.fn(async (args: { where: { id: { not: string }; OR: Array<{ initiatorId?: string; receiverId?: string }>; status: { in: string[] } } }) => {
      expect(args.where.id.not).toBe(ringing.id);
      expect(args.where.status.in).toEqual(["QUEUED", "RINGING", "ACTIVE"]);
      return args.where.OR.some(party => party.initiatorId === busyUserId || party.receiverId === busyUserId) ? { id: "other-active-call" } : null;
    });
    const tx = { $queryRaw: async () => [], callSession: { findUnique: async () => ringing, findFirst, updateMany }, userBlock: { findFirst: async () => null }, user: { findFirst: async () => ({ id: viewerId }) } };
    const svc = new CallsService({ $transaction: async <T>(operation: (t: typeof tx) => Promise<T>) => operation(tx) } as unknown as PrismaService);
    await expect(svc.accept(viewerId, ringing.id)).rejects.toMatchObject({ response: { code: "CALL_ALREADY_ENGAGED" } });
    expect(updateMany).not.toHaveBeenCalled();
  });

  it("skips a candidate whose row another matcher holds instead of waiting and creating a duplicate call", async () => {
    const candidate = user(otherId, "Race candidate");
    const queued = { ...call(viewerId, otherId, "QUEUED"), receiverId: null, receiver: null };
    const locks: string[] = [];
    let selected = false;
    const create = jest.fn(async () => queued);
    const tx = {
      $queryRaw: async (query: { sql?: string }) => { locks.push(query.sql ?? ""); return []; },
      callSession: { updateMany: async () => ({ count: 0 }), findFirst: async () => null, findMany: async () => [], create },
      userBlock: { findMany: async () => [] },
      user: { findUnique: async () => ({ gender: "MALE", discoveryPreference: "EVERYONE" }), findFirst: async (input: { where: { id: string | object } }) => {
        if (input.where.id === viewerId) return { id: viewerId };
        if (typeof input.where.id === "object" && !selected) { selected = true; return candidate; }
        return null;
      } },
    };
    const svc = new CallsService({ $transaction: async <T>(operation: (t: typeof tx) => Promise<T>) => operation(tx) } as unknown as PrismaService);
    await expect(svc.startMatch(viewerId, { mode: "AUDIO", languages: [], interests: [] })).resolves.toMatchObject({ status: "QUEUED", participant: null });
    expect(locks.some(sql => sql.includes("FOR UPDATE SKIP LOCKED"))).toBe(true);
    expect(create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ receiverId: null, status: "QUEUED" }) }));
  });
});

describe("Unavailable real calls",()=>{
  it("rejects a real random request before any database mutation when media is off",async()=>{
    const prev=configuration.nodeEnv;
    const qa=configuration.livekitQaPairEnabled;
    const explicit=configuration.livekitCallRoomsExplicitOnly;
    try {
      configuration.nodeEnv="development";
      configuration.livekitQaPairEnabled=false;
      configuration.livekitCallRoomsExplicitOnly=false;
      const tx=jest.fn();
      const service=new CallsService({$transaction:tx} as unknown as PrismaService);
      await expect(service.startMatch(viewerId,{mode:"AUDIO",languages:[],interests:[]})).rejects.toMatchObject({response:{code:"CALL_MEDIA_UNAVAILABLE"}});
      expect(tx).not.toHaveBeenCalled();
    } finally {configuration.nodeEnv=prev;configuration.livekitQaPairEnabled=qa;configuration.livekitCallRoomsExplicitOnly=explicit;}
  });
});
