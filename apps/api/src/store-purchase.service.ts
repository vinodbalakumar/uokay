import { BadRequestException, ConflictException, ForbiddenException, Inject, Injectable } from "@nestjs/common";
import type { PurchasedCreditLot, StorePurchaseProvider } from "@prisma/client";
import { PrismaService } from "./prisma.service.js";
import { STORE_PURCHASE_VERIFIER, type StorePurchaseVerifier, type VerifiedStoreRefund, type VerifiedStorePurchase } from "./store-purchase-verifier.js";

export type PurchasedCreditResult = {
  lotId: string;
  creditsGranted: number;
  creditsRemaining: number;
  replayed: boolean;
};

export type RefundResult = {
  lotId: string;
  creditsReversed: number;
  creditsShortfall: number;
  manualReviewRequired: boolean;
  replayed: boolean;
};

@Injectable()
export class StorePurchaseService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(STORE_PURCHASE_VERIFIER) private readonly verifier: StorePurchaseVerifier,
  ) {}

  /**
   * Claims a store transaction only after an approved verifier returns
   * normalized server-verified evidence. The verifier shipped here is
   * deliberately unavailable, so the endpoint cannot credit a user today.
   */
  async claim(userId: string, provider: StorePurchaseProvider, signedEvidence: string): Promise<PurchasedCreditResult> {
    const evidence = await this.verifier.verifyPurchase(provider, signedEvidence);
    assertPurchaseEvidence(provider, evidence);

    try {
      return await this.prisma.$transaction(async tx => {
        await tx.$queryRaw`SELECT id FROM users WHERE id=${userId}::uuid FOR UPDATE`;
        const owner = await tx.user.findFirst({ where: { id: userId, status: "ACTIVE" }, select: { id: true } });
        if (!owner) throw new ForbiddenException({ code: "ACCOUNT_UNAVAILABLE", message: "An active account is required." });

        const existing = await tx.purchasedCreditLot.findUnique({
          where: { provider_transactionId: { provider, transactionId: evidence.transactionId } },
        });
        if (existing) return replayPurchase(existing, userId, evidence);

        const sku = await tx.storeSku.findUnique({
          where: { provider_productId_marketCode_currency: {
            provider,
            productId: evidence.productId,
            marketCode: evidence.marketCode,
            currency: evidence.currency,
          } },
        });
        if (!sku || !sku.enabled) throw new ConflictException({ code: "STORE_PRODUCT_UNAVAILABLE", message: "This store product is not configured." });
        if (sku.priceMinor !== evidence.priceMinor) throw new ConflictException({ code: "STORE_PRICE_MISMATCH", message: "Verified store price does not match the server catalog." });

        const lot = await tx.purchasedCreditLot.create({ data: {
          userId,
          provider,
          transactionId: evidence.transactionId,
          originalTransactionId: evidence.originalTransactionId,
          productId: sku.productId,
          marketCode: sku.marketCode,
          currency: sku.currency,
          priceMinor: sku.priceMinor,
          creditsGranted: sku.credits,
          creditsRemaining: sku.credits,
          purchasedAt: evidence.purchasedAt,
        } });
        await tx.purchasedCreditMovement.create({ data: {
          userId,
          lotId: lot.id,
          kind: "GRANT",
          credits: sku.credits,
          referenceId: evidence.transactionId,
        } });
        return toPurchaseResult(lot, false);
      }, { isolationLevel: "Serializable" });
    } catch (error) {
      if (!isUniqueConstraintError(error) && !isSerializationError(error)) throw error;
      const existing = await this.prisma.purchasedCreditLot.findUnique({
        where: { provider_transactionId: { provider, transactionId: evidence.transactionId } },
      });
      if (existing) return replayPurchase(existing, userId, evidence);
      throw new ConflictException({ code: "STORE_PURCHASE_REPLAY_CONFLICT", message: "This store transaction was already processed." });
    }
  }

  /**
   * Provider adapters may call this only after verifying a signed full-refund
   * or revocation event. No controller exposes this method.
   */
  async processRefund(signedEvidence: string): Promise<RefundResult> {
    const evidence = await this.verifier.verifyRefund(signedEvidence);
    return this.applyVerifiedRefund(evidence);
  }

  private async applyVerifiedRefund(evidence: VerifiedStoreRefund): Promise<RefundResult> {
    assertRefundEvidence(evidence);
    try {
      return await this.prisma.$transaction(async tx => {
        await tx.$queryRaw`SELECT id FROM purchased_credit_lots WHERE provider=${evidence.provider}::"StorePurchaseProvider" AND transaction_id=${evidence.transactionId} FOR UPDATE`;
        const lot = await tx.purchasedCreditLot.findUnique({
          where: { provider_transactionId: { provider: evidence.provider, transactionId: evidence.transactionId } },
        });
        if (!lot) throw new ConflictException({ code: "STORE_PURCHASE_UNKNOWN", message: "The verified refund refers to an unknown purchase." });
        if (evidence.refundedAt.getTime() < lot.purchasedAt.getTime()) throw new BadRequestException({ code: "STORE_REFUND_TIME_INVALID", message: "The verified refund predates its purchase." });

        const prior = await tx.purchasedCreditRefund.findUnique({
          where: { provider_providerEventId: { provider: evidence.provider, providerEventId: evidence.providerEventId } },
        });
        if (prior) {
          if (prior.lotId !== lot.id) throw refundConflict();
          return toRefundResult(prior, true);
        }
        if (lot.status !== "ACTIVE") throw refundConflict();

        const creditsReversed = lot.creditsRemaining;
        const creditsShortfall = lot.creditsGranted - lot.creditsRemaining;
        const refund = await tx.purchasedCreditRefund.create({ data: {
          lotId: lot.id,
          provider: evidence.provider,
          providerEventId: evidence.providerEventId,
          creditsReversed,
          creditsShortfall,
          refundedAt: evidence.refundedAt,
        } });
        if (creditsReversed > 0) {
          await tx.purchasedCreditMovement.create({ data: {
            userId: lot.userId,
            lotId: lot.id,
            kind: "REFUND_REVERSAL",
            credits: creditsReversed,
            referenceId: evidence.providerEventId,
          } });
        }
        await tx.purchasedCreditLot.update({ where: { id: lot.id }, data: {
          creditsRemaining: 0,
          refundShortfallCredits: creditsShortfall,
          status: creditsShortfall > 0 ? "MANUAL_REVIEW" : "REFUNDED",
          refundedAt: evidence.refundedAt,
        } });
        return toRefundResult(refund, false);
      }, { isolationLevel: "Serializable" });
    } catch (error) {
      if (!isUniqueConstraintError(error) && !isSerializationError(error)) throw error;
      const prior = await this.prisma.purchasedCreditRefund.findUnique({
        where: { provider_providerEventId: { provider: evidence.provider, providerEventId: evidence.providerEventId } },
      });
      if (prior && prior.lotId === await this.findLotId(evidence.provider, evidence.transactionId)) return toRefundResult(prior, true);
      throw refundConflict();
    }
  }

  /**
   * Internal allocation primitive for future approved spending flows. It is
   * not called by current room/gift APIs and is not exposed over HTTP.
   */
  async consume(userId: string, idempotencyKey: string, credits: number): Promise<{ creditsSpent: number; replayed: boolean }> {
    if (!validReference(idempotencyKey) || !Number.isSafeInteger(credits) || credits < 1) {
      throw new BadRequestException({ code: "PURCHASED_CREDIT_SPEND_INVALID", message: "A valid spend reference and positive credit amount are required." });
    }
    return this.prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM users WHERE id=${userId}::uuid FOR UPDATE`;
      const owner = await tx.user.findFirst({ where: { id: userId, status: "ACTIVE" }, select: { id: true } });
      if (!owner) throw new ForbiddenException({ code: "ACCOUNT_UNAVAILABLE", message: "An active account is required." });

      const prior = await tx.purchasedCreditMovement.findMany({ where: { userId, kind: "SPEND", referenceId: idempotencyKey }, select: { credits: true } });
      if (prior.length > 0) {
        const spent = prior.reduce((sum, movement) => sum + movement.credits, 0);
        if (spent !== credits) throw new ConflictException({ code: "PURCHASED_CREDIT_SPEND_CONFLICT", message: "This spend reference was already used for a different amount." });
        return { creditsSpent: spent, replayed: true };
      }

      const lots = await tx.purchasedCreditLot.findMany({
        where: { userId, status: "ACTIVE", creditsRemaining: { gt: 0 } },
        orderBy: [{ purchasedAt: "asc" }, { id: "asc" }],
      });
      const available = lots.reduce((sum, lot) => sum + lot.creditsRemaining, 0);
      if (available < credits) throw new ConflictException({ code: "PURCHASED_CREDIT_INSUFFICIENT", message: "There are not enough purchased credits for this operation." });

      let remaining = credits;
      for (const lot of lots) {
        if (remaining === 0) break;
        const take = Math.min(remaining, lot.creditsRemaining);
        const update = await tx.purchasedCreditLot.updateMany({ where: { id: lot.id, userId, status: "ACTIVE", creditsRemaining: { gte: take } }, data: { creditsRemaining: { decrement: take } } });
        if (update.count !== 1) throw new ConflictException({ code: "PURCHASED_CREDIT_CHANGED", message: "Purchased credits changed while this operation was being processed." });
        await tx.purchasedCreditMovement.create({ data: { userId, lotId: lot.id, kind: "SPEND", credits: take, referenceId: idempotencyKey } });
        remaining -= take;
      }
      if (remaining !== 0) throw new ConflictException({ code: "PURCHASED_CREDIT_CHANGED", message: "Purchased credits changed while this operation was being processed." });
      return { creditsSpent: credits, replayed: false };
    }, { isolationLevel: "Serializable" });
  }

  private async findLotId(provider: StorePurchaseProvider, transactionId: string): Promise<string | null> {
    const lot = await this.prisma.purchasedCreditLot.findUnique({ where: { provider_transactionId: { provider, transactionId } }, select: { id: true } });
    return lot?.id ?? null;
  }
}

function assertPurchaseEvidence(provider: StorePurchaseProvider, evidence: VerifiedStorePurchase): void {
  if ((provider !== "APPLE" && provider !== "GOOGLE") || evidence.provider !== provider || evidence.state !== "PURCHASED" || !validReference(evidence.transactionId) || !validReference(evidence.productId)
    || !/^[A-Z]{2}$/.test(evidence.marketCode) || !/^[A-Z]{3}$/.test(evidence.currency) || !Number.isSafeInteger(evidence.priceMinor) || evidence.priceMinor < 1
    || (evidence.originalTransactionId !== null && !validReference(evidence.originalTransactionId)) || !(evidence.purchasedAt instanceof Date) || !Number.isFinite(evidence.purchasedAt.getTime())) {
    throw new BadRequestException({ code: "STORE_PURCHASE_EVIDENCE_INVALID", message: "Verified store purchase evidence is incomplete or invalid." });
  }
}

function assertRefundEvidence(evidence: VerifiedStoreRefund): void {
  if ((evidence.provider !== "APPLE" && evidence.provider !== "GOOGLE") || (evidence.state !== "REFUNDED" && evidence.state !== "REVOKED") || !validReference(evidence.transactionId) || !validReference(evidence.providerEventId)
    || !(evidence.refundedAt instanceof Date) || !Number.isFinite(evidence.refundedAt.getTime())) {
    throw new BadRequestException({ code: "STORE_REFUND_EVIDENCE_INVALID", message: "Verified store refund evidence is incomplete or invalid." });
  }
}

function replayPurchase(lot: PurchasedCreditLot, userId: string, evidence: VerifiedStorePurchase): PurchasedCreditResult {
  if (lot.userId !== userId || lot.provider !== evidence.provider || lot.transactionId !== evidence.transactionId || lot.productId !== evidence.productId
    || lot.originalTransactionId !== evidence.originalTransactionId || lot.marketCode !== evidence.marketCode || lot.currency !== evidence.currency || lot.priceMinor !== evidence.priceMinor) {
    throw new ConflictException({ code: "STORE_PURCHASE_REPLAY_CONFLICT", message: "This store transaction was already processed for a different account or product." });
  }
  return toPurchaseResult(lot, true);
}

function toPurchaseResult(lot: PurchasedCreditLot, replayed: boolean): PurchasedCreditResult {
  return { lotId: lot.id, creditsGranted: lot.creditsGranted, creditsRemaining: lot.creditsRemaining, replayed };
}

function toRefundResult(refund: { lotId: string; creditsReversed: number; creditsShortfall: number }, replayed: boolean): RefundResult {
  return { lotId: refund.lotId, creditsReversed: refund.creditsReversed, creditsShortfall: refund.creditsShortfall, manualReviewRequired: refund.creditsShortfall > 0, replayed };
}

function refundConflict(): ConflictException {
  return new ConflictException({ code: "STORE_REFUND_REPLAY_CONFLICT", message: "This purchase already has a different refund or revocation recorded." });
}

function validReference(value: string): boolean {
  return typeof value === "string" && value.length >= 8 && value.length <= 200 && /^[a-zA-Z0-9._:-]+$/.test(value);
}

function isUniqueConstraintError(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "P2002";
}

function isSerializationError(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "P2034";
}
