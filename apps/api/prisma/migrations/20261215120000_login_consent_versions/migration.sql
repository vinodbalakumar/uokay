ALTER TABLE "users"
  ADD COLUMN "acceptedPrivacyAt" TIMESTAMP(3),
  ADD COLUMN "acceptedPrivacyVersion" TEXT,
  ADD COLUMN "ageSelfConfirmedAt" TIMESTAMP(3);
