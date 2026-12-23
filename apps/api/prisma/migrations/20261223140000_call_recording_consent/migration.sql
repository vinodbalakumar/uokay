CREATE TYPE "CallRecordingConsentAction" AS ENUM ('GRANTED', 'REVOKED');

CREATE TABLE "call_recording_consent_events" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "revision" INTEGER NOT NULL,
    "action" "CallRecordingConsentAction" NOT NULL,
    "version" VARCHAR(40) NOT NULL,
    "purpose" VARCHAR(500) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "call_recording_consent_events_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "call_recording_consent_events_user_id_revision_key"
    ON "call_recording_consent_events"("user_id", "revision");
CREATE INDEX "call_recording_consent_events_user_id_revision_idx"
    ON "call_recording_consent_events"("user_id", "revision");

ALTER TABLE "call_recording_consent_events"
    ADD CONSTRAINT "call_recording_consent_events_user_id_fkey"
    FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
