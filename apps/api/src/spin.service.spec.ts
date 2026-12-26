import { describe, expect, it, jest } from "@jest/globals";
import { SpinService } from "./spin.service.js";
import type { PrismaService } from "./prisma.service.js";
import { configuration } from "./config.js";

const userId = "d5192b92-d6d8-4f1b-a693-1fc13bb8b5a7";

function fixture(initialClaimedAt: Date | null = null, rewards = [
  { id: "reward-5", credits: 5, weightBasisPoints: 7500, displayName: "5 UCoins", color: "#EC008C", sortOrder: 0 },
  { id: "reward-25", credits: 25, weightBasisPoints: 2500, displayName: "25 UCoins", color: "#F59E0B", sortOrder: 1 },
]) {
  const claims: Array<{ id: string; userId: string; idempotencyKey: string; credits: number; rewardId: string | null; configurationVersion: number; claimedAt: Date }> = [];
  const ledger: Array<{ direction: "CREDIT" | "DEBIT"; credits: number; reason: string; referenceId: string | null }> = [];
  const createClaim = jest.fn(async (args: { data: { userId: string; idempotencyKey: string; credits: number; rewardId: string; configurationVersion: number } }) => {
    const claim = { id: `claim-${claims.length + 1}`, ...args.data, claimedAt: new Date() };
    claims.push(claim);
    return claim;
  });
  const createLedger = jest.fn(async (args: { data: (typeof ledger)[number] }) => {
    ledger.push(args.data);
    return args.data;
  });
  if (initialClaimedAt) claims.push({ id: "previous-claim", userId, idempotencyKey: "previous-idempotency-key", credits: 10, rewardId: "reward-10", configurationVersion: 1, claimedAt: initialClaimedAt });

  const queryRaw = jest.fn(async (_query: unknown) => []);
  const tx = {
    $queryRaw: queryRaw,
    user: { findFirst: async () => ({ id: userId }) },
    spinRewardConfig: {
      findUnique: async () => ({
        id: "default",
        enabled: true,
        cooldownHours: 24,
        configVersion: 7,
        updatedAt: new Date(),
        rewards,
      }),
    },
    spinClaim: {
      findUnique: async ({ where }: { where: { userId_idempotencyKey: { userId: string; idempotencyKey: string } } }) =>
        claims.find((claim) => claim.userId === where.userId_idempotencyKey.userId && claim.idempotencyKey === where.userId_idempotencyKey.idempotencyKey) ?? null,
      findFirst: async ({ where }: { where: { userId: string; source: string } }) => claims.filter(claim => claim.userId === where.userId).slice().sort((first, second) => second.claimedAt.getTime() - first.claimedAt.getTime())[0] ?? null,
      aggregate: async ({ where }: { where: { claimedAt: { gte: Date } } }) => ({
        _sum: { credits: claims.filter(claim => claim.claimedAt >= where.claimedAt.gte).reduce((sum, claim) => sum + claim.credits, 0) },
      }),
      create: createClaim,
    },
    ledgerEntry: {
      create: createLedger,
      aggregate: async ({ where }: { where: { direction: "CREDIT" | "DEBIT" } }) => ({
        _sum: { credits: ledger.filter((entry) => entry.direction === where.direction).reduce((sum, entry) => sum + entry.credits, 0) },
      }),
    },
  };
  let tail: Promise<unknown> = Promise.resolve();
  const prisma = { $transaction: <T>(callback: (transaction: typeof tx) => Promise<T>) => {
    const result = tail.then(() => callback(tx));
    tail = result.catch(() => undefined);
    return result;
  } };
  return { service: new SpinService(prisma as unknown as PrismaService), createClaim, createLedger, claims, queryRaw };
}

describe("SpinService", () => {
  beforeEach(() => { configuration.spinDailyRewardBudgetCredits = 100; });
  afterEach(() => { configuration.spinDailyRewardBudgetCredits = 0; });

  it("awards a server-selected configured reward exactly once for an idempotency key", async () => {
    const { service, createClaim, createLedger } = fixture();
    const first = await service.claim(userId, "client-claim-uuid-0001");
    const replay = await service.claim(userId, "client-claim-uuid-0001");

    expect([5, 25]).toContain(first.claim?.credits);
    expect(first).toMatchObject({
      eligible: false,
      configurationVersion: 7,
      claim: { replayed: false, configurationVersion: 7, rewardId: expect.stringMatching(/^reward-/), source: "DAILY_FREE", status: "COMPLETED" },
      unit: "DEMO_UCOINS",
      isSimulation: true,
    });
    expect(replay).toMatchObject({ claim: { id: first.claim?.id, replayed: true }, balance: first.balance });
    // A second, deliberately distinct idempotency key cannot mint another daily spin.
    await expect(service.claim(userId, "new-distinct-claim-key-0002")).rejects.toMatchObject({ response: { code: "SPIN_COOLDOWN" } });
    await expect(service.status(userId)).resolves.toMatchObject({ eligible: false, balance: first.balance });
    expect(createClaim).toHaveBeenCalledTimes(1);
    expect(createLedger).toHaveBeenCalledTimes(1);
    expect(createLedger).toHaveBeenCalledWith({
      data: expect.objectContaining({
        userId,
        direction: "CREDIT",
        credits: first.claim?.credits,
        reason: "SPIN_REWARD",
        referenceId: first.claim?.id,
      }),
    });
  });

  it("records a zero-credit outcome without creating a wallet ledger entry", async () => {
    const { service, createClaim, createLedger } = fixture(null, [
      { id: "reward-no-win", credits: 0, weightBasisPoints: 10_000, displayName: "Better Luck Next Time", color: "#8B5CF6", sortOrder: 0 },
    ]);

    const result = await service.claim(userId, "client-claim-uuid-0003");

    expect(result.claim).toMatchObject({ credits: 0, rewardId: "reward-no-win", configurationVersion: 7, status: "COMPLETED" });
    expect(createClaim).toHaveBeenCalledTimes(1);
    expect(createLedger).not.toHaveBeenCalled();
    expect(result.balance).toBe(0);
  });

  it("replays the committed receipt without another grant even after the budget closes", async () => {
    const { service, createLedger } = fixture();
    const first = await service.claim(userId, "budget-replay-claim-0001");
    configuration.spinDailyRewardBudgetCredits = 0;

    const replay = await service.claim(userId, "budget-replay-claim-0001");
    expect(replay.claim).toMatchObject({ id: first.claim?.id, replayed: true, credits: first.claim?.credits });
    expect(createLedger).toHaveBeenCalledTimes(first.claim?.credits ? 1 : 0);
  });

  it("releases budget from claims older than the rolling 24-hour window", async () => {
    configuration.spinDailyRewardBudgetCredits = 25;
    const { service, createClaim } = fixture(new Date(Date.now() - 25 * 60 * 60 * 1000), [
      { id: "reward-five", credits: 5, weightBasisPoints: 10_000, displayName: "5 UCoins", color: "#EC008C", sortOrder: 0 },
    ]);

    await expect(service.claim(userId, "budget-window-reset-01")).resolves.toMatchObject({ claim: { credits: 5 } });
    expect(createClaim).toHaveBeenCalledTimes(1);
  });

  it("rejects a distinct claim key during the configured cooldown", async () => {
    const { service, createClaim } = fixture(new Date());

    await expect(service.claim(userId, "client-claim-uuid-0002")).rejects.toMatchObject({
      response: { code: "SPIN_COOLDOWN" },
    });
    expect(createClaim).not.toHaveBeenCalled();
  });

  it("returns the active campaign cooldown for the customer rules screen", async () => {
    const { service } = fixture();
    await expect(service.status(userId)).resolves.toMatchObject({ cooldownHours: 24, eligible: true });
  });

  it("fails closed when no daily reward budget is configured", async () => {
    configuration.spinDailyRewardBudgetCredits = 0;
    const { service, createClaim, createLedger } = fixture();

    await expect(service.claim(userId, "budget-disabled-claim-01")).rejects.toMatchObject({
      response: { code: "SPIN_BUDGET_NOT_CONFIGURED" },
    });
    await expect(service.status(userId)).resolves.toMatchObject({ eligible: false, unavailableReason: "BUDGET_NOT_CONFIGURED" });
    expect(createClaim).not.toHaveBeenCalled();
    expect(createLedger).not.toHaveBeenCalled();
  });

  it("does not admit a spin whose largest configured outcome exceeds remaining budget", async () => {
    configuration.spinDailyRewardBudgetCredits = 25;
    const { service, createClaim, createLedger } = fixture();
    await service.claim(userId, "budget-first-claim-0001");

    await expect(service.claim("b317fca2-17d1-48a0-8940-dd7887aa4684", "budget-second-claim-02")).rejects.toMatchObject({
      response: { code: "SPIN_DAILY_BUDGET_REACHED" },
    });
    expect(createClaim).toHaveBeenCalledTimes(1);
    expect(createLedger).toHaveBeenCalledTimes(1);
  });

  it("serializes concurrent claims so the global daily budget is never exceeded", async () => {
    configuration.spinDailyRewardBudgetCredits = 25;
    const { service, claims, createLedger, queryRaw } = fixture();
    const otherUserId = "b317fca2-17d1-48a0-8940-dd7887aa4684";

    const outcomes = await Promise.allSettled([
      service.claim(userId, "budget-race-user-one-01"),
      service.claim(otherUserId, "budget-race-user-two-02"),
    ]);
    const successes = outcomes.filter((outcome) => outcome.status === "fulfilled");
    const failures = outcomes.filter((outcome) => outcome.status === "rejected");

    expect(successes).toHaveLength(1);
    expect(failures).toHaveLength(1);
    expect(claims.reduce((sum, claim) => sum + claim.credits, 0)).toBeLessThanOrEqual(25);
    expect(createLedger).toHaveBeenCalledTimes(1);
    const lockQueries = queryRaw.mock.calls.map(([query]) => {
      const sql = query as { sql?: string; text?: string; strings?: readonly string[] };
      return sql.sql ?? sql.text ?? sql.strings?.join("") ?? "";
    }).filter((query) => query.includes("spin_reward_configs") && query.includes("FOR UPDATE"));
    expect(lockQueries).toHaveLength(2);
  });

  it("returns only the signed-in user's paginated spin history", async () => {
    const claimedAt = new Date("2026-12-15T12:00:00.000Z");
    const prisma = {
      user: { findFirst: async () => ({ id: userId }) },
      spinClaim: {
        findMany: async (args: { where: { userId: string }; skip: number; take: number }) => {
          expect(args).toMatchObject({ where: { userId }, skip: 20, take: 10 });
          return [{ id: "spin-history-id", credits: 25, rewardId: "reward-25", configurationVersion: 3, claimedAt }];
        },
        count: async ({ where }: { where: { userId: string } }) => {
          expect(where).toEqual({ userId });
          return 21;
        },
      },
      $transaction: async (operations: Promise<unknown>[]) => Promise.all(operations),
    };
    const service = new SpinService(prisma as unknown as PrismaService);

    await expect(service.history(userId, 3, 10)).resolves.toEqual({
      items: [{ id: "spin-history-id", credits: 25, rewardId: "reward-25", configurationVersion: 3, source: "DAILY_FREE", status: "COMPLETED", claimedAt: claimedAt.toISOString() }],
      page: 3,
      pageSize: 10,
      total: 21,
    });
  });
});
