CREATE TYPE "PublicRequestStatus" AS ENUM ('OPEN', 'IN_PROGRESS', 'RESOLVED', 'SPAM');

CREATE TABLE "ContactInquiry" (
  "id" UUID NOT NULL,
  "name" VARCHAR(120) NOT NULL,
  "email" VARCHAR(254) NOT NULL,
  "subject" VARCHAR(160) NOT NULL,
  "message" VARCHAR(4000) NOT NULL,
  "ipHash" CHAR(64) NOT NULL,
  "status" "PublicRequestStatus" NOT NULL DEFAULT 'OPEN',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "ContactInquiry_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "ContactInquiry_status_createdAt_idx" ON "ContactInquiry"("status", "createdAt");
CREATE INDEX "ContactInquiry_ipHash_createdAt_idx" ON "ContactInquiry"("ipHash", "createdAt");

CREATE TABLE "AccountDeletionRequest" (
  "id" UUID NOT NULL,
  "name" VARCHAR(120) NOT NULL,
  "email" VARCHAR(254) NOT NULL,
  "accountPhoneE164" VARCHAR(16),
  "message" VARCHAR(1000),
  "ipHash" CHAR(64) NOT NULL,
  "status" "PublicRequestStatus" NOT NULL DEFAULT 'OPEN',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "AccountDeletionRequest_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "AccountDeletionRequest_status_createdAt_idx" ON "AccountDeletionRequest"("status", "createdAt");
CREATE INDEX "AccountDeletionRequest_ipHash_createdAt_idx" ON "AccountDeletionRequest"("ipHash", "createdAt");
CREATE INDEX "AccountDeletionRequest_email_createdAt_idx" ON "AccountDeletionRequest"("email", "createdAt");
