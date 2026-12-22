ALTER TYPE "NotificationKind" ADD VALUE 'FAVOURITE_AVAILABLE';

ALTER TABLE "notifications"
  ADD COLUMN "sourceUserId" UUID,
  ADD COLUMN "dedupeKey" VARCHAR(320);

ALTER TABLE "notifications"
  ADD CONSTRAINT "notifications_sourceUserId_fkey"
  FOREIGN KEY ("sourceUserId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE UNIQUE INDEX "notifications_dedupeKey_key" ON "notifications"("dedupeKey");
CREATE INDEX "notifications_userId_kind_sourceUserId_createdAt_idx"
  ON "notifications"("userId", "kind", "sourceUserId", "createdAt");
