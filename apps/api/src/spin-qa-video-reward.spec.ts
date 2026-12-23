import { afterEach, beforeEach, describe, expect, it, jest } from "@jest/globals";
import { SpinService } from "./spin.service.js";
import type { PrismaService } from "./prisma.service.js";

const userId = "d5192b92-d6d8-4f1b-a693-1fc13bb8b5a7";
const qaUser = { phoneE164: "+16786971680", qaTestAccount: true, status: "ACTIVE", acceptedTermsAt: new Date(), acceptedPrivacyAt: new Date() };
const oldEnv = { node: process.env.NODE_ENV, qa: process.env.QA_SPIN_SIMULATION_ENABLED, ads: process.env.SPIN_ADMOB_QA_ENABLED };

function fixture(queryResults: unknown[], attempt?: Record<string, unknown>) {
  const rows = [...queryResults];
  const tx = {
    $queryRaw: jest.fn(async () => rows.shift() ?? []),
    $executeRaw: jest.fn(async () => 1),
    user: { findUnique: jest.fn(async () => qaUser) },
    spinAdGrant: {
      findFirst: jest.fn(async () => null),
      findUnique: jest.fn(async () => attempt ?? null),
      create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => ({ id: "attempt-1", ...data })),
      update: jest.fn(async () => ({})),
    },
  };
  const prisma = { $transaction: async (callback: (tx: unknown) => unknown) => callback(tx) };
  return { service: new SpinService(prisma as unknown as PrismaService), tx };
}

describe("private QA video spin reward", () => {
  beforeEach(() => {
    process.env.NODE_ENV = "development";
    process.env.QA_SPIN_SIMULATION_ENABLED = "true";
    process.env.SPIN_ADMOB_QA_ENABLED = "false";
  });
  afterEach(() => {
    if (oldEnv.node === undefined) delete process.env.NODE_ENV; else process.env.NODE_ENV = oldEnv.node;
    if (oldEnv.qa === undefined) delete process.env.QA_SPIN_SIMULATION_ENABLED; else process.env.QA_SPIN_SIMULATION_ENABLED = oldEnv.qa;
    if (oldEnv.ads === undefined) delete process.env.SPIN_ADMOB_QA_ENABLED; else process.env.SPIN_ADMOB_QA_ENABLED = oldEnv.ads;
  });

  it("starts a private QA attempt under the Spin simulation gate without enabling AdMob", async () => {
    const { service, tx } = fixture([[{ id: userId }], [{ available: 0n, ads: 0n, carts: 0n }]]);
    await expect(service.startQaVideo(userId)).resolves.toMatchObject({ id: "attempt-1", expiresAt: expect.any(String) });
    expect(tx.spinAdGrant.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ idempotencyKey: expect.stringMatching(/^qa-video:/), adUnit: null }) }));
  });

  it("records one private video completion in the capped QA ledger, not the production spin ledger", async () => {
    const now = Date.now();
    const attempt = { id: "attempt-1", userId, idempotencyKey: "qa-video:private", adUnit: null, verifiedAt: null, providerEventId: null };
    const { service, tx } = fixture([
      [{ id: userId }],
      [],
      [{ granted_at_ms: BigInt(now - 1_000), expires_at_ms: BigInt(now + 60_000) }],
      [{ available: 0n, ads: 0n, carts: 0n }],
      [{ available: 1n, ads: 1n, carts: 0n }],
    ], attempt);
    await expect(service.completeQaVideo(userId, "attempt-1")).resolves.toMatchObject({ testOnly: true, availableTestSpins: 1, sampleViewsRemaining: 9 });
    expect(tx.$executeRaw).toHaveBeenCalledTimes(1);
    expect(tx.spinAdGrant.update).toHaveBeenCalledTimes(1);
  });
});
