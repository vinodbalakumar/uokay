import { BadRequestException, ConflictException, ForbiddenException, Injectable } from "@nestjs/common";
import type { PaginatedResponse, QaSpinStatus, QaSpinVideoAttempt, SpinClaimHistoryItem, SpinClaimSource, SpinRewardedAdAttempt, SpinRewardedAdStatus, SpinStatus } from "@uokay/contracts";
import { Prisma } from "@prisma/client";
import { randomInt, randomUUID } from "node:crypto";
import { configuration } from "./config.js";
import { eligibleQaDemoAccount, qaDemoEnabled } from "./qa-demo-eligibility.js";
import { PrismaService } from "./prisma.service.js";
import { recordQaAdAttempt } from "./qa-ad-analytics.js";
import { SPIN_REWARD_BUDGET_WINDOW_MS, spinBudgetDecision } from "./spin-budget.js";
import { AD_ATTEMPT_MS, AD_VIEW_LIMIT, AD_WINDOW_MS, ADMOB_TEST_UNITS, hasQaAdPlayback, sameAdUnit, type AdMobVerifiedReceipt, type RewardedAdPlatform } from "./spin-admob-ssv.js";

const SPIN_CONFIG_ID = "default";
// Approved private clip is approximately 165 seconds; this is only a QA clock sanity gate.
const QA_PRIVATE_VIDEO_MIN_ELAPSED_MS = 160_000;
const LEGACY_QA_SEGMENTS = ["A", "B", "C", "D"] as const;
type QaOperation = { id: string; detail: string };
function qaSpinUnavailable() { return new ForbiddenException({ code: "QA_SPIN_DISABLED", message: "Private test spin simulation is unavailable." }); }
const TOTAL_WEIGHT_BASIS_POINTS = 10_000;
type SpinConfig = Prisma.SpinRewardConfigGetPayload<{ include: { rewards: true } }> | null;
type Claim = { id: string; credits: number; rewardId: string | null; configurationVersion: number; claimedAt: Date; source: SpinClaimSource; replayed: boolean };

@Injectable()
export class SpinService {
  constructor(private readonly prisma: PrismaService) {}

  async status(userId: string): Promise<SpinStatus> {
    return this.prisma.$transaction(async (tx) => {
      await this.assertActiveUser(tx, userId);
      const [config, latestClaim] = await Promise.all([this.getConfig(tx), this.latestFreeClaim(tx, userId)]);
      return this.toStatus(tx, userId, config, latestClaim, null, new Date());
    });
  }

  // All QA operations are private, simulated, nonredeemable and completely
  // separate from the production spin claims and ordinary demo credit ledger.
  private async assertQaSpin(tx: Prisma.TransactionClient, userId: string) {
    if (!qaDemoEnabled("QA_SPIN_SIMULATION_ENABLED")) throw qaSpinUnavailable();
    const user = await tx.user.findUnique({ where: { id: userId }, select: { phoneE164: true, qaTestAccount: true, status: true, acceptedTermsAt: true, acceptedPrivacyAt: true } });
    if (!eligibleQaDemoAccount(user)) throw qaSpinUnavailable();
  }
  private async qaCounts(tx: Prisma.TransactionClient, userId: string) {
    // Ignore obsolete, nonredeemable test-cart grants. A pre-video historical
    // spin must not create a debt against future video earnings; consume earned
    // credits first and floor at zero across the chronological QA ledger.
    const rows = await tx.$queryRaw<Array<{ available: bigint; ads: bigint }>>(Prisma.sql`
      WITH earned AS (
        SELECT kind,delta,created_at,
          sum(delta) OVER (ORDER BY created_at, CASE WHEN kind='AD_TEST' THEN 0 ELSE 1 END,id ROWS UNBOUNDED PRECEDING) AS running
        FROM qa_spin_operations WHERE user_id=${userId}::uuid AND kind IN ('AD_TEST','SPIN_TEST')
      )
      SELECT (COALESCE(sum(delta),0)-LEAST(0,COALESCE(min(running),0)))::bigint AS available,
             count(*) FILTER (WHERE kind='AD_TEST' AND created_at>=now()-interval '24 hours') AS ads
      FROM earned`);
    return { available: Number(rows[0]?.available ?? 0), ads: Number(rows[0]?.ads ?? 0) };
  }
  private async qaView(tx: Prisma.TransactionClient, userId: string, result?: QaSpinStatus["result"]): Promise<QaSpinStatus> {
    const counts = await this.qaCounts(tx, userId);
    return { testOnly: true, availableTestSpins: counts.available, sampleViewsRemaining: Math.max(0, 10-counts.ads), ...(result ? { result } : {}) };
  }
  private async qaPrior(tx: Prisma.TransactionClient, userId: string, kind: string, key: string) {
    const rows = await tx.$queryRaw<QaOperation[]>(Prisma.sql`SELECT id, detail FROM qa_spin_operations WHERE user_id=${userId}::uuid AND kind=${kind} AND idempotency_key=${key}`);
    return rows[0] ?? null;
  }
  private async qaAppend(tx: Prisma.TransactionClient, userId: string, kind: string, key: string, detail: string, delta: number) {
    const id = randomUUID();
    await tx.$executeRaw(Prisma.sql`INSERT INTO qa_spin_operations(id,user_id,kind,idempotency_key,detail,delta) VALUES (${id}::uuid,${userId}::uuid,${kind},${key},${detail},${delta})`);
    return id;
  }
  async qaStatus(userId: string): Promise<QaSpinStatus> {
    return this.prisma.$transaction(async tx => { await this.assertQaSpin(tx,userId); return this.qaView(tx,userId); });
  }
  async completeQaAd(userId: string, attemptId: string): Promise<QaSpinStatus> {
    if (!hasQaAdPlayback()) throw qaSpinUnavailable();
    return this.prisma.$transaction(async tx => {
      await this.lockUser(tx,userId); await this.assertQaSpin(tx,userId);
      const old = await this.qaPrior(tx,userId,"AD_TEST",attemptId);
      if (old) return this.qaView(tx,userId);
      const attempt = await tx.spinAdGrant.findUnique({ where: { id: attemptId } });
      const times = await this.attemptTimes(tx,attemptId);
      if (!attempt || attempt.userId !== userId || attempt.verifiedAt || attempt.providerEventId ||
        !Object.values(ADMOB_TEST_UNITS).some(unit => unit === attempt.adUnit) || !times || times.expiresAtMs <= Date.now()) throw expiredAd();
      if ((await this.qaCounts(tx,userId)).ads >= 10) throw limitAd();
      // An SDK assertion is NOT verified provider proof. It can create only an
      // isolated test animation entitlement. Close the proof attempt so a late
      // callback cannot double-classify this particular playback.
      await this.qaAppend(tx,userId,"AD_TEST",attemptId,"SDK_COMPLETED_UNVERIFIED",1);
      await tx.spinAdGrant.update({where:{id:attemptId},data:{expiresAt:new Date()}});
      return this.qaView(tx,userId);
    },{isolationLevel:"ReadCommitted"});
  }
  async startQaVideo(userId: string, requestKey?: string): Promise<QaSpinVideoAttempt> {
    if (!qaDemoEnabled("QA_SPIN_SIMULATION_ENABLED")) throw qaSpinUnavailable();
    if (requestKey !== undefined && !/^[A-Za-z0-9._:-]{16,64}$/.test(requestKey)) throw new BadRequestException({ code: "QA_VIDEO_REQUEST_INVALID", message: "Retry the video from Watch Video." });
    return this.prisma.$transaction(async tx => {
      await this.lockUser(tx, userId);
      await this.assertQaSpin(tx, userId);
      if ((await this.qaCounts(tx, userId)).ads >= 10) throw limitAd();
      const idempotencyKey = `qa-video:${requestKey ?? randomUUID()}`;
      if (requestKey !== undefined) {
        const replay = await tx.spinAdGrant.findUnique({ where: { userId_idempotencyKey: { userId, idempotencyKey } } });
        if (replay) {
          const times = await this.attemptTimes(tx, replay.id);
          if (replay.adUnit !== null || replay.verifiedAt || replay.providerEventId || !times ||
              times.grantedAtMs > times.nowMs || times.expiresAtMs <= times.nowMs) throw expiredAd();
          return { id: replay.id, expiresAt: new Date(times.expiresAtMs).toISOString() };
        }
      }
      // Prisma Date parameters may be interpreted in the PostgreSQL session
      // timezone. Use database timestamptz expressions for the entire QA clock.
      const [attemptCount] = await tx.$queryRaw<Array<{ count: bigint }>>(Prisma.sql`
        SELECT count(*) AS count FROM spin_ad_grants
        WHERE user_id=${userId}::uuid AND idempotency_key LIKE 'qa-video:%'
          AND granted_at>=statement_timestamp()-interval '1 hour' AND granted_at<=statement_timestamp()`);
      if (Number(attemptCount?.count ?? 0) >= 30) throw new ConflictException({ code: "SPIN_AD_ATTEMPT_LIMIT", message: "Too many video attempts. Try again later." });
      // Close even legacy future-dated attempts, without crediting them.
      await tx.$executeRaw(Prisma.sql`
        UPDATE spin_ad_grants SET expires_at=statement_timestamp()
        WHERE user_id=${userId}::uuid AND idempotency_key LIKE 'qa-video:%'
          AND ad_unit IS NULL AND verified_at IS NULL AND provider_event_id IS NULL AND expires_at>statement_timestamp()`);
      const [attempt] = await tx.$queryRaw<Array<{ id: string; expires_at_ms: bigint }>>(Prisma.sql`
        INSERT INTO spin_ad_grants(id,user_id,idempotency_key,granted_at,expires_at)
        VALUES (${randomUUID()}::uuid,${userId}::uuid,${idempotencyKey},statement_timestamp(),statement_timestamp()+${AD_ATTEMPT_MS}*interval '1 millisecond')
        RETURNING id,(extract(epoch FROM expires_at)*1000)::bigint AS expires_at_ms`);
      if (!attempt) throw expiredAd();
      await recordQaAdAttempt(tx, attempt.id);
      return { id: attempt.id, expiresAt: new Date(Number(attempt.expires_at_ms)).toISOString() };
    }, { isolationLevel: "ReadCommitted" });
  }

  async completeQaVideo(userId: string, attemptId: string): Promise<QaSpinStatus> {
    if (!qaDemoEnabled("QA_SPIN_SIMULATION_ENABLED")) throw qaSpinUnavailable();
    return this.prisma.$transaction(async tx => {
      await this.lockUser(tx, userId);
      await this.assertQaSpin(tx, userId);
      const old = await this.qaPrior(tx, userId, "AD_TEST", attemptId);
      if (old) return this.qaView(tx, userId);
      const attempt = await tx.spinAdGrant.findUnique({ where: { id: attemptId } });
      const times = await this.attemptTimes(tx, attemptId);
      if (!attempt || attempt.userId !== userId || !attempt.idempotencyKey.startsWith("qa-video:") || attempt.adUnit !== null || attempt.verifiedAt || attempt.providerEventId ||
        !times || times.grantedAtMs > times.nowMs || times.expiresAtMs <= times.nowMs) throw expiredAd();
      if (times.nowMs - times.grantedAtMs < QA_PRIVATE_VIDEO_MIN_ELAPSED_MS) throw new ConflictException({ code: "QA_VIDEO_NOT_COMPLETE", message: "Watch the whole video before claiming a video spin." });
      if ((await this.qaCounts(tx, userId)).ads >= 10) throw limitAd();
      await this.qaAppend(tx, userId, "AD_TEST", attemptId, "PRIVATE_VIDEO_COMPLETED", 1);
      await tx.$executeRaw(Prisma.sql`UPDATE spin_ad_grants SET expires_at=statement_timestamp() WHERE id=${attemptId}::uuid`);
      return this.qaView(tx, userId);
    }, { isolationLevel: "ReadCommitted" });
  }

  async cancelQaVideo(userId: string, attemptId: string): Promise<void> {
    if (!qaDemoEnabled("QA_SPIN_SIMULATION_ENABLED")) throw qaSpinUnavailable();
    return this.prisma.$transaction(async tx => {
      await this.lockUser(tx, userId);
      await this.assertQaSpin(tx, userId);
      await tx.$executeRaw(Prisma.sql`
        UPDATE spin_ad_grants SET expires_at=statement_timestamp()
        WHERE id=${attemptId}::uuid AND user_id=${userId}::uuid AND idempotency_key LIKE 'qa-video:%'
          AND verified_at IS NULL AND provider_event_id IS NULL AND expires_at>statement_timestamp()`);
    });
  }

  async claimQaSpin(userId: string, key: string): Promise<QaSpinStatus> {
    return this.prisma.$transaction(async tx => {
      await this.lockUser(tx,userId); await this.assertQaSpin(tx,userId);
      const previous = await this.qaPrior(tx,userId,"SPIN_TEST",key);
      if (previous) {
        const result = readQaSpinReceipt(previous);
        if (!result) throw qaSpinUnavailable();
        return this.qaView(tx,userId,result);
      }
      if ((await this.qaCounts(tx,userId)).available<1) throw new ConflictException({code:"QA_TEST_SPIN_EMPTY",message:"No video spins available."});
      // Select from the same server-configured weighted prize pool as regular
      // spins, but keep this private playback assertion nonredeemable.
      await tx.$queryRaw(Prisma.sql`SELECT "id" FROM "spin_reward_configs" WHERE "id" = ${SPIN_CONFIG_ID} FOR SHARE`);
      const config = await this.getConfig(tx);
      if (!isUsableConfig(config)) throw new ConflictException({ code: "SPIN_UNAVAILABLE", message: "Spin rewards are not currently available." });
      const reward = chooseReward(config.rewards);
      const detail = `R1:${reward.id}:${reward.credits}:${config.configVersion}`;
      const id=await this.qaAppend(tx,userId,"SPIN_TEST",key,detail,-1);
      return this.qaView(tx,userId,{id,rewardId:reward.id,credits:reward.credits,configurationVersion:config.configVersion,awardIssued:false});
    },{isolationLevel:"ReadCommitted"});
  }

  async startRewardedAd(userId: string, platform: RewardedAdPlatform, idempotencyKey: string): Promise<SpinRewardedAdAttempt> {
    if (!hasQaAdPlayback()) throw unavailableAd();
    const adUnit = ADMOB_TEST_UNITS[platform];
    if (!adUnit) throw unavailableAd();
    return this.prisma.$transaction(async (tx) => {
      await this.lockUser(tx, userId);
      await this.assertActiveUser(tx, userId);
      if (!await this.isQaAdAccount(tx, userId)) throw unavailableAd();
      const config = await this.getConfig(tx);
      if (!config || !isUsableConfig(config)) throw unavailableAd();
      const now = new Date();
      const replay = await tx.spinAdGrant.findUnique({ where: { userId_idempotencyKey: { userId, idempotencyKey } } });
      if (replay) {
        // Never replay a verified/expired attempt or switch its declared platform.
        const times = await this.attemptTimes(tx, replay.id);
        if (replay.verifiedAt || replay.adUnit !== adUnit || !times || times.expiresAtMs <= now.getTime()) throw expiredAd();
        return { id: replay.id, customData: replay.id, adUnit, expiresAt: new Date(times.expiresAtMs).toISOString() };
      }
      const attempts = await tx.spinAdGrant.count({ where: { userId, adUnit: { not: null }, grantedAt: { gte: new Date(now.getTime() - 60 * 60 * 1000) } } });
      if (attempts >= 30) throw new ConflictException({ code: "SPIN_AD_ATTEMPT_LIMIT", message: "Too many ad attempts. Try again later." });
      const progress = await this.adStatus(tx, userId, now);
      if (progress.viewsRemaining <= 0) throw limitAd();
      const pending = await tx.spinAdGrant.findFirst({ where: { userId, verifiedAt: null, expiresAt: { gt: now }, adUnit: { not: null } }, select: { id: true } });
      if (pending) throw new ConflictException({ code: "SPIN_AD_PENDING", message: "An ad is still being verified. Please try again when its verification window closes." });
      const expiresAt = new Date(now.getTime() + AD_ATTEMPT_MS);
      const attempt = await tx.spinAdGrant.create({ data: { userId, idempotencyKey, adUnit, grantedAt: now, expiresAt } });
      return { id: attempt.id, customData: attempt.id, adUnit, expiresAt: expiresAt.toISOString() };
    });
  }

  async cancelRewardedAd(userId: string, attemptId: string): Promise<void> {
    return this.prisma.$transaction(async (tx) => {
      await this.lockUser(tx, userId);
      await this.assertActiveUser(tx, userId);
      await tx.spinAdGrant.updateMany({
        where: { id: attemptId, userId, verifiedAt: null, providerEventId: null, expiresAt: { gt: new Date() } },
        data: { expiresAt: new Date() },
      });
    });
  }

  // Only called after Google ECDSA signature verification. No client-side
  // completion, timestamp, reward count, or account ID can create a credit.
  async acceptVerifiedAd(receipt: AdMobVerifiedReceipt): Promise<void> {
    if (!hasQaAdPlayback()) throw unavailableAd();
    await this.prisma.$transaction(async (tx) => {
      const initial = await tx.spinAdGrant.findUnique({ where: { id: receipt.attemptId }, select: { id: true, userId: true } });
      if (!initial) throw expiredAd();
      await this.lockUser(tx, initial.userId);
      await this.assertActiveUser(tx, initial.userId);
      if (!await this.isQaAdAccount(tx, initial.userId)) throw unavailableAd();
      const attempt = await tx.spinAdGrant.findUnique({ where: { id: initial.id } });
      if (!attempt?.adUnit || !sameAdUnit(attempt.adUnit, receipt.adUnit)) throw expiredAd();
      // Re-delivery is an idempotent 200. Different events cannot verify the same attempt.
      if (attempt.providerEventId === receipt.eventId && attempt.verifiedAt) return;
      if (attempt.providerEventId || attempt.verifiedAt) throw expiredAd();
      const duplicate = await tx.spinAdGrant.findUnique({ where: { providerEventId: receipt.eventId }, select: { id: true } });
      if (duplicate) throw expiredAd();
      const now = new Date();
      const times = await this.attemptTimes(tx, attempt.id);
      const rewardedAtMs = receipt.rewardedAt.getTime();
      // Exact UTC epoch from Postgres prevents a local timezone conversion from
      // extending the grant lifetime. Allow modest clock skew only.
      if (!times || !Number.isFinite(rewardedAtMs) || times.expiresAtMs < now.getTime()
        || rewardedAtMs < times.grantedAtMs - 5000
        || rewardedAtMs > times.expiresAtMs
        || rewardedAtMs > now.getTime() + 60_000) throw expiredAd();
      const config = await this.getConfig(tx);
      if (!config || !isUsableConfig(config)) throw unavailableAd();
      if ((await this.adStatus(tx, attempt.userId, now)).viewsRemaining <= 0) throw limitAd();
      // The unique event index and the locked user row make duplicate callback
      // delivery and concurrent daily-limit checks atomic across API workers.
      await tx.spinAdGrant.update({
        where: { id: attempt.id },
        data: { providerEventId: receipt.eventId, verifiedAt: now },
      });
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
        id: claim.id, credits: claim.credits, rewardId: claim.rewardId,
        configurationVersion: claim.configurationVersion, source: claim.source ?? "DAILY_FREE",
        status: "COMPLETED" as const, claimedAt: claim.claimedAt.toISOString(),
      })),
      page, pageSize: limit, total,
    };
  }

  async claim(userId: string, idempotencyKey: string, source: SpinClaimSource = "DAILY_FREE"): Promise<SpinStatus> {
    if (configuration.nodeEnv === "production") {
      throw new ForbiddenException({ code: "SPIN_UNAVAILABLE", message: "Spin rewards are available only in the local demo environment." });
    }
    return this.prisma.$transaction(async (tx) => {
      await this.lockUser(tx, userId);
      await this.assertActiveUser(tx, userId);
      await tx.$queryRaw<Array<{ id: string }>>(Prisma.sql`
        -- Exclusive row lock serializes budget checks across every API worker.
        SELECT "id" FROM "spin_reward_configs" WHERE "id" = ${SPIN_CONFIG_ID} FOR UPDATE
      `);
      const replay = await tx.spinClaim.findUnique({ where: { userId_idempotencyKey: { userId, idempotencyKey } } });
      const [config, latestFree] = await Promise.all([this.getConfig(tx), this.latestFreeClaim(tx, userId)]);
      if (replay) return this.toStatus(tx, userId, config, latestFree, { ...replay, source: replay.source ?? "DAILY_FREE", replayed: true }, new Date());
      if (!config || !isUsableConfig(config)) throw new ConflictException({ code: "SPIN_UNAVAILABLE", message: "Spin rewards are not currently available." });
      const now = new Date();
      let grantId: string | undefined;
      if (source === "DAILY_FREE") {
        const nextSpinAt = latestFree ? new Date(latestFree.claimedAt.getTime() + config.cooldownHours * 60 * 60 * 1000) : null;
        if (nextSpinAt && now < nextSpinAt) throw new ConflictException({ code: "SPIN_COOLDOWN", message: "The next spin is not available yet." });
      } else if (source === "REWARDED_AD") {
        // A valid, verified, unconsumed ad grant is required. All historical
        // demo grants have verifiedAt=null and can never be spent.
        const grant = await tx.spinAdGrant.findFirst({
          where: { userId, consumedAt: null, verifiedAt: { gte: new Date(now.getTime() - AD_WINDOW_MS) }, providerEventId: { not: null } },
          orderBy: [{ verifiedAt: "asc" }, { id: "asc" }],
          select: { id: true },
        });
        if (!grant) throw new ConflictException({ code: "SPIN_AD_GRANT_UNAVAILABLE", message: "No verified ad spin is available yet." });
        grantId = grant.id;
      } else throw unavailableAd();

      // Budget accounting and award creation share this transaction and the
      // exclusive singleton config lock above. A verified ad entitlement is
      // consumed only after the claim is admitted and written.
      const budgetDecision = spinBudgetDecision(
        await this.dailyRewardCreditsUsed(tx, now),
        Math.max(...config.rewards.map((reward) => reward.credits)),
        configuration.spinDailyRewardBudgetCredits,
      );
      if (budgetDecision === "disabled") {
        throw new ConflictException({ code: "SPIN_BUDGET_NOT_CONFIGURED", message: "Spin rewards are temporarily unavailable." });
      }
      if (budgetDecision === "reached") {
        throw new ConflictException({ code: "SPIN_DAILY_BUDGET_REACHED", message: "Spin rewards are temporarily unavailable. Please try again later." });
      }
      const reward = chooseReward(config.rewards);
      const claim = await tx.spinClaim.create({ data: {
        userId, idempotencyKey, credits: reward.credits, rewardId: reward.id,
        configurationVersion: config.configVersion, source,
      } });
      if (grantId) await tx.spinAdGrant.update({ where: { id: grantId }, data: { consumedAt: now } });
      if (reward.credits > 0) await tx.ledgerEntry.create({ data: { userId, direction: "CREDIT", credits: reward.credits, reason: "SPIN_REWARD", referenceId: claim.id } });
      return this.toStatus(tx, userId, config, source === "DAILY_FREE" ? claim : latestFree,
        { ...claim, source, replayed: false }, now);
    }, { isolationLevel: "ReadCommitted" });
  }

  private async getConfig(tx: Prisma.TransactionClient) {
    return tx.spinRewardConfig.findUnique({ where: { id: SPIN_CONFIG_ID }, include: { rewards: { orderBy: [{ sortOrder: "asc" }, { id: "asc" }] } } });
  }
  private async latestFreeClaim(tx: Prisma.TransactionClient, userId: string) {
    return tx.spinClaim.findFirst({ where: { userId, source: "DAILY_FREE" }, orderBy: [{ claimedAt: "desc" }, { id: "desc" }] });
  }
  private async dailyRewardCreditsUsed(tx: Prisma.TransactionClient, now: Date): Promise<number> {
    const aggregate = await tx.spinClaim.aggregate({
      where: { claimedAt: { gte: new Date(now.getTime() - SPIN_REWARD_BUDGET_WINDOW_MS) } },
      _sum: { credits: true },
    });
    return aggregate._sum.credits ?? 0;
  }
  private async lockUser(tx: Prisma.TransactionClient, userId: string) {
    await tx.$queryRaw<Array<{ id: string }>>(Prisma.sql`SELECT "id" FROM "users" WHERE "id" = ${userId}::uuid FOR UPDATE`);
  }
  private async assertActiveUser(tx: Prisma.TransactionClient, userId: string): Promise<void> {
    const user = await tx.user.findFirst({ where: { id: userId, status: "ACTIVE" }, select: { id: true } });
    if (!user) throw new ForbiddenException({ code: "ACCOUNT_UNAVAILABLE", message: "An active account is required for spin rewards." });
  }

  private async attemptTimes(tx: Prisma.TransactionClient, id: string) {
    const rows = await tx.$queryRaw<Array<{ granted_at_ms: bigint; expires_at_ms: bigint | null; now_ms: bigint }>>(Prisma.sql`
      SELECT (extract(epoch FROM granted_at)*1000)::bigint AS granted_at_ms,
             (extract(epoch FROM expires_at)*1000)::bigint AS expires_at_ms,
             (extract(epoch FROM clock_timestamp())*1000)::bigint AS now_ms
      FROM spin_ad_grants WHERE id = ${id}::uuid
    `);
    const row = rows[0];
    return row?.expires_at_ms == null ? null : { grantedAtMs: Number(row.granted_at_ms), expiresAtMs: Number(row.expires_at_ms), nowMs: Number(row.now_ms) };
  }

  private async isQaAdAccount(tx: Prisma.TransactionClient, userId: string): Promise<boolean> {
    if (!hasQaAdPlayback()) return false;
    return eligibleQaDemoAccount(await tx.user.findUnique({ where: { id: userId }, select: { phoneE164: true, qaTestAccount: true, status: true, acceptedTermsAt: true, acceptedPrivacyAt: true } }));
  }

  private async adStatus(tx: Prisma.TransactionClient, userId: string, now: Date): Promise<SpinRewardedAdStatus> {
    const windowStart = new Date(now.getTime() - AD_WINDOW_MS);
    const rows = await tx.$queryRaw<Array<{ completed: bigint; spins: bigint; oldest_ms: bigint | null }>>(Prisma.sql`
      SELECT count(*) AS completed,
             count(*) FILTER (WHERE consumed_at IS NULL) AS spins,
             (extract(epoch FROM min(verified_at))*1000)::bigint AS oldest_ms
      FROM spin_ad_grants
      WHERE user_id = ${userId}::uuid AND verified_at >= ${windowStart} AND provider_event_id IS NOT NULL
    `);
    const completed = Number(rows[0]?.completed ?? 0);
    return {
      available: await this.isQaAdAccount(tx, userId),
      dailyLimit: AD_VIEW_LIMIT,
      viewsRemaining: Math.max(0, AD_VIEW_LIMIT - completed),
      spinsAvailable: Number(rows[0]?.spins ?? 0),
      nextViewAt: completed >= AD_VIEW_LIMIT && rows[0]?.oldest_ms != null
        ? new Date(Number(rows[0].oldest_ms) + AD_WINDOW_MS).toISOString() : null,
    };
  }

  private async toStatus(
    tx: Prisma.TransactionClient, userId: string, config: SpinConfig,
    latestClaim: { claimedAt: Date } | null, claim: Claim | null, now: Date,
  ): Promise<SpinStatus> {
    const [credits, debits, rewardedAd, usedRewardCredits] = await Promise.all([
      tx.ledgerEntry.aggregate({ where: { userId, direction: "CREDIT" }, _sum: { credits: true } }),
      tx.ledgerEntry.aggregate({ where: { userId, direction: "DEBIT" }, _sum: { credits: true } }),
      this.adStatus(tx, userId, now),
      this.dailyRewardCreditsUsed(tx, now),
    ]);
    const usableConfig = config && isUsableConfig(config) ? config : null;
    const cooldownEndsAt = usableConfig && latestClaim ? new Date(latestClaim.claimedAt.getTime() + usableConfig.cooldownHours * 60 * 60 * 1000) : null;
    const budgetDecision = usableConfig ? spinBudgetDecision(usedRewardCredits, Math.max(...usableConfig.rewards.map((reward) => reward.credits)), configuration.spinDailyRewardBudgetCredits) : "reached";
    const cooldownReady = !cooldownEndsAt || now >= cooldownEndsAt;
    const eligible = Boolean(usableConfig) && budgetDecision === "available" && cooldownReady;
    const unavailableReason = !usableConfig ? "CONFIGURATION_UNAVAILABLE"
      : budgetDecision === "disabled" ? "BUDGET_NOT_CONFIGURED"
        : budgetDecision === "reached" ? "DAILY_BUDGET_REACHED"
          : !cooldownReady ? "COOLDOWN" : null;
    return {
      eligible, rewardedAd: {
        ...rewardedAd,
        available: rewardedAd.available && Boolean(usableConfig) && budgetDecision === "available",
        spinsAvailable: budgetDecision === "available" ? rewardedAd.spinsAvailable : 0,
      },
      unavailableReason,
      nextSpinAt: usableConfig && !cooldownReady ? cooldownEndsAt?.toISOString() ?? null : null,
      cooldownHours: usableConfig?.cooldownHours ?? null, configurationVersion: config?.configVersion ?? 0,
      rewards: usableConfig ? usableConfig.rewards.map(({ id, credits: rewardCredits, weightBasisPoints, displayName, color, sortOrder }) => ({ id, credits: rewardCredits, weightBasisPoints, displayName, color, sortOrder })) : [],
      claim: claim ? { id: claim.id, credits: claim.credits, rewardId: claim.rewardId, configurationVersion: claim.configurationVersion,
        source: claim.source, status: "COMPLETED", claimedAt: claim.claimedAt.toISOString(), replayed: claim.replayed } : null,
      balance: (credits._sum.credits ?? 0) - (debits._sum.credits ?? 0), unit: "DEMO_UCOINS", isSimulation: true,
    };
  }
}

function unavailableAd() { return new ForbiddenException({ code: "SPIN_AD_UNAVAILABLE", message: "Test rewarded ads are unavailable." }); }
function limitAd() { return new ConflictException({ code: "SPIN_AD_LIMIT_REACHED", message: "You have reached the 10 verified ad views in 24 hours limit." }); }
function expiredAd() { return new ConflictException({ code: "SPIN_AD_INVALID_ATTEMPT", message: "The ad verification attempt is invalid or expired." }); }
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

function readQaSpinReceipt(operation: QaOperation): QaSpinStatus["result"] {
  const legacy = LEGACY_QA_SEGMENTS.find(item => item === operation.detail);
  if (legacy) return { id: operation.id, segment: legacy };
  const matched = /^R1:([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}):(0|[1-9][0-9]{0,9}):([1-9][0-9]{0,9})$/i.exec(operation.detail);
  if (!matched) return undefined;
  const credits=Number(matched[2]), configurationVersion=Number(matched[3]);
  if (credits>2_000_000_000 || configurationVersion>2_147_483_647) return undefined;
  return {id:operation.id,rewardId:matched[1]!,credits,configurationVersion,awardIssued:false};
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
