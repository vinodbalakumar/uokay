CREATE TYPE "StorePurchaseProvider" AS ENUM ('APPLE', 'GOOGLE');
CREATE TYPE "PurchasedCreditLotStatus" AS ENUM ('ACTIVE', 'REFUNDED', 'MANUAL_REVIEW');
CREATE TYPE "PurchasedCreditMovementKind" AS ENUM ('GRANT', 'SPEND', 'REFUND_REVERSAL');

CREATE TABLE "store_skus" (
  "id" UUID NOT NULL,
  "provider" "StorePurchaseProvider" NOT NULL,
  "product_id" VARCHAR(160) NOT NULL,
  "market_code" VARCHAR(2) NOT NULL,
  "currency" VARCHAR(3) NOT NULL,
  "price_minor" INTEGER NOT NULL,
  "credits" INTEGER NOT NULL,
  "enabled" BOOLEAN NOT NULL DEFAULT false,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "store_skus_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "store_skus_price_positive" CHECK ("price_minor" > 0),
  CONSTRAINT "store_skus_credits_positive" CHECK ("credits" > 0),
  CONSTRAINT "store_skus_market_uppercase" CHECK ("market_code" = upper("market_code")),
  CONSTRAINT "store_skus_currency_uppercase" CHECK ("currency" = upper("currency"))
);
CREATE UNIQUE INDEX "store_skus_provider_product_market_currency_key"
  ON "store_skus"("provider", "product_id", "market_code", "currency");
CREATE INDEX "store_skus_enabled_provider_idx" ON "store_skus"("enabled", "provider");

CREATE TABLE "purchased_credit_lots" (
  "id" UUID NOT NULL,
  "user_id" UUID NOT NULL,
  "provider" "StorePurchaseProvider" NOT NULL,
  "transaction_id" VARCHAR(200) NOT NULL,
  "original_transaction_id" VARCHAR(200),
  "product_id" VARCHAR(160) NOT NULL,
  "market_code" VARCHAR(2) NOT NULL,
  "currency" VARCHAR(3) NOT NULL,
  "price_minor" INTEGER NOT NULL,
  "credits_granted" INTEGER NOT NULL,
  "credits_remaining" INTEGER NOT NULL,
  "refund_shortfall_credits" INTEGER NOT NULL DEFAULT 0,
  "status" "PurchasedCreditLotStatus" NOT NULL DEFAULT 'ACTIVE',
  "purchased_at" TIMESTAMPTZ(3) NOT NULL,
  "refunded_at" TIMESTAMPTZ(3),
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "purchased_credit_lots_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "purchased_credit_lots_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "purchased_credit_lots_price_positive" CHECK ("price_minor" > 0),
  CONSTRAINT "purchased_credit_lots_granted_positive" CHECK ("credits_granted" > 0),
  CONSTRAINT "purchased_credit_lots_remaining_range" CHECK ("credits_remaining" >= 0 AND "credits_remaining" <= "credits_granted"),
  CONSTRAINT "purchased_credit_lots_shortfall_range" CHECK ("refund_shortfall_credits" >= 0 AND "refund_shortfall_credits" <= "credits_granted")
);
CREATE UNIQUE INDEX "purchased_credit_lots_provider_transaction_key"
  ON "purchased_credit_lots"("provider", "transaction_id");
CREATE INDEX "purchased_credit_lots_owner_status_date_idx"
  ON "purchased_credit_lots"("user_id", "status", "purchased_at");

CREATE TABLE "purchased_credit_movements" (
  "id" UUID NOT NULL,
  "user_id" UUID NOT NULL,
  "lot_id" UUID NOT NULL,
  "kind" "PurchasedCreditMovementKind" NOT NULL,
  "credits" INTEGER NOT NULL,
  "reference_id" VARCHAR(200) NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "purchased_credit_movements_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "purchased_credit_movements_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "purchased_credit_movements_lot_id_fkey" FOREIGN KEY ("lot_id") REFERENCES "purchased_credit_lots"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "purchased_credit_movements_credits_positive" CHECK ("credits" > 0)
);
CREATE UNIQUE INDEX "purchased_credit_movements_replay_key"
  ON "purchased_credit_movements"("user_id", "kind", "reference_id", "lot_id");
CREATE INDEX "purchased_credit_movements_owner_date_idx"
  ON "purchased_credit_movements"("user_id", "created_at");
CREATE INDEX "purchased_credit_movements_lot_date_idx"
  ON "purchased_credit_movements"("lot_id", "created_at");

CREATE TABLE "purchased_credit_refunds" (
  "id" UUID NOT NULL,
  "lot_id" UUID NOT NULL,
  "provider" "StorePurchaseProvider" NOT NULL,
  "provider_event_id" VARCHAR(200) NOT NULL,
  "credits_reversed" INTEGER NOT NULL,
  "credits_shortfall" INTEGER NOT NULL,
  "refunded_at" TIMESTAMPTZ(3) NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "purchased_credit_refunds_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "purchased_credit_refunds_lot_id_fkey" FOREIGN KEY ("lot_id") REFERENCES "purchased_credit_lots"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "purchased_credit_refunds_reversed_nonnegative" CHECK ("credits_reversed" >= 0),
  CONSTRAINT "purchased_credit_refunds_shortfall_nonnegative" CHECK ("credits_shortfall" >= 0)
);
CREATE UNIQUE INDEX "purchased_credit_refunds_lot_key" ON "purchased_credit_refunds"("lot_id");
CREATE UNIQUE INDEX "purchased_credit_refunds_provider_event_key"
  ON "purchased_credit_refunds"("provider", "provider_event_id");
