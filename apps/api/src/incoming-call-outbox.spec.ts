import { jest } from "@jest/globals";
import { ServiceUnavailableException } from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import { configuration } from "./config.js";
import { enqueueDirectRingPush } from "./incoming-call-outbox.js";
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
