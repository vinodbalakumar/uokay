BEGIN;

CREATE TABLE "creator_follows" (
    "followerId" UUID NOT NULL,
    "creatorId" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "creator_follows_pkey" PRIMARY KEY ("followerId", "creatorId"),
    CONSTRAINT "creator_follows_followerId_fkey" FOREIGN KEY ("followerId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "creator_follows_creatorId_fkey" FOREIGN KEY ("creatorId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "creator_follows_not_self_check" CHECK ("followerId" <> "creatorId")
);

CREATE INDEX "creator_follows_creatorId_createdAt_idx" ON "creator_follows"("creatorId", "createdAt");

COMMIT;
