CREATE TYPE "NativePushDeliveryStatus" AS ENUM ('PENDING', 'PROCESSING', 'RETRY', 'DELIVERED', 'FAILED', 'CANCELLED', 'EXPIRED');

CREATE TABLE "native_push_deliveries" (
    "id" UUID NOT NULL,
    "notification_id" UUID NOT NULL,
    "registration_id" UUID,
    "recipient_user_id" UUID NOT NULL,
    "event" "NativePushEvent" NOT NULL,
    "idempotency_key" VARCHAR(320) NOT NULL,
    "payload" JSONB NOT NULL,
    "status" "NativePushDeliveryStatus" NOT NULL DEFAULT 'PENDING',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "available_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lease_until" TIMESTAMP(3),
    "last_error_code" VARCHAR(48),
    "sent_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "native_push_deliveries_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "native_push_deliveries_idempotency_key_key" ON "native_push_deliveries"("idempotency_key");
CREATE UNIQUE INDEX "native_push_deliveries_notification_id_registration_id_key" ON "native_push_deliveries"("notification_id", "registration_id");
CREATE INDEX "native_push_deliveries_status_available_at_created_at_idx" ON "native_push_deliveries"("status", "available_at", "created_at");
CREATE INDEX "native_push_deliveries_registration_id_status_idx" ON "native_push_deliveries"("registration_id", "status");

ALTER TABLE "native_push_deliveries"
    ADD CONSTRAINT "native_push_deliveries_notification_id_fkey"
    FOREIGN KEY ("notification_id") REFERENCES "notifications"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "native_push_deliveries"
    ADD CONSTRAINT "native_push_deliveries_registration_id_fkey"
    FOREIGN KEY ("registration_id") REFERENCES "native_push_registrations"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "native_push_deliveries"
    ADD CONSTRAINT "native_push_deliveries_recipient_user_id_fkey"
    FOREIGN KEY ("recipient_user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
