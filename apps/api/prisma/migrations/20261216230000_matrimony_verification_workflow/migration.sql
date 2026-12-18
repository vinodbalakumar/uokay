BEGIN;

CREATE TYPE "MatrimonyVerificationReviewStatus" AS ENUM ('PENDING', 'REVIEWED', 'DECLINED');

CREATE TABLE "matrimony_verification_requests" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "userId" UUID NOT NULL,
  "status" "MatrimonyVerificationReviewStatus" NOT NULL DEFAULT 'PENDING',
  "requestedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "reviewedAt" TIMESTAMP(3),
  "reviewedByAdminId" UUID,
  "reviewerNote" VARCHAR(240),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "matrimony_verification_requests_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "matrimony_verification_requests_userId_key"
  ON "matrimony_verification_requests"("userId");
CREATE INDEX "matrimony_verification_requests_status_requestedAt_idx"
  ON "matrimony_verification_requests"("status", "requestedAt");

ALTER TABLE "matrimony_verification_requests"
  ADD CONSTRAINT "matrimony_verification_requests_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "matrimony_verification_requests"
  ADD CONSTRAINT "matrimony_verification_requests_reviewedByAdminId_fkey"
  FOREIGN KEY ("reviewedByAdminId") REFERENCES "admin_accounts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

COMMIT;
