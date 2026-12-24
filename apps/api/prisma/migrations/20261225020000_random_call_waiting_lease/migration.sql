-- Temporary opt-in for incoming random calls; permanent preferences are untouched.
ALTER TABLE "users" ADD COLUMN "waitingCallLeaseId" UUID,
  ADD COLUMN "waitingCallMode" "CallMode",
  ADD COLUMN "waitingCallExpiresAt" TIMESTAMPTZ(3);
ALTER TABLE "users" ADD CONSTRAINT "users_waiting_call_lease_complete" CHECK (
  ("waitingCallLeaseId" IS NULL AND "waitingCallMode" IS NULL AND "waitingCallExpiresAt" IS NULL)
  OR ("waitingCallLeaseId" IS NOT NULL AND "waitingCallMode" IS NOT NULL AND "waitingCallExpiresAt" IS NOT NULL)
);
ALTER TABLE "call_sessions" ADD COLUMN "receiverWaitingLeaseId" UUID;
