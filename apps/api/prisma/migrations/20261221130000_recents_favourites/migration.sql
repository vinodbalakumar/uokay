ALTER TABLE "users"
  ADD COLUMN "notifyFavouriteOnline" BOOLEAN NOT NULL DEFAULT false;

ALTER TYPE "CallStatus" ADD VALUE IF NOT EXISTS 'DECLINED';
ALTER TYPE "CallStatus" ADD VALUE IF NOT EXISTS 'MISSED';
ALTER TYPE "CallStatus" ADD VALUE IF NOT EXISTS 'FAILED';

CREATE TABLE "user_favourites" (
  "id" UUID NOT NULL,
  "ownerId" UUID NOT NULL,
  "targetId" UUID NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "user_favourites_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "user_favourites_ownerId_targetId_key"
  ON "user_favourites"("ownerId", "targetId");
CREATE INDEX "user_favourites_targetId_createdAt_idx"
  ON "user_favourites"("targetId", "createdAt");
CREATE INDEX "user_favourites_ownerId_createdAt_idx"
  ON "user_favourites"("ownerId", "createdAt");

ALTER TABLE "user_favourites"
  ADD CONSTRAINT "user_favourites_ownerId_fkey"
  FOREIGN KEY ("ownerId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "user_favourites"
  ADD CONSTRAINT "user_favourites_targetId_fkey"
  FOREIGN KEY ("targetId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
