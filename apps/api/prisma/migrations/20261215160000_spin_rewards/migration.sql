CREATE TABLE "spin_reward_configs" (
  "id" VARCHAR(32) NOT NULL DEFAULT 'default',
  "enabled" BOOLEAN NOT NULL DEFAULT true,
  "cooldownHours" INTEGER NOT NULL DEFAULT 24,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "spin_reward_configs_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "spin_reward_configs_singleton_check" CHECK ("id" = 'default'),
  CONSTRAINT "spin_reward_configs_cooldown_check" CHECK ("cooldownHours" > 0 AND "cooldownHours" <= 8760)
);

CREATE TABLE "spin_reward_options" (
  "id" UUID NOT NULL,
  "configId" VARCHAR(32) NOT NULL,
  "credits" INTEGER NOT NULL,
  "weightBasisPoints" INTEGER NOT NULL,
  CONSTRAINT "spin_reward_options_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "spin_reward_options_credits_check" CHECK ("credits" > 0),
  CONSTRAINT "spin_reward_options_weightBasisPoints_check" CHECK ("weightBasisPoints" > 0 AND "weightBasisPoints" <= 10000)
);

CREATE TABLE "spin_claims" (
  "id" UUID NOT NULL,
  "userId" UUID NOT NULL,
  "idempotencyKey" VARCHAR(80) NOT NULL,
  "credits" INTEGER NOT NULL,
  "claimedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "spin_claims_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "spin_claims_credits_check" CHECK ("credits" > 0)
);

CREATE UNIQUE INDEX "spin_reward_options_configId_credits_key" ON "spin_reward_options"("configId", "credits");
CREATE INDEX "spin_reward_options_configId_weightBasisPoints_idx" ON "spin_reward_options"("configId", "weightBasisPoints");
CREATE UNIQUE INDEX "spin_claims_userId_idempotencyKey_key" ON "spin_claims"("userId", "idempotencyKey");
CREATE INDEX "spin_claims_userId_claimedAt_idx" ON "spin_claims"("userId", "claimedAt");
CREATE UNIQUE INDEX "ledger_entries_spin_claim_once_key"
  ON "ledger_entries"("referenceId") WHERE "reason" = 'SPIN_REWARD';

ALTER TABLE "spin_reward_options"
  ADD CONSTRAINT "spin_reward_options_configId_fkey"
  FOREIGN KEY ("configId") REFERENCES "spin_reward_configs"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "spin_claims"
  ADD CONSTRAINT "spin_claims_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

INSERT INTO "spin_reward_configs" ("id", "enabled", "cooldownHours") VALUES ('default', true, 24);
INSERT INTO "spin_reward_options" ("id", "configId", "credits", "weightBasisPoints") VALUES
  ('eb1a33af-bcea-4f6c-9e5f-5d29c62e3b51', 'default', 5, 5000),
  ('daac47d5-32f5-44f6-9d47-27c1e454cb0a', 'default', 10, 3000),
  ('c18ee42b-8fc7-4ef9-aad7-bdfe5bbda09f', 'default', 25, 1500),
  ('63099bc2-1f7a-47d4-9a16-a4f09cd83c65', 'default', 50, 500);
