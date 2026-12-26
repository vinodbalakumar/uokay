CREATE TABLE "background_call_leases" (
  "registration_id" UUID PRIMARY KEY REFERENCES "native_push_registrations"("id") ON DELETE CASCADE,
  "user_id" UUID NOT NULL,
  "session_id" UUID NOT NULL,
  "installation_id" UUID NOT NULL,
  "issued_at" TIMESTAMPTZ NOT NULL,
  "expires_at" TIMESTAMPTZ NOT NULL,
  "revoked_at" TIMESTAMPTZ,
  CONSTRAINT "background_call_lease_valid_window" CHECK ("expires_at" > "issued_at" AND "expires_at" <= "issued_at" + INTERVAL '30 minutes')
);
CREATE INDEX "background_call_leases_user_id_expires_at_idx" ON "background_call_leases"("user_id", "expires_at");

CREATE TABLE "incoming_call_push_deliveries" (
  "id" UUID PRIMARY KEY,
  "call_id" UUID NOT NULL REFERENCES "call_sessions"("id") ON DELETE CASCADE,
  "registration_id" UUID REFERENCES "native_push_registrations"("id") ON DELETE SET NULL,
  "recipient_user_id" UUID NOT NULL,
  "session_id" UUID NOT NULL,
  "installation_id" UUID NOT NULL,
  "idempotency_key" VARCHAR(320) NOT NULL UNIQUE,
  "status" "NativePushDeliveryStatus" NOT NULL DEFAULT 'PENDING',
  "attempts" INTEGER NOT NULL DEFAULT 0 CHECK ("attempts" >= 0),
  "available_at" TIMESTAMPTZ NOT NULL,
  "expires_at" TIMESTAMPTZ NOT NULL,
  "lease_until" TIMESTAMPTZ,
  "sent_at" TIMESTAMPTZ,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "incoming_call_push_delivery_window" CHECK ("expires_at" > "available_at"),
  UNIQUE ("call_id", "registration_id")
);
CREATE INDEX "incoming_call_push_deliveries_status_available_at_expires_at_idx"
  ON "incoming_call_push_deliveries"("status", "available_at", "expires_at");
