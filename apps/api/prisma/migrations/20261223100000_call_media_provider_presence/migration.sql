ALTER TABLE "call_sessions"
  ADD COLUMN "initiatorProviderPresent" BOOLEAN,
  ADD COLUMN "initiatorProviderEventAt" BIGINT,
  ADD COLUMN "receiverProviderPresent" BOOLEAN,
  ADD COLUMN "receiverProviderEventAt" BIGINT;
