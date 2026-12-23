import { Injectable, ServiceUnavailableException } from "@nestjs/common";
import type { StorePurchaseProvider } from "@prisma/client";

export type VerifiedStorePurchase = {
  provider: StorePurchaseProvider;
  transactionId: string;
  originalTransactionId: string | null;
  productId: string;
  marketCode: string;
  currency: string;
  priceMinor: number;
  purchasedAt: Date;
  state: "PURCHASED";
};

export type VerifiedStoreRefund = {
  provider: StorePurchaseProvider;
  transactionId: string;
  providerEventId: string;
  refundedAt: Date;
  state: "REFUNDED" | "REVOKED";
};

/** Implementations must verify provider signatures/status server-side before returning evidence. */
export interface StorePurchaseVerifier {
  verifyPurchase(provider: StorePurchaseProvider, signedEvidence: string): Promise<VerifiedStorePurchase>;
  verifyRefund(signedEvidence: string): Promise<VerifiedStoreRefund>;
}

export const STORE_PURCHASE_VERIFIER = Symbol("STORE_PURCHASE_VERIFIER");

/** No live provider adapter is approved or configured. All operations fail closed. */
@Injectable()
export class UnavailableStorePurchaseVerifier implements StorePurchaseVerifier {
  async verifyPurchase(): Promise<VerifiedStorePurchase> {
    throw providerUnavailable();
  }

  async verifyRefund(): Promise<VerifiedStoreRefund> {
    throw providerUnavailable();
  }
}

function providerUnavailable(): ServiceUnavailableException {
  return new ServiceUnavailableException({
    code: "STORE_PURCHASE_VERIFICATION_UNAVAILABLE",
    message: "Store purchase verification is not configured.",
  });
}
