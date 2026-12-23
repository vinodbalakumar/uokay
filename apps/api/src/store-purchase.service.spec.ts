import { afterEach, beforeEach, describe, expect, it } from "@jest/globals";
import type { PurchasedCreditLot, StorePurchaseProvider } from "@prisma/client";
import { StorePurchaseService } from "./store-purchase.service.js";
import type { PrismaService } from "./prisma.service.js";
import { UnavailableStorePurchaseVerifier, type StorePurchaseVerifier, type VerifiedStoreRefund, type VerifiedStorePurchase } from "./store-purchase-verifier.js";

const ownerId = "11111111-1111-4111-8111-111111111111";
const otherId = "22222222-2222-4222-8222-222222222222";
const provider: StorePurchaseProvider = "APPLE";
const purchaseProof = "synthetic-signed-purchase-proof-001";
const refundProof = "synthetic-signed-refund-proof-001";
const purchase: VerifiedStorePurchase = {
  provider,
  transactionId: "tx-synthetic-00000001",
  originalTransactionId: "orig-synthetic-00000001",
  productId: "com.uokay.coins.test100",
  marketCode: "US",
  currency: "USD",
  priceMinor: 499,
  purchasedAt: new Date("2026-12-20T12:00:00.000Z"),
  state: "PURCHASED",
};
const refund: VerifiedStoreRefund = {
  provider,
  transactionId: purchase.transactionId,
  providerEventId: "refund-event-synthetic-0001",
  refundedAt: new Date("2026-12-21T12:00:00.000Z"),
  state: "REFUNDED",
};

type Lot = PurchasedCreditLot;
type Movement = { userId: string; lotId: string; kind: "GRANT" | "SPEND" | "REFUND_REVERSAL"; credits: number; referenceId: string };
type RefundRow = { id: string; lotId: string; provider: StorePurchaseProvider; providerEventId: string; creditsReversed: number; creditsShortfall: number; refundedAt: Date };

function fakeVerifier(overrides: Partial<StorePurchaseVerifier> = {}): StorePurchaseVerifier {
  return {
    verifyPurchase: async (_source, evidence) => {
      if (evidence !== purchaseProof) throw new Error("unrecognized synthetic proof");
      return purchase;
    },
    verifyRefund: async evidence => {
      if (evidence !== refundProof) throw new Error("unrecognized synthetic refund proof");
      return refund;
    },
    ...overrides,
  };
}

function fixture(enabled = true, priceMinor = 499) {
  const lots: Lot[] = [];
  const movements: Movement[] = [];
  const refunds: RefundRow[] = [];
  const sku = { provider, productId: purchase.productId, marketCode: purchase.marketCode, currency: purchase.currency, priceMinor, credits: 100, enabled };
  let sequence = 0;
  const now = new Date("2026-12-22T00:00:00.000Z");
  const tx = {
    $queryRaw: async () => [],
    user: { findFirst: async ({ where }: { where: { id: string; status: string } }) => where.status === "ACTIVE" ? { id: where.id } : null },
    storeSku: { findUnique: async () => sku },
    purchasedCreditLot: {
      findUnique: async ({ where }: { where: Record<string, unknown> }) => {
        if ("provider_transactionId" in where) {
          const key = where.provider_transactionId as { provider: string; transactionId: string };
          return lots.find(lot => lot.provider === key.provider && lot.transactionId === key.transactionId) ?? null;
        }
        return lots.find(lot => lot.id === where.id) ?? null;
      },
      findMany: async ({ where, orderBy }: { where: { userId: string; status: string; creditsRemaining: { gt: number } }; orderBy: unknown }) => lots.filter(lot => lot.userId === where.userId && lot.status === where.status && lot.creditsRemaining > where.creditsRemaining.gt).sort((a, b) => a.purchasedAt.getTime() - b.purchasedAt.getTime()),
      create: async ({ data }: { data: Omit<Lot, "id" | "createdAt" | "refundedAt" | "refundShortfallCredits" | "status"> }) => {
        const lot = { ...data, id: `lot-${++sequence}`, createdAt: now, refundedAt: null, refundShortfallCredits: 0, status: "ACTIVE" as const } as Lot;
        lots.push(lot);
        return lot;
      },
      update: async ({ where, data }: { where: { id: string }; data: Partial<Lot> }) => {
        const lot = lots.find(item => item.id === where.id)!;
        Object.assign(lot, data);
        return lot;
      },
      updateMany: async ({ where, data }: { where: { id: string; userId: string; status: string; creditsRemaining: { gte: number } }; data: { creditsRemaining: { decrement: number } } }) => {
        const lot = lots.find(item => item.id === where.id && item.userId === where.userId && item.status === where.status && item.creditsRemaining >= where.creditsRemaining.gte);
        if (!lot) return { count: 0 };
        lot.creditsRemaining -= data.creditsRemaining.decrement;
        return { count: 1 };
      },
    },
    purchasedCreditMovement: {
      findMany: async ({ where }: { where: { userId: string; kind: string; referenceId: string } }) => movements.filter(item => item.userId === where.userId && item.kind === where.kind && item.referenceId === where.referenceId),
      create: async ({ data }: { data: Movement }) => { movements.push(data); return data; },
    },
    purchasedCreditRefund: {
      findUnique: async ({ where }: { where: Record<string, unknown> }) => {
        if ("provider_providerEventId" in where) {
          const key = where.provider_providerEventId as { provider: string; providerEventId: string };
          return refunds.find(item => item.provider === key.provider && item.providerEventId === key.providerEventId) ?? null;
        }
        return refunds.find(item => item.lotId === where.lotId) ?? null;
      },
      create: async ({ data }: { data: Omit<RefundRow, "id"> }) => { const row = { ...data, id: `refund-${++sequence}` }; refunds.push(row); return row; },
    },
  };
  let pending: Promise<unknown> = Promise.resolve();
  const prisma = {
    ...tx,
    $transaction: <T>(callback: (transaction: typeof tx) => Promise<T>) => {
      const current = pending.then(() => callback(tx));
      pending = current.catch(() => undefined);
      return current;
    },
  };
  return { service: new StorePurchaseService(prisma as unknown as PrismaService, fakeVerifier()), prisma, lots, movements, refunds };
}

const oldNodeEnv = process.env.NODE_ENV;
beforeEach(() => { process.env.NODE_ENV = "test"; });
afterEach(() => { if (oldNodeEnv === undefined) delete process.env.NODE_ENV; else process.env.NODE_ENV = oldNodeEnv; });

describe("isolated store purchase ledger foundation", () => {
  it("fails closed with the application verifier and creates no purchase state", async () => {
    const { prisma, lots, movements } = fixture();
    const blocked = new StorePurchaseService(prisma as unknown as PrismaService, new UnavailableStorePurchaseVerifier());
    await expect(blocked.claim(ownerId, provider, purchaseProof)).rejects.toMatchObject({ status: 503, response: { code: "STORE_PURCHASE_VERIFICATION_UNAVAILABLE" } });
    await expect(blocked.processRefund(refundProof)).rejects.toMatchObject({ status: 503, response: { code: "STORE_PURCHASE_VERIFICATION_UNAVAILABLE" } });
    expect(lots).toHaveLength(0);
    expect(movements).toHaveLength(0);
  });

  it("uses the enabled server SKU and credits a transaction exactly once on retry", async () => {
    const { service, lots, movements } = fixture();
    const [first, replay] = await Promise.all([service.claim(ownerId, provider, purchaseProof), service.claim(ownerId, provider, purchaseProof)]);
    expect(first).toMatchObject({ creditsGranted: 100, creditsRemaining: 100, replayed: false });
    expect(replay).toMatchObject({ lotId: first.lotId, creditsGranted: 100, replayed: true });
    expect(lots).toHaveLength(1);
    expect(movements).toHaveLength(1);
    expect(movements[0]).toMatchObject({ kind: "GRANT", credits: 100, referenceId: purchase.transactionId });
  });

  it("rejects malformed normalized evidence before writing a lot", async () => {
    const { prisma, lots, movements } = fixture();
    const verifier = fakeVerifier({ verifyPurchase: async () => ({ ...purchase, state: "PENDING" } as unknown as VerifiedStorePurchase) });
    const service = new StorePurchaseService(prisma as unknown as PrismaService, verifier);
    await expect(service.claim(ownerId, provider, purchaseProof)).rejects.toMatchObject({ response: { code: "STORE_PURCHASE_EVIDENCE_INVALID" } });
    expect(lots).toHaveLength(0);
    expect(movements).toHaveLength(0);
  });

  it("rejects disabled or price-mismatched server products and cross-account replays", async () => {
    const disabled = fixture(false);
    await expect(disabled.service.claim(ownerId, provider, purchaseProof)).rejects.toMatchObject({ response: { code: "STORE_PRODUCT_UNAVAILABLE" } });
    const wrongPrice = fixture(true, 500);
    await expect(wrongPrice.service.claim(ownerId, provider, purchaseProof)).rejects.toMatchObject({ response: { code: "STORE_PRICE_MISMATCH" } });
    const { service } = fixture();
    await service.claim(ownerId, provider, purchaseProof);
    await expect(service.claim(otherId, provider, purchaseProof)).rejects.toMatchObject({ response: { code: "STORE_PURCHASE_REPLAY_CONFLICT" } });
  });

  it("spends only purchased lots, reverses only remaining credits, and records shortfall for review", async () => {
    const { service, lots, movements, refunds } = fixture();
    const claimed = await service.claim(ownerId, provider, purchaseProof);
    await expect(service.consume(ownerId, "synthetic-spend-0001", 130)).rejects.toMatchObject({ response: { code: "PURCHASED_CREDIT_INSUFFICIENT" } });
    await service.consume(ownerId, "synthetic-spend-0001", 30);
    const replaySpend = await service.consume(ownerId, "synthetic-spend-0001", 30);
    expect(replaySpend).toEqual({ creditsSpent: 30, replayed: true });
    const [applied, replayedRefund] = await Promise.all([service.processRefund(refundProof), service.processRefund(refundProof)]);
    expect(applied).toEqual({ lotId: claimed.lotId, creditsReversed: 70, creditsShortfall: 30, manualReviewRequired: true, replayed: false });
    expect(replayedRefund).toEqual({ ...applied, replayed: true });
    expect(lots[0]).toMatchObject({ creditsGranted: 100, creditsRemaining: 0, refundShortfallCredits: 30, status: "MANUAL_REVIEW" });
    expect(refunds).toHaveLength(1);
    expect(movements.map(item => [item.kind, item.credits])).toEqual([["GRANT", 100], ["SPEND", 30], ["REFUND_REVERSAL", 70]]);
  });

  it("records a clean full refund without negative credits", async () => {
    const { service, lots } = fixture();
    await service.claim(ownerId, provider, purchaseProof);
    const applied = await service.processRefund(refundProof);
    expect(applied).toMatchObject({ creditsReversed: 100, creditsShortfall: 0, manualReviewRequired: false });
    expect(lots[0]).toMatchObject({ creditsRemaining: 0, refundShortfallCredits: 0, status: "REFUNDED" });
  });
});
