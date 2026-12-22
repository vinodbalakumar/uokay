ALTER TABLE "refresh_sessions"
  ALTER COLUMN "expiresAt" DROP NOT NULL;

UPDATE "refresh_sessions"
SET "expiresAt" = NULL
WHERE "revokedAt" IS NULL;
