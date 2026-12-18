BEGIN;

CREATE TYPE "MatrimonyIntent" AS ENUM ('MARRIAGE', 'SERIOUS_RELATIONSHIP');
CREATE TYPE "MatrimonyInterestStatus" AS ENUM ('PENDING', 'ACCEPTED', 'DECLINED', 'WITHDRAWN');

CREATE TABLE "matrimony_profiles" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "userId" UUID NOT NULL,
  "enabled" BOOLEAN NOT NULL DEFAULT false,
  "consentAt" TIMESTAMP(3),
  "introduction" VARCHAR(500) NOT NULL DEFAULT '',
  "intent" "MatrimonyIntent" NOT NULL DEFAULT 'MARRIAGE',
  "city" VARCHAR(100),
  "education" VARCHAR(120),
  "profession" VARCHAR(120),
  "preferredCities" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "preferredLanguages" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "preferredGenders" "UserGender"[] NOT NULL DEFAULT ARRAY[]::"UserGender"[],
  "minAge" INTEGER NOT NULL DEFAULT 18,
  "maxAge" INTEGER NOT NULL DEFAULT 80,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "matrimony_profiles_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "matrimony_profiles_age_range_check" CHECK ("minAge" >= 18 AND "maxAge" >= "minAge" AND "maxAge" <= 100)
);

CREATE TABLE "matrimony_interests" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "senderId" UUID NOT NULL,
  "receiverId" UUID NOT NULL,
  "message" VARCHAR(240),
  "status" "MatrimonyInterestStatus" NOT NULL DEFAULT 'PENDING',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "matrimony_interests_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "matrimony_interests_distinct_users_check" CHECK ("senderId" <> "receiverId")
);

CREATE TABLE "matrimony_shortlists" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "userId" UUID NOT NULL,
  "targetUserId" UUID NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "matrimony_shortlists_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "matrimony_shortlists_distinct_users_check" CHECK ("userId" <> "targetUserId")
);

CREATE UNIQUE INDEX "matrimony_profiles_userId_key" ON "matrimony_profiles"("userId");
CREATE INDEX "matrimony_profiles_enabled_intent_updatedAt_idx" ON "matrimony_profiles"("enabled", "intent", "updatedAt");
CREATE UNIQUE INDEX "matrimony_interests_senderId_receiverId_key" ON "matrimony_interests"("senderId", "receiverId");
CREATE INDEX "matrimony_interests_receiverId_status_createdAt_idx" ON "matrimony_interests"("receiverId", "status", "createdAt");
CREATE INDEX "matrimony_interests_senderId_status_createdAt_idx" ON "matrimony_interests"("senderId", "status", "createdAt");
CREATE UNIQUE INDEX "matrimony_shortlists_userId_targetUserId_key" ON "matrimony_shortlists"("userId", "targetUserId");
CREATE INDEX "matrimony_shortlists_targetUserId_idx" ON "matrimony_shortlists"("targetUserId");

ALTER TABLE "matrimony_profiles" ADD CONSTRAINT "matrimony_profiles_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "matrimony_interests" ADD CONSTRAINT "matrimony_interests_senderId_fkey"
  FOREIGN KEY ("senderId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "matrimony_interests" ADD CONSTRAINT "matrimony_interests_receiverId_fkey"
  FOREIGN KEY ("receiverId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "matrimony_shortlists" ADD CONSTRAINT "matrimony_shortlists_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "matrimony_shortlists" ADD CONSTRAINT "matrimony_shortlists_targetUserId_fkey"
  FOREIGN KEY ("targetUserId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

COMMIT;
