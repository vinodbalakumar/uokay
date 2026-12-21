-- Additive, with no seed records or changes to existing account/install data.
CREATE TYPE "ReleaseNotePlatform" AS ENUM ('IOS', 'ANDROID');
CREATE TYPE "ReleaseNoteChannel" AS ENUM ('PUBLIC', 'PRIVATE_QA');

CREATE TABLE "release_notes" (
    "id" UUID NOT NULL,
    "platform" "ReleaseNotePlatform" NOT NULL,
    "appVersion" VARCHAR(64) NOT NULL,
    "buildId" VARCHAR(64) NOT NULL,
    "channel" "ReleaseNoteChannel" NOT NULL DEFAULT 'PRIVATE_QA',
    "releasedAt" TIMESTAMPTZ(3) NOT NULL,
    "publishedAt" TIMESTAMPTZ(3),
    "fixes" TEXT[] NOT NULL,
    "improvements" TEXT[] NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "release_notes_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "release_notes_publication_channel_check"
      CHECK ("publishedAt" IS NULL OR "channel" = 'PUBLIC'),
    CONSTRAINT "release_notes_content_check"
      CHECK (cardinality("fixes") + cardinality("improvements") BETWEEN 1 AND 60
         AND cardinality("fixes") <= 30 AND cardinality("improvements") <= 30)
);

CREATE UNIQUE INDEX "release_notes_platform_appVersion_buildId_key"
  ON "release_notes"("platform", "appVersion", "buildId");
CREATE INDEX "release_notes_platform_channel_releasedAt_id_idx"
  ON "release_notes"("platform", "channel", "releasedAt", "id");
