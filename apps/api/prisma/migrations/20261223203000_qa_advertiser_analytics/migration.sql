-- No seed rows or production ad delivery. These records describe private QA only.
CREATE TABLE "qa_advertisers" (
  "id" UUID PRIMARY KEY,
  "code" VARCHAR(80) NOT NULL UNIQUE,
  "display_name" VARCHAR(120) NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE "qa_ad_campaigns" (
  "id" UUID PRIMARY KEY,
  "advertiser_id" UUID NOT NULL REFERENCES "qa_advertisers"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "code" VARCHAR(80) NOT NULL UNIQUE,
  "display_name" VARCHAR(120) NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE "qa_ad_creatives" (
  "id" UUID PRIMARY KEY,
  "campaign_id" UUID NOT NULL REFERENCES "qa_ad_campaigns"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "code" VARCHAR(80) NOT NULL UNIQUE,
  "display_name" VARCHAR(120) NOT NULL,
  "asset_sha256" CHAR(64) NOT NULL UNIQUE,
  "asset_bytes" INTEGER NOT NULL CHECK ("asset_bytes" > 0),
  "qa_elapsed_threshold_ms" INTEGER NOT NULL CHECK ("qa_elapsed_threshold_ms" > 0),
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
-- At most one attribution per server-issued spin attempt. Viewer deletion
-- cascades through spin_ad_grants. No duplicated personal data or IP tracking.
CREATE TABLE "qa_ad_playbacks" (
  "attempt_id" UUID PRIMARY KEY REFERENCES "spin_ad_grants"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "creative_id" UUID NOT NULL REFERENCES "qa_ad_creatives"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "started_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "media_requested_at" TIMESTAMPTZ(3)
);
CREATE INDEX "qa_ad_playbacks_creative_started_idx" ON "qa_ad_playbacks"("creative_id","started_at");
