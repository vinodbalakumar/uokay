ALTER TABLE "background_call_leases"
  ADD COLUMN "waiting_lease_id" UUID,
  ADD COLUMN "waiting_mode" "CallMode",
  ADD COLUMN "waiting_token_hash" CHAR(64),
  ADD CONSTRAINT "background_waiting_binding_complete" CHECK (
    ("waiting_lease_id" IS NULL AND "waiting_mode" IS NULL AND "waiting_token_hash" IS NULL)
    OR ("waiting_lease_id" IS NOT NULL AND "waiting_mode" IS NOT NULL AND "waiting_token_hash" IS NOT NULL)
  );
ALTER TABLE "call_sessions" ADD COLUMN "receiverBackgroundRegistrationId" UUID;
