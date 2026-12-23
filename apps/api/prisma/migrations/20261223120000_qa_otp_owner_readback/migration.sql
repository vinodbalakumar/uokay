ALTER TABLE "otp_challenges"
  ADD COLUMN "qaCodeCiphertext" TEXT,
  ADD COLUMN "qaCodeNonce" TEXT,
  ADD COLUMN "qaCodeTag" TEXT;
