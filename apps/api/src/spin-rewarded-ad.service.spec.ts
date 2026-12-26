import { afterEach, beforeEach, describe, expect, it, jest } from "@jest/globals";
import { randomUUID } from "node:crypto";
import { SpinService } from "./spin.service.js";
import type { PrismaService } from "./prisma.service.js";
import { ADMOB_TEST_UNITS } from "./spin-admob-ssv.js";
import { configuration } from "./config.js";

const userId = "d5192b92-d6d8-4f1b-a693-1fc13bb8b5a7";
const other = "b317fca2-17d1-48a0-8940-dd7887aa4684";
type Grant = { id: string; userId: string; idempotencyKey: string; adUnit: string | null; grantedAt: Date; expiresAt: Date | null; verifiedAt: Date | null; providerEventId: string | null; consumedAt: Date | null };
type Claim = { id: string; userId: string; idempotencyKey: string; source: "DAILY_FREE" | "REWARDED_AD"; claimedAt: Date; rewardId: string; configurationVersion: number; credits: number };

function fixture() {
  const grants: Grant[] = [];
  const claims: Claim[] = [];
  const ledger: { userId: string; direction: string; credits: number }[] = [];
  const now = () => new Date();
  const createClaim = jest.fn(async ({ data }: { data: Omit<Claim, "id" | "claimedAt"> }) => {
    const claim = { id: randomUUID(), ...data, claimedAt: now() }; claims.push(claim); return claim;
  });
  const tx = {
    $queryRaw: async (query: { sql?: string; text?: string; values: unknown[] }) => {
      const sql = query.sql ?? query.text ?? "";
      if (sql.includes("FROM spin_ad_grants WHERE id")) {
        const grant = grants.find(g => g.id === query.values[0]);
        return grant ? [{ granted_at_ms: BigInt(grant.grantedAt.getTime()), expires_at_ms: grant.expiresAt ? BigInt(grant.expiresAt.getTime()) : null }] : [];
      }
      if (sql.includes("count(*) AS completed")) {
        const [id, start] = query.values as [string, Date];
        const active = grants.filter(g => g.userId === id && g.providerEventId && g.verifiedAt && g.verifiedAt >= start);
        return [{ completed: BigInt(active.length), spins: BigInt(active.filter(g => !g.consumedAt).length), oldest_ms: active.length ? BigInt(Math.min(...active.map(g => g.verifiedAt!.getTime()))) : null }];
      }
      return [];
    },
    user: { findFirst: async ({ where }: { where: { id: string } }) => [userId, other].includes(where.id) ? { id: where.id } : null, findUnique: async ({ where }: { where: { id: string } }) => where.id === userId ? { qaTestAccount: true, status: "ACTIVE", acceptedTermsAt: new Date(), acceptedPrivacyAt: new Date(), phoneE164: "+16786971680" } : null },
    spinRewardConfig: { findUnique: async () => ({ id: "default", enabled: true, cooldownHours: 24, configVersion: 1, rewards: [{ id: randomUUID(), credits: 5, weightBasisPoints: 10000, displayName: "5 Demo UCoins", color: "#EC008C", sortOrder: 0 }] }) },
    spinAdGrant: {
      count: async ({ where }: { where: { userId: string; grantedAt: { gte: Date } } }) => grants.filter(g => g.userId === where.userId && g.adUnit && g.grantedAt >= where.grantedAt.gte).length,
      findUnique: async ({ where }: { where: { id?: string; providerEventId?: string; userId_idempotencyKey?: { userId: string; idempotencyKey: string } } }) => grants.find(g => where.id ? g.id === where.id : where.providerEventId ? g.providerEventId === where.providerEventId : g.userId === where.userId_idempotencyKey?.userId && g.idempotencyKey === where.userId_idempotencyKey?.idempotencyKey) ?? null,
      findFirst: async ({ where }: { where: { userId: string; verifiedAt: null | { gte: Date }; consumedAt?: null; expiresAt?: { gt: Date }; providerEventId?: { not: null } } }) =>
        grants.find(g => g.userId === where.userId && (where.verifiedAt === null ? !g.verifiedAt && g.expiresAt && !!where.expiresAt && g.expiresAt > where.expiresAt.gt : g.verifiedAt && g.verifiedAt >= where.verifiedAt.gte && g.providerEventId && !g.consumedAt)) ?? null,
      create: async ({ data }: { data: Pick<Grant, "userId" | "idempotencyKey" | "adUnit" | "grantedAt" | "expiresAt"> }) => {
        const grant: Grant = { id: randomUUID(), ...data, verifiedAt: null, providerEventId: null, consumedAt: null }; grants.push(grant); return grant;
      },
      update: async ({ where, data }: { where: { id: string }; data: Partial<Grant> }) => { const grant = grants.find(g => g.id === where.id)!; Object.assign(grant, data); return grant; },
      updateMany: async ({ where, data }: { where: { id: string; userId: string }; data: Partial<Grant> }) => {
        const grant = grants.find(g => g.id === where.id && g.userId === where.userId && !g.verifiedAt && !g.providerEventId); if (grant) Object.assign(grant, data);
      },
    },
    spinClaim: {
      findUnique: async ({ where }: { where: { userId_idempotencyKey: { userId: string; idempotencyKey: string } } }) => claims.find(c => c.userId === where.userId_idempotencyKey.userId && c.idempotencyKey === where.userId_idempotencyKey.idempotencyKey) ?? null,
      findFirst: async ({ where }: { where: { userId: string; source: string } }) => claims.filter(c => c.userId === where.userId && c.source === where.source).at(-1) ?? null,
      aggregate: async ({ where }: { where: { claimedAt: { gte: Date } } }) => ({ _sum: { credits: claims.filter(c => c.claimedAt >= where.claimedAt.gte).reduce((sum, c) => sum + c.credits, 0) } }),
      create: createClaim,
    },
    ledgerEntry: {
      create: async ({ data }: { data: { userId: string; direction: string; credits: number } }) => { ledger.push(data); return data; },
      aggregate: async ({ where }: { where: { userId: string; direction: string } }) => ({ _sum: { credits: ledger.filter(l => l.userId === where.userId && l.direction === where.direction).reduce((a, l) => a + l.credits, 0) } }),
    },
  };
  let pending: Promise<unknown> = Promise.resolve();
  const prisma = { $transaction: <T>(cb: (tx: unknown) => Promise<T>) => {
    // Mimic transaction serialization in tests; the actual database locks and
    // unique event constraint are checked separately in the integration fixture.
    const result = pending.then(() => cb(tx));
    pending = result.catch(() => undefined);
    return result;
  } };
  return { service: new SpinService(prisma as unknown as PrismaService), grants, claims, ledger, createClaim };
}
function signedReceipt(attemptId: string, eventId = randomUUID().replaceAll("-", "")) {
  // Synthetic post-signature receipt for service-only tests; cryptography has
  // a separate executable test with generated ECDSA keys.
  return { attemptId, eventId, adUnit: ADMOB_TEST_UNITS.android, rewardedAt: new Date() };
}
const initial = process.env.SPIN_ADMOB_QA_ENABLED;
const initialNodeEnv = process.env.NODE_ENV;
beforeEach(() => { process.env.SPIN_ADMOB_QA_ENABLED = "true"; process.env.NODE_ENV = "development"; configuration.spinDailyRewardBudgetCredits = 1000; });
afterEach(() => { configuration.spinDailyRewardBudgetCredits = 0; if (initialNodeEnv === undefined) delete process.env.NODE_ENV; else process.env.NODE_ENV = initialNodeEnv; if (initial === undefined) delete process.env.SPIN_ADMOB_QA_ENABLED; else process.env.SPIN_ADMOB_QA_ENABLED = initial; });

describe("server-verified rewarded ad spins", () => {
  it("requires enabled QA, cannot spend an unverified completion, and does not affect free cooldown", async () => {
    const { service, grants } = fixture();
    delete process.env.SPIN_ADMOB_QA_ENABLED;
    await expect(service.startRewardedAd(userId, "android", "ad-attempt-0000001")).rejects.toMatchObject({ response: { code: "SPIN_AD_UNAVAILABLE" } });
    process.env.SPIN_ADMOB_QA_ENABLED = "true";
    await expect(service.startRewardedAd(other, "android", "ad-unauthorized-0001")).rejects.toMatchObject({ response: { code: "SPIN_AD_UNAVAILABLE" } });
    const session = await service.startRewardedAd(userId, "android", "ad-attempt-0000001");
    await expect(service.claim(userId, "ad-spin-000000001", "REWARDED_AD")).rejects.toMatchObject({ response: { code: "SPIN_AD_GRANT_UNAVAILABLE" } });
    expect(grants[0]?.verifiedAt).toBeNull();
    expect((await service.status(userId)).eligible).toBe(true);
    await service.acceptVerifiedAd(signedReceipt(session.id));
    const claim = await service.claim(userId, "ad-spin-000000001", "REWARDED_AD");
    expect(claim.claim?.source).toBe("REWARDED_AD");
    expect(claim.eligible).toBe(true);
    expect(claim.rewardedAd?.spinsAvailable).toBe(0);
  });

  it("grants at most one spin for a callback, and neither replay nor concurrent presses double credits", async () => {
    const { service, ledger } = fixture();
    const session = await service.startRewardedAd(userId, "android", "ad-attempt-0000002");
    const receipt = signedReceipt(session.id);
    await Promise.all([service.acceptVerifiedAd(receipt), service.acceptVerifiedAd(receipt)]);
    const [first, replay] = await Promise.all([service.claim(userId, "ad-spin-000000002", "REWARDED_AD"), service.claim(userId, "ad-spin-000000002", "REWARDED_AD")]);
    expect(first.claim?.id).toEqual(replay.claim?.id);
    expect(replay.claim?.replayed).toBe(true);
    expect(ledger).toHaveLength(1);
    await expect(service.claim(userId, "ad-spin-000000003", "REWARDED_AD")).rejects.toMatchObject({ response: { code: "SPIN_AD_GRANT_UNAVAILABLE" } });
  });

  it("keeps a verified one-use ad entitlement unconsumed when the global budget is closed", async () => {
    configuration.spinDailyRewardBudgetCredits = 0;
    const { service, grants, claims, ledger } = fixture();
    const attempt = await service.startRewardedAd(userId, "android", "ad-budget-attempt-01");
    const grant = grants.find((item) => item.id === attempt.id)!;
    const receipt = signedReceipt(attempt.id, "budget-gate-event-0001");
    await service.acceptVerifiedAd(receipt);

    await expect(service.claim(userId, "ad-budget-claim-0001", "REWARDED_AD")).rejects.toMatchObject({
      response: { code: "SPIN_BUDGET_NOT_CONFIGURED" },
    });
    expect(grant.consumedAt).toBeNull();
    expect(claims).toHaveLength(0);
    expect(ledger).toHaveLength(0);
  });

  it("rejects wrong ad unit, expired and cancelled attempts, and binds grant owner", async () => {
    const { service, grants } = fixture();
    const session = await service.startRewardedAd(userId, "android", "ad-attempt-0000003");
    await expect(service.acceptVerifiedAd({ ...signedReceipt(session.id), adUnit: ADMOB_TEST_UNITS.ios })).rejects.toMatchObject({ response: { code: "SPIN_AD_INVALID_ATTEMPT" } });
    await service.cancelRewardedAd(other, session.id);
    expect(grants[0]?.expiresAt?.getTime()).toBeGreaterThan(Date.now());
    await service.cancelRewardedAd(userId, session.id);
    if (!grants[0]) throw new Error("Expected grant");
    grants[0].expiresAt = new Date(Date.now() - 1000);
    await expect(service.acceptVerifiedAd(signedReceipt(session.id))).rejects.toMatchObject({ response: { code: "SPIN_AD_INVALID_ATTEMPT" } });
    expect((await service.status(userId)).rewardedAd?.spinsAvailable).toBe(0);
  });

  it("counts ten verified ad views in rolling 24 hours independently of the free spin", async () => {
    const { service, grants } = fixture();
    for (let i = 0; i < 10; i++) {
      const session = await service.startRewardedAd(userId, "android", `ad-attempt-limit-${i}`);
      await service.acceptVerifiedAd(signedReceipt(session.id));
    }
    expect((await service.status(userId)).rewardedAd).toMatchObject({ dailyLimit: 10, viewsRemaining: 0, spinsAvailable: 10 });
    await expect(service.startRewardedAd(userId, "android", "ad-attempt-limit-10")).rejects.toMatchObject({ response: { code: "SPIN_AD_LIMIT_REACHED" } });
    const free = await service.claim(userId, "free-spin-limit-01");
    expect(free.claim?.source).toBe("DAILY_FREE");
    expect(free.rewardedAd?.spinsAvailable).toBe(10);
    if (!grants[0]) throw new Error("Expected grant");
    grants[0].verifiedAt = new Date(Date.now() - 86400001);
    expect((await service.status(userId)).rewardedAd).toMatchObject({ dailyLimit: 10, viewsRemaining: 1, spinsAvailable: 9 });
  });
});
