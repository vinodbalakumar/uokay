-- Add verification state without trusting historical client-created demo grants.
ALTER TABLE "spin_ad_grants"
  ADD COLUMN "verified_at" TIMESTAMPTZ(3),
  ADD COLUMN "expires_at" TIMESTAMPTZ(3),
  ADD COLUMN "ad_unit" VARCHAR(128),
  ADD COLUMN "provider_event_id" VARCHAR(128);

CREATE UNIQUE INDEX "spin_ad_grants_provider_event_id_key" ON "spin_ad_grants"("provider_event_id");
CREATE INDEX "spin_ad_grants_user_id_verified_at_idx" ON "spin_ad_grants"("user_id", "verified_at");

ALTER TABLE "spin_ad_grants" ADD CONSTRAINT "spin_ad_grants_verified_provider_event_check"
  CHECK (("verified_at" IS NULL AND "provider_event_id" IS NULL) OR
    ("verified_at" IS NOT NULL AND "provider_event_id" IS NOT NULL AND "ad_unit" IS NOT NULL AND "expires_at" IS NOT NULL));
