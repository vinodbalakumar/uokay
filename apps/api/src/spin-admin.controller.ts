import { BadRequestException, ConflictException, Controller, ForbiddenException, Get, NotFoundException, Patch, Query, Body, UseGuards } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { AdminAuthGuard, type AdminClaims } from "./admin-auth.guard.js";
import { CurrentAdmin } from "./admin-current.decorator.js";
import { canManageSpinRewards, canReadSpinClaims } from "./admin-authorization.js";
import { data } from "./http.js";
import { PrismaService } from "./prisma.service.js";
import { AdminSpinClaimsQueryDto, UpdateSpinRewardConfigDto } from "./spin-admin.dto.js";
import { configuration } from "./config.js";

const ADMIN_SPIN_CONFIG_ID = "default";

@Controller("admin/spin")
@UseGuards(AdminAuthGuard)
export class SpinAdminController {
  constructor(private readonly prisma: PrismaService) {}

  @Get("config")
  async config(@CurrentAdmin() admin: AdminClaims) {
    if (!canManageSpinRewards(admin.role)) {
      throw new ForbiddenException({ code: "ADMIN_ROLE_FORBIDDEN", message: "Only administrators can view spin reward configuration." });
    }
    const config = await this.prisma.spinRewardConfig.findUnique({
      where: { id: ADMIN_SPIN_CONFIG_ID },
      include: { rewards: { orderBy: [{ sortOrder: "asc" }, { id: "asc" }] } },
    });
    if (!config) throw new NotFoundException({ code: "SPIN_CONFIG_NOT_FOUND", message: "Spin reward configuration was not found. Apply the local spin migration first." });
    return data(configView(config));
  }

  @Patch("config")
  async updateConfig(@CurrentAdmin() admin: AdminClaims, @Body() body: UpdateSpinRewardConfigDto) {
    if (!canManageSpinRewards(admin.role)) {
      throw new ForbiddenException({ code: "ADMIN_ROLE_FORBIDDEN", message: "Only administrators can change spin reward configuration." });
    }
    if (configuration.nodeEnv === "production") {
      throw new ForbiddenException({ code: "SPIN_CONFIG_LOCAL_ONLY", message: "Spin reward configuration is disabled in production." });
    }
    const credits = body.rewards.map((reward) => reward.credits);
    if (new Set(credits).size !== credits.length) {
      throw new BadRequestException({ code: "SPIN_REWARD_DUPLICATE_CREDITS", message: "Each reward credit amount must be unique." });
    }
    const totalWeightBasisPoints = body.rewards.reduce((sum, reward) => sum + reward.weightBasisPoints, 0);
    if (body.enabled && totalWeightBasisPoints !== 10_000) {
      throw new BadRequestException({ code: "SPIN_REWARD_PROBABILITY_INVALID", message: "Enabled reward probabilities must total exactly 10,000 basis points (100%)." });
    }
    const sortOrders = body.rewards.map((reward, index) => reward.sortOrder ?? index);
    if (new Set(sortOrders).size !== sortOrders.length) {
      throw new BadRequestException({ code: "SPIN_REWARD_ORDER_INVALID", message: "Each reward must have a unique display order." });
    }

    try {
      const updated = await this.prisma.$transaction(async (tx) => {
        const previous = await tx.spinRewardConfig.findUnique({
          where: { id: ADMIN_SPIN_CONFIG_ID },
          include: { rewards: { orderBy: [{ sortOrder: "asc" }, { id: "asc" }] } },
        });
        if (!previous) throw new NotFoundException({ code: "SPIN_CONFIG_NOT_FOUND", message: "Spin reward configuration was not found. Apply the local spin migration first." });

        const existingById = new Map(previous.rewards.map((reward) => [reward.id, reward]));
        const suppliedIds = body.rewards.flatMap((reward) => reward.id ? [reward.id] : []);
        if (new Set(suppliedIds).size !== suppliedIds.length) {
          throw new BadRequestException({ code: "SPIN_REWARD_DUPLICATE_ID", message: "Each configured reward must have a unique ID." });
        }
        if (suppliedIds.some((id) => !existingById.has(id))) {
          throw new BadRequestException({ code: "SPIN_REWARD_ID_INVALID", message: "A reward ID does not belong to this configuration." });
        }

        await tx.spinRewardConfig.update({
          where: { id: ADMIN_SPIN_CONFIG_ID },
          data: {
            enabled: body.enabled,
            cooldownHours: body.cooldownHours,
            configVersion: (previous.configVersion ?? 1) + 1,
          },
        });
        const existingByCredits = new Map(previous.rewards.map((reward) => [reward.credits, reward]));
        const nextRewards = body.rewards.map((reward, index) => {
          const existing = reward.id ? existingById.get(reward.id) : existingByCredits.get(reward.credits);
          return {
            id: reward.id ?? existing?.id ?? randomUUID(),
            configId: ADMIN_SPIN_CONFIG_ID,
            credits: reward.credits,
            weightBasisPoints: reward.weightBasisPoints,
            displayName: reward.displayName ?? (existing?.credits === reward.credits ? existing.displayName : defaultRewardName(reward.credits)),
            color: reward.color ?? (existing?.credits === reward.credits ? existing.color : defaultRewardColor(reward.credits)),
            sortOrder: reward.sortOrder ?? (existing?.credits === reward.credits ? existing.sortOrder : index),
          };
        });
        await tx.spinRewardOption.deleteMany({
          where: { configId: ADMIN_SPIN_CONFIG_ID, id: { notIn: nextRewards.map((reward) => reward.id) } },
        });
        await Promise.all(nextRewards.map((reward) => tx.spinRewardOption.upsert({
          where: { id: reward.id },
          create: reward,
          update: {
            credits: reward.credits,
            weightBasisPoints: reward.weightBasisPoints,
            displayName: reward.displayName,
            color: reward.color,
            sortOrder: reward.sortOrder,
          },
        })));
        const current = await tx.spinRewardConfig.findUniqueOrThrow({
          where: { id: ADMIN_SPIN_CONFIG_ID },
          include: { rewards: { orderBy: [{ sortOrder: "asc" }, { id: "asc" }] } },
        });
        await tx.adminAuditLog.create({
          data: {
            adminId: admin.sub,
            action: "SPIN_REWARD_CONFIG_UPDATED",
            targetType: "SpinRewardConfig",
            targetId: ADMIN_SPIN_CONFIG_ID,
            metadata: {
              previous: configAuditView(previous),
              current: configAuditView(current),
            },
          },
        });
        return current;
      }, { isolationLevel: "Serializable" });
      return data(configView(updated));
    } catch (error) {
      if (isSerializationError(error)) throw new ConflictException({ code: "SPIN_CONFIG_CHANGED", message: "The spin configuration changed concurrently. Refresh and try again." });
      throw error;
    }
  }

  @Get("claims")
  async claims(@CurrentAdmin() admin: AdminClaims, @Query() query: AdminSpinClaimsQueryDto) {
    if (!canReadSpinClaims(admin.role)) {
      throw new ForbiddenException({ code: "ADMIN_ROLE_FORBIDDEN", message: "Your administrator role cannot view spin claim activity." });
    }
    const page = Math.min(1_000_000, Math.max(1, Number(query.page) || 1));
    const pageSize = Math.min(100, Math.max(1, Number(query.limit) || 20));
    const where = query.userId ? { userId: query.userId } : {};
    const skip = (page - 1) * pageSize;
    const [items, total] = await this.prisma.$transaction([
      this.prisma.spinClaim.findMany({
        where,
        orderBy: [{ claimedAt: "desc" }, { id: "desc" }],
        skip,
        take: pageSize,
        include: { user: { select: { id: true, nickname: true, isDevelopmentSeed: true } } },
      }),
      this.prisma.spinClaim.count({ where }),
    ]);
    return data({
      items: items.map((claim) => ({
        id: claim.id,
        user: claim.user,
        credits: claim.credits,
        rewardId: claim.rewardId,
        configurationVersion: claim.configurationVersion,
        source: claim.source ?? "DAILY_FREE",
        status: "COMPLETED" as const,
        claimedAt: claim.claimedAt.toISOString(),
      })),
      page,
      pageSize,
      total,
      unit: "DEMO_UCOINS",
      isSimulation: true,
      hasCashValue: false,
    });
  }
}

function configView(config: {
  id: string;
  enabled: boolean;
  cooldownHours: number;
  configVersion?: number;
  updatedAt: Date;
  rewards: Array<{ id?: string; credits: number; weightBasisPoints: number; displayName?: string; color?: string; sortOrder?: number }>;
}) {
  return {
    id: config.id,
    enabled: config.enabled,
    cooldownHours: config.cooldownHours,
    configurationVersion: config.configVersion ?? 1,
    rewards: config.rewards.map(({ id, credits, weightBasisPoints, displayName, color, sortOrder }, index) => ({
      id: id ?? `legacy-${credits}`,
      credits,
      weightBasisPoints,
      displayName: displayName ?? defaultRewardName(credits),
      color: color ?? defaultRewardColor(credits),
      sortOrder: sortOrder ?? index,
    })),
    updatedAt: config.updatedAt.toISOString(),
    unit: "DEMO_UCOINS" as const,
    isSimulation: true as const,
    hasCashValue: false as const,
  };
}

function configAuditView(config: { enabled: boolean; cooldownHours: number; configVersion?: number; rewards: Array<{ id?: string; credits: number; weightBasisPoints: number; displayName?: string; color?: string; sortOrder?: number }> }) {
  return {
    enabled: config.enabled,
    cooldownHours: config.cooldownHours,
    configurationVersion: config.configVersion ?? 1,
    rewards: config.rewards.map(({ id, credits, weightBasisPoints, displayName, color, sortOrder }, index) => ({
      id: id ?? `legacy-${credits}`,
      credits,
      weightBasisPoints,
      displayName: displayName ?? defaultRewardName(credits),
      color: color ?? defaultRewardColor(credits),
      sortOrder: sortOrder ?? index,
    })),
  };
}

function defaultRewardName(credits: number): string {
  return credits === 0 ? "Better Luck Next Time" : `${credits} UCoins`;
}

function defaultRewardColor(credits: number): string {
  switch (credits) {
    case 0: return "#8B5CF6";
    case 10: return "#1683FF";
    case 25: return "#F59E0B";
    case 50: return "#22C55E";
    default: return "#EC008C";
  }
}

function isSerializationError(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "P2034";
}
