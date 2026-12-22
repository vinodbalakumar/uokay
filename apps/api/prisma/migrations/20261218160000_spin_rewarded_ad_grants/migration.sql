CREATE TYPE "SpinClaimSource" AS ENUM ('DAILY_FREE', 'REWARDED_AD');

ALTER TABLE "spin_claims"
  ADD COLUMN "source" "SpinClaimSource" NOT NULL DEFAULT 'DAILY_FREE';

CREATE TABLE "spin_ad_grants" (
  "id" UUID NOT NULL,
  "user_id" UUID NOT NULL,
  "idempotency_key" VARCHAR(80) NOT NULL,
  "granted_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "consumed_at" TIMESTAMPTZ(3),
  CONSTRAINT "spin_ad_grants_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "spin_ad_grants_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "spin_ad_grants_user_id_idempotency_key_key" ON "spin_ad_grants"("user_id", "idempotency_key");
CREATE INDEX "spin_ad_grants_user_id_granted_at_idx" ON "spin_ad_grants"("user_id", "granted_at");
CREATE INDEX "spin_ad_grants_user_id_consumed_at_granted_at_idx" ON "spin_ad_grants"("user_id", "consumed_at", "granted_at");
