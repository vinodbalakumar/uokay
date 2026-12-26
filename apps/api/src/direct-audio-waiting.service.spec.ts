import { afterEach, describe, expect, it } from "@jest/globals";
import { DIRECT_AUDIO_WAITING_PROTOCOL } from "@uokay/contracts";
import { configuration } from "./config.js";
import { CallsService } from "./calls.service.js";
import type { PrismaService } from "./prisma.service.js";

const callerId = "d5192b92-d6d8-4f1b-a693-1fc13bb8b5a7";
const ownerId = "9bcba31e-4882-4750-8fe0-75dd335c9247";
const leaseId = "a6111111-b222-4333-8444-c55555555555";
const protocol = "UOKAY_DIRECT_AUDIO_WAITING_V1";

function person(id: string, gender: "MALE" | "FEMALE", discoveryPreference: "MEN" | "WOMEN", direct = false) {
  return { id, status: "ACTIVE", dateOfBirth: new Date("1990-01-01T00:00:00.000Z"),
    presencePreference: "ONLINE", offlineSinceAt: null, acceptedPrivacyAt: new Date(), lastSeenAt: new Date(),
    audioCallsEnabled: true, languages: ["English"], interests: ["Music"], gender, discoveryPreference,
    waitingCallLeaseId: id === ownerId ? leaseId : null, waitingCallMode: id === ownerId ? "AUDIO" : null,
    waitingCallDirectAudioJoin: id === ownerId && direct, waitingCallExpiresAt: id === ownerId ? new Date(Date.now() + 30_000) : null,
    createdAt: new Date("2026-01-01T00:00:00.000Z") };
}

function fixture(options: { ownerConsent?: boolean; expired?: boolean; blocked?: boolean; consumeRace?: boolean } = {}) {
  const caller = person(callerId, "MALE", "WOMEN");
  const owner = person(ownerId, "FEMALE", "MEN", options.ownerConsent !== false);
  if (options.expired) owner.waitingCallExpiresAt = new Date(Date.now() - 1);
  const committedCalls: Array<Record<string, unknown>> = [];
  const counters = { updateCount: 0 };
  let transactionTail: Promise<void> = Promise.resolve();
  let updateCount = 0;
  const tx = {
    $queryRaw: async (query: { sql?: string }) => query.sql?.includes("SKIP LOCKED") ? [{ id: ownerId }] : [],
    user: {
      findUnique: async (arg: { where: { id: string } }) => arg.where.id === callerId ? caller : null,
      findFirst: async (arg: { where: { id?: string | { notIn?: string[] }; waitingCallDirectAudioJoin?: boolean; waitingCallExpiresAt?: { gt: Date } } }) => {
        if (arg.where.id === callerId) return caller;
        if (arg.where.id === ownerId) {
          if (!owner.waitingCallDirectAudioJoin || !owner.waitingCallExpiresAt || owner.waitingCallExpiresAt <= new Date()) return null;
          return owner;
        }
        const excluded = typeof arg.where.id === "object" ? arg.where.id.notIn ?? [] : [];
        if (excluded.includes(ownerId) || !owner.waitingCallDirectAudioJoin || !owner.waitingCallExpiresAt || owner.waitingCallExpiresAt <= new Date()) return null;
        return owner;
      },
      updateMany: async () => {
        counters.updateCount++;
        if (options.consumeRace) return { count: 0 };
        owner.waitingCallDirectAudioJoin = false;
        owner.waitingCallLeaseId = null;
        owner.waitingCallMode = null;
        owner.waitingCallExpiresAt = null;
        return { count: 1 };
      },
    },
    userBlock: { findMany: async () => [], findFirst: async () => options.blocked ? { id: "blocked-pair" } : null },
    callSession: {
      updateMany: async () => ({ count: 0 }),
      updateManyAndReturn: async () => [],
      findFirst: async (arg: { where: { OR?: Array<{ initiatorId?: string; receiverId?: string }> } }) => {
        const parties = arg.where.OR ?? [];
        return committedCalls.find(call => parties.some(p => p.initiatorId === call.initiatorId || p.receiverId === call.receiverId)) ?? null;
      },
      create: async (arg: { data: Record<string, unknown> }) => {
        const row = { ...arg.data, id: "direct-call", createdAt: new Date(), endedAt: null, receiver: owner };
        staged.push(row);
        return row;
      },
    },
  };
  let staged: Array<Record<string, unknown>> = [];
  const prisma = {
    $transaction: async <T>(operation: (value: typeof tx) => Promise<T>): Promise<T> => {
      let release!: () => void;
      const prior = transactionTail;
      transactionTail = new Promise<void>(resolve => { release = resolve; });
      await prior;
      staged = [];
      try {
        const result = await operation(tx);
        committedCalls.push(...staged);
        return result;
      } finally { staged = []; release(); }
    },
  };
  return { calls: new CallsService(prisma as unknown as PrismaService), owner, committedCalls, counters };
}

const saved = {
  nodeEnv: configuration.nodeEnv, rtcProvider: configuration.rtcProvider,
  livekitCallRoomsExplicitOnly: configuration.livekitCallRoomsExplicitOnly,
  livekitQaPairEnabled: configuration.livekitQaPairEnabled, livekitUrl: configuration.livekitUrl,
  livekitApiKey: configuration.livekitApiKey, livekitApiSecret: configuration.livekitApiSecret,
};
function enableMedia() {
  configuration.nodeEnv = "test";
  configuration.rtcProvider = "livekit-local";
  configuration.livekitCallRoomsExplicitOnly = true;
  configuration.livekitQaPairEnabled = false;
  configuration.livekitUrl = "wss://rtc.example.test";
  configuration.livekitApiKey = "test-only-key";
  configuration.livekitApiSecret = "test-only-secret";
}
afterEach(() => { Object.assign(configuration, saved); });

describe("direct audio Waiting Room join protocol", () => {
  const preferences = { mode: "AUDIO" as const, languages: [], interests: [] };

  it("stores owner consent only after the explicit audio choice and keeps legacy leases false", async () => {
    enableMedia();
    let savedConsent: boolean | undefined;
    const tx = {
      $queryRaw: async () => [],
      user: {
        findFirst: async () => ({ id: ownerId }),
        update: async (args: { data: { waitingCallDirectAudioJoin: boolean } }) => { savedConsent = args.data.waitingCallDirectAudioJoin; },
      },
      callSession: { findFirst: async () => null },
    };
    const calls = new CallsService({ $transaction: async (operation: (client: typeof tx) => Promise<unknown>) => operation(tx) } as unknown as PrismaService);
    const legacy = await calls.joinWaitingRoom(ownerId, "AUDIO");
    expect(legacy.directAudioJoin).toBe(false);
    expect(savedConsent).toBe(false);
    const optedIn = await calls.joinWaitingRoom(ownerId, "AUDIO", true);
    expect(optedIn.directAudioJoin).toBe(true);
    expect(savedConsent).toBe(true);
    await expect(calls.joinWaitingRoom(ownerId, "VIDEO", true)).rejects.toMatchObject({ response: { code: "DIRECT_WAITING_AUDIO_ONLY" } });
  });

  it("advertises only the exact version and reports unavailable until media and explicit-room gates are ready", () => {
    expect(new CallsService({} as PrismaService).directAudioWaitingCapability()).toEqual({ protocol: DIRECT_AUDIO_WAITING_PROTOCOL, available: false });
    enableMedia();
    expect(new CallsService({} as PrismaService).directAudioWaitingCapability()).toEqual({ protocol: DIRECT_AUDIO_WAITING_PROTOCOL, available: true });
  });

  it("consumes a current owner-consented audio lease and creates exactly one ACTIVE LiveKit call", async () => {
    enableMedia();
    const f = fixture();
    const result = await f.calls.startMatch(callerId, preferences, protocol);
    expect(result).toMatchObject({ id: "direct-call", status: "ACTIVE", mode: "AUDIO", participant: { id: ownerId }, provider: "LIVEKIT_LOCAL" });
    expect(f.committedCalls).toHaveLength(1);
    expect(f.owner.waitingCallDirectAudioJoin).toBe(false);
    expect(f.owner.waitingCallLeaseId).toBeNull();
  });

  it("rejects old/unknown protocol versions and non-audio requests", async () => {
    enableMedia();
    const f = fixture();
    await expect(f.calls.startMatch(callerId, preferences, "UOKAY_DIRECT_AUDIO_WAITING_V0")).rejects.toMatchObject({ response: { code: "DIRECT_WAITING_PROTOCOL_UNSUPPORTED" } });
    await expect(f.calls.startMatch(callerId, { ...preferences, mode: "VIDEO" }, protocol)).rejects.toMatchObject({ response: { code: "DIRECT_WAITING_PROTOCOL_UNSUPPORTED" } });
    expect(f.committedCalls).toHaveLength(0);
  });

  it.each([{ ownerConsent: false }, { expired: true }, { blocked: true }])("does not create a call when lease or pair eligibility fails: %j", async options => {
    enableMedia();
    const f = fixture(options);
    await expect(f.calls.startMatch(callerId, preferences, protocol)).rejects.toMatchObject({ response: { code: "WAITING_AUDIO_NO_MATCH" } });
    expect(f.committedCalls).toHaveLength(0);
    expect(f.counters.updateCount).toBe(0);
  });

  it("fails closed before database work when real media is not ready", async () => {
    configuration.livekitCallRoomsExplicitOnly = false;
    const prisma = { $transaction: async () => { throw new Error("must not touch database"); } };
    const calls = new CallsService(prisma as unknown as PrismaService);
    await expect(calls.startMatch(callerId, preferences, protocol)).rejects.toMatchObject({ response: { code: "CALL_MEDIA_UNAVAILABLE" } });
  });

  it("a simultaneous replay can create only one call and consumes consent once", async () => {
    enableMedia();
    const f = fixture();
    const results = await Promise.allSettled([
      f.calls.startMatch(callerId, preferences, protocol),
      f.calls.startMatch(callerId, preferences, protocol),
    ]);
    expect(results.filter(result => result.status === "fulfilled")).toHaveLength(1);
    expect(f.committedCalls).toHaveLength(1);
    expect(f.owner.waitingCallDirectAudioJoin).toBe(false);
  });

  it("rolls back the staged call when the lease compare-and-set loses a race", async () => {
    enableMedia();
    const f = fixture({ consumeRace: true });
    await expect(f.calls.startMatch(callerId, preferences, protocol)).rejects.toMatchObject({ response: { code: "WAITING_AUDIO_LEASE_CONSUMED" } });
    expect(f.committedCalls).toHaveLength(0);
  });
});
