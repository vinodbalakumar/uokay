import { ConflictException, ForbiddenException, Injectable } from "@nestjs/common";
import type { PaginatedResponse, SpinClaimHistoryItem, SpinStatus } from "@uokay/contracts";
import { Prisma } from "@prisma/client";
import { randomInt } from "node:crypto";
import { configuration } from "./config.js";
import { PrismaService } from "./prisma.service.js";

const SPIN_CONFIG_ID = "default";
const TOTAL_WEIGHT_BASIS_POINTS = 10_000;
type SpinConfig = Prisma.SpinRewardConfigGetPayload<{ include: { rewards: true } }> | null;

@Injectable()
export class SpinService {
  constructor(private readonly prisma: PrismaService) {}

  async status(userId: string): Promise<SpinStatus> {
    return this.prisma.$transaction(async (tx) => {
      await this.assertActiveUser(tx, userId);
      const [config, latestClaim] = await Promise.all([
        this.getConfig(tx),
        tx.spinClaim.findFirst({ where: { userId }, orderBy: [{ claimedAt: "desc" }, { id: "desc" }] }),
      ]);
      return this.toStatus(tx, userId, config, latestClaim, null, new Date());
    });
  }

  async history(userId: string, page: number, limit: number): Promise<PaginatedResponse<SpinClaimHistoryItem>> {
    const user = await this.prisma.user.findFirst({ where: { id: userId, status: "ACTIVE" }, select: { id: true } });
    if (!user) throw new ForbiddenException({ code: "ACCOUNT_UNAVAILABLE", message: "An active account is required for spin history." });
    const where = { userId };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.spinClaim.findMany({ where, orderBy: [{ claimedAt: "desc" }, { id: "desc" }], skip: (page - 1) * limit, take: limit }),
      this.prisma.spinClaim.count({ where }),
    ]);
    return {
      items: items.map((claim) => ({
        id: claim.id,
        credits: claim.credits,
        rewardId: claim.rewardId,
        configurationVersion: claim.configurationVersion,
        source: "DAILY_FREE" as const,
        status: "COMPLETED" as const,
        claimedAt: claim.claimedAt.toISOString(),
      })),
      page,
      pageSize: limit,
      total,
    };
  }

  async claim(userId: string, idempotencyKey: string): Promise<SpinStatus> {
    if (configuration.nodeEnv === "production") {
      throw new ForbiddenException({ code: "SPIN_UNAVAILABLE", message: "Spin rewards are available only in the local demo environment." });
    }

    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw<Array<{ id: string }>>(Prisma.sql`
        SELECT "id" FROM "users" WHERE "id" = ${userId}::uuid FOR UPDATE
      `);
      await this.assertActiveUser(tx, userId);
      await tx.$queryRaw<Array<{ id: string }>>(Prisma.sql`
        SELECT "id" FROM "spin_reward_configs" WHERE "id" = ${SPIN_CONFIG_ID} FOR SHARE
      `);

      const replay = await tx.spinClaim.findUnique({
        where: { userId_idempotencyKey: { userId, idempotencyKey } },
      });
      const [config, latestClaim] = await Promise.all([
        this.getConfig(tx),
        tx.spinClaim.findFirst({ where: { userId }, orderBy: [{ claimedAt: "desc" }, { id: "desc" }] }),
      ]);

      if (replay) {
        return this.toStatus(tx, userId, config, latestClaim, {
          id: replay.id,
          credits: replay.credits,
          rewardId: replay.rewardId,
          configurationVersion: replay.configurationVersion,
          claimedAt: replay.claimedAt,
          replayed: true,
        }, new Date());
      }
      if (!config || !isUsableConfig(config)) {
        throw new ConflictException({ code: "SPIN_UNAVAILABLE", message: "Spin rewards are not currently available." });
      }

      const now = new Date();
      const nextSpinAt = latestClaim
        ? new Date(latestClaim.claimedAt.getTime() + config.cooldownHours * 60 * 60 * 1000)
        : null;
      if (nextSpinAt && now < nextSpinAt) {
        throw new ConflictException({ code: "SPIN_COOLDOWN", message: "The next spin is not available yet." });
      }

      const reward = chooseReward(config.rewards);
      const claim = await tx.spinClaim.create({
        data: {
          userId,
          idempotencyKey,
          credits: reward.credits,
          rewardId: reward.id,
          configurationVersion: config.configVersion,
        },
      });
      if (reward.credits > 0) {
        await tx.ledgerEntry.create({
          data: {
            userId,
            direction: "CREDIT",
            credits: reward.credits,
            reason: "SPIN_REWARD",
            referenceId: claim.id,
          },
        });
      }

      return this.toStatus(tx, userId, config, claim, {
        id: claim.id,
        credits: claim.credits,
        rewardId: claim.rewardId,
        configurationVersion: claim.configurationVersion,
        claimedAt: claim.claimedAt,
        replayed: false,
      }, now);
    });
  }

  private async getConfig(tx: Prisma.TransactionClient) {
    return tx.spinRewardConfig.findUnique({
      where: { id: SPIN_CONFIG_ID },
      include: { rewards: { orderBy: [{ sortOrder: "asc" }, { id: "asc" }] } },
    });
  }

  private async assertActiveUser(tx: Prisma.TransactionClient, userId: string): Promise<void> {
    const user = await tx.user.findFirst({ where: { id: userId, status: "ACTIVE" }, select: { id: true } });
    if (!user) throw new ForbiddenException({ code: "ACCOUNT_UNAVAILABLE", message: "An active account is required for spin rewards." });
  }

  private async toStatus(
    tx: Prisma.TransactionClient,
    userId: string,
    config: SpinConfig,
    latestClaim: { claimedAt: Date } | null,
    claim: { id: string; credits: number; rewardId: string | null; configurationVersion: number; claimedAt: Date; replayed: boolean } | null,
    now: Date,
  ): Promise<SpinStatus> {
    const [credits, debits] = await Promise.all([
      tx.ledgerEntry.aggregate({ where: { userId, direction: "CREDIT" }, _sum: { credits: true } }),
      tx.ledgerEntry.aggregate({ where: { userId, direction: "DEBIT" }, _sum: { credits: true } }),
    ]);
    const usableConfig = config && isUsableConfig(config) ? config : null;
    const cooldownEndsAt = usableConfig && latestClaim
      ? new Date(latestClaim.claimedAt.getTime() + usableConfig.cooldownHours * 60 * 60 * 1000)
      : null;
    const eligible = Boolean(usableConfig) && (!cooldownEndsAt || now >= cooldownEndsAt);
    return {
      eligible,
      nextSpinAt: usableConfig && !eligible ? cooldownEndsAt?.toISOString() ?? null : null,
      cooldownHours: usableConfig?.cooldownHours ?? null,
      configurationVersion: config?.configVersion ?? 0,
      rewards: usableConfig ? usableConfig.rewards.map(({ id, credits: rewardCredits, weightBasisPoints, displayName, color, sortOrder }) => ({
        id,
        credits: rewardCredits,
        weightBasisPoints,
        displayName,
        color,
        sortOrder,
      })) : [],
      claim: claim ? {
        id: claim.id,
        credits: claim.credits,
        rewardId: claim.rewardId,
        configurationVersion: claim.configurationVersion,
        source: "DAILY_FREE" as const,
        status: "COMPLETED" as const,
        claimedAt: claim.claimedAt.toISOString(),
        replayed: claim.replayed,
      } : null,
      balance: (credits._sum.credits ?? 0) - (debits._sum.credits ?? 0),
      unit: "DEMO_UCOINS",
      isSimulation: true,
    };
  }
}

function isUsableConfig(config: SpinConfig): config is NonNullable<SpinConfig> {
  if (!config?.enabled || !Number.isSafeInteger(config.configVersion) || config.configVersion < 1
    || !Number.isInteger(config.cooldownHours) || config.cooldownHours < 1 || config.rewards.length === 0) return false;
  let total = 0;
  const sortOrders = new Set<number>();
  for (const reward of config.rewards) {
    if (typeof reward.id !== "string" || reward.id.length === 0
      || !Number.isSafeInteger(reward.credits) || reward.credits < 0 || reward.credits > 2_000_000_000
      || !Number.isSafeInteger(reward.weightBasisPoints) || reward.weightBasisPoints < 1
      || reward.weightBasisPoints > TOTAL_WEIGHT_BASIS_POINTS
      || typeof reward.displayName !== "string" || reward.displayName.trim().length < 1 || reward.displayName.length > 60
      || typeof reward.color !== "string" || !/^#[0-9A-Fa-f]{6}$/.test(reward.color)
      || !Number.isSafeInteger(reward.sortOrder) || reward.sortOrder < 0 || sortOrders.has(reward.sortOrder)) return false;
    sortOrders.add(reward.sortOrder);
    total += reward.weightBasisPoints;
    if (!Number.isSafeInteger(total) || total > TOTAL_WEIGHT_BASIS_POINTS) return false;
  }
  return total === TOTAL_WEIGHT_BASIS_POINTS;
}

function chooseReward<T extends { id: string; credits: number; weightBasisPoints: number }>(rewards: T[]): T {
  const total = rewards.reduce((sum, reward) => sum + reward.weightBasisPoints, 0);
  let ticket = randomInt(total);
  for (const reward of rewards) {
    if (ticket < reward.weightBasisPoints) return reward;
    ticket -= reward.weightBasisPoints;
  }
  throw new ConflictException({ code: "SPIN_CONFIG_INVALID", message: "Spin reward configuration is invalid." });
}
