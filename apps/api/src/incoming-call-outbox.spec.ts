import { jest } from "@jest/globals";
import { ServiceUnavailableException } from "@nestjs/common";
import type { PrismaService } from "./prisma.service.js";
import type { Prisma } from "@prisma/client";
import { configuration } from "./config.js";
import { enqueueDirectRingPush, processDirectRingPush } from "./incoming-call-outbox.js";
import { InvalidNativePushTokenError } from "./native-push.service.js";
import { grantBackgroundLease } from "./background-call-lease.service.js";

describe("durable direct incoming alert", () => {
  const now = new Date("2026-12-26T06:00:00Z");
  const call = { id: "ring", receiverId: "receiver", createdAt: now };
  const original = configuration.durableDirectIncomingCallPushEnabled;
  const originalPush = configuration.nativeIncomingCallPushEnabled;
  afterEach(() => { configuration.durableDirectIncomingCallPushEnabled = original; configuration.nativeIncomingCallPushEnabled = originalPush; });
  const fixture = () => {
    const findMany = jest.fn(async () => [{ id: "reg", userId: "receiver", sessionId: "session", installationId: "install" }]);
    const createMany = jest.fn(async (_args: unknown) => ({ count: 1 }));
    return { tx: { nativePushRegistration: { findMany }, incomingCallPushDelivery: { createMany } } as unknown as Prisma.TransactionClient, findMany, createMany };
  };
  it("does not query registrations with durable flag off", async () => {
    configuration.nativeIncomingCallPushEnabled = true;
    configuration.durableDirectIncomingCallPushEnabled = false;
    const f = fixture();
    await enqueueDirectRingPush(f.tx, call, now);
    expect(f.findMany).not.toHaveBeenCalled();
  });
  it("writes an idempotent session/installation-bound row inside caller transaction", async () => {
    configuration.nativeIncomingCallPushEnabled = true;
    configuration.durableDirectIncomingCallPushEnabled = true;
    const f = fixture();
    await enqueueDirectRingPush(f.tx, call, now);
    expect(f.createMany).toHaveBeenCalledWith({ skipDuplicates: true, data: [{ callId: "ring", registrationId: "reg", recipientUserId: "receiver", sessionId: "session", installationId: "install", idempotencyKey: "incoming:ring:reg", availableAt: now, expiresAt: new Date(now.getTime() + 30_000) }] });
  });
  it("does not queue an already expired call", async () => {
    configuration.nativeIncomingCallPushEnabled = true;
    configuration.durableDirectIncomingCallPushEnabled = true;
    const f = fixture();
    await enqueueDirectRingPush(f.tx, call, new Date(now.getTime() + 30_000));
    expect(f.findMany).not.toHaveBeenCalled();
  });
  it("does not grant background receive until delivery proof is reviewed", async () => {
    const f = fixture();
    await expect(grantBackgroundLease(f.tx, { supports: () => true, send: async () => undefined }, "receiver", "session", "install", "reg", now)).rejects.toBeInstanceOf(ServiceUnavailableException);
  });
});

describe("durable direct ringing worker", () => {
  const original = configuration.durableDirectIncomingCallPushEnabled;
  const originalPush = configuration.nativeIncomingCallPushEnabled;
  beforeEach(() => { configuration.nativeIncomingCallPushEnabled = true; configuration.durableDirectIncomingCallPushEnabled = true; });
  afterEach(() => { configuration.durableDirectIncomingCallPushEnabled = original; configuration.nativeIncomingCallPushEnabled = originalPush; });
  const fixture = (opts: { blocked?: boolean; expired?: boolean; revoked?: boolean; ringEnded?: boolean; rotated?: boolean; providerInvalid?:boolean; rotatedDuringSend?:boolean; providerFailure?:boolean } = {}) => {
    const user = { status: "ACTIVE", presencePreference: "ONLINE", dateOfBirth: new Date("1990-01-01"), audioCallsEnabled: true, videoCallsEnabled: true };
    const reg = { id: "reg", userId: "receiver", installationId: "install", sessionId: "sid", tokenHash: "hash", provider: "FCM", environment: "DEVELOPMENT", authorizedEvents: ["INCOMING_CALL"], session: { userId: "receiver", revokedAt: opts.revoked ? new Date() : null, expiresAt: null }, user };
    const row = { id: "delivery", registration: reg, recipientUserId: "receiver", sessionId: "sid", installationId: "install", expiresAt: new Date(Date.now() + (opts.expired ? -1000 : 25_000)), idempotencyKey: "incoming:ring:reg", call: { id: "ring", status: "RINGING", receiverId: "receiver", initiatorId: "caller", initiator: user, mode: "AUDIO" } };
    const updateMany = jest.fn(async (_args: unknown) => ({ count: 1 }));
    const deleteMany=jest.fn(async (_args:unknown)=>({count:opts.rotatedDuringSend?0:1}));
    const findFirstCall = jest.fn(async ({ where }: { where: { id: string | object } }) => typeof where.id === "object" || opts.ringEnded ? null : { id: "ring" });
    const prisma = {
      incomingCallPushDelivery: { updateMany, findUnique: async () => row },
      $transaction: async (fn: (tx: unknown) => Promise<unknown>) => fn({ $queryRaw: async () => [{ id: "delivery" }] }),
      userBlock: { findFirst: async () => opts.blocked ? { id: "block" } : null },
      callSession: { findFirst: findFirstCall },
      nativePushRegistration: { findFirst: async () => opts.rotated ? null : { id: "reg" }, deleteMany },
    } as unknown as PrismaService;
    const send = jest.fn(async (_input: unknown) => {if(opts.providerInvalid)throw new InvalidNativePushTokenError();if(opts.providerFailure)throw new Error("provider failure");});
    const provider = { supports: () => true, send };
    return { prisma, send, provider, updateMany, deleteMany, expiresAt: row.expiresAt };
  };
  it("sends one bounded generic alert for the exact authorized current ring", async () => {
    const f = fixture();
    await processDirectRingPush(f.prisma, f.provider, () => "mock-token");
    expect(f.send).toHaveBeenCalledTimes(1);
    expect(f.send).toHaveBeenCalledWith(expect.objectContaining({ event: "INCOMING_CALL", payload: { route: "call", callId: "ring" }, expiresAt: f.expiresAt, idempotencyKey: "incoming:ring:reg" }));
    expect(f.updateMany).toHaveBeenLastCalledWith(expect.objectContaining({ data: expect.objectContaining({ status: "DELIVERED" }) }));
  });
  it.each([false,true])("revokes only the rejected binding, preserving a token rotated during send: %s", async rotatedDuringSend=>{
    const f=fixture({providerInvalid:true,rotatedDuringSend});
    await processDirectRingPush(f.prisma,f.provider,()=>"mock-token");
    expect(f.deleteMany).toHaveBeenCalledTimes(1);
    expect(f.deleteMany).toHaveBeenCalledWith({where:{id:"reg",userId:"receiver",sessionId:"sid",installationId:"install",tokenHash:"hash"}});
    expect(f.updateMany).toHaveBeenLastCalledWith(expect.objectContaining({data:expect.objectContaining({status:"CANCELLED"})}));
  });
  it("does not delete a valid token for ambiguous provider failure",async()=>{
    const f=fixture({providerFailure:true});
    await processDirectRingPush(f.prisma,f.provider,()=>"mock-token");
    expect(f.deleteMany).not.toHaveBeenCalled();
    expect(f.updateMany).toHaveBeenLastCalledWith(expect.objectContaining({data:expect.objectContaining({status:"FAILED"})}));
  });
  it.each([{ blocked: true }, { revoked: true }, { ringEnded: true }, { rotated: true }, { expired: true }])("does not send on invalidated delivery %j", async opts => {
    const f = fixture(opts);
    await processDirectRingPush(f.prisma, f.provider, () => { throw new Error("must not decrypt"); });
    expect(f.send).not.toHaveBeenCalled();
    expect(f.updateMany).toHaveBeenLastCalledWith(expect.objectContaining({ data: expect.objectContaining({ status: opts.expired ? "EXPIRED" : "CANCELLED" }) }));
  });
});