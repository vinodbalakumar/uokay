-- Additive, disabled QA-only recording policy and state. No existing calls or account consent changed.
CREATE TABLE "qa_audio_recording_policy" (
  "id" INTEGER PRIMARY KEY CHECK ("id" = 1),
  "enabled" BOOLEAN NOT NULL DEFAULT FALSE,
  "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
INSERT INTO "qa_audio_recording_policy" ("id", "enabled") VALUES (1, FALSE);

-- Affirmations bind to the exact call, participant, current session and consent revision.
-- No recording or affirmation is generated from pre-existing account consent.
CREATE TABLE "qa_audio_recording_affirmations" (
  "call_id" UUID NOT NULL REFERENCES "call_sessions" ("id") ON DELETE CASCADE,
  "user_id" UUID NOT NULL REFERENCES "users" ("id") ON DELETE CASCADE,
  "session_id" UUID NOT NULL REFERENCES "refresh_sessions" ("id") ON DELETE CASCADE,
  "consent_revision" INTEGER NOT NULL CHECK ("consent_revision" > 0),
  "indicator_acknowledged" BOOLEAN NOT NULL,
  "affirmed_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "withdrawn_at" TIMESTAMPTZ,
  PRIMARY KEY ("call_id", "user_id")
);

-- Keep opaque call ID until provider termination and artifact deletion are verified.
-- No FK cascade may orphan an active external recorder if a call/account is removed.
CREATE TABLE "qa_audio_recording_jobs" (
  "call_id" UUID PRIMARY KEY,
  "phase" TEXT NOT NULL CHECK ("phase" IN ('IDLE','STARTING','RECORDING','STOPPING','STOPPED')),
  "egress_id" TEXT,
  "start_outcome_pending" BOOLEAN NOT NULL DEFAULT FALSE,
  "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
-- Worker commands must be written atomically with the matching state transition.
CREATE TABLE "qa_audio_recording_commands" (
  "id" UUID PRIMARY KEY,
  "call_id" UUID NOT NULL REFERENCES "qa_audio_recording_jobs" ("call_id") ON DELETE RESTRICT,
  "kind" TEXT NOT NULL CHECK ("kind" IN ('START_ONCE','RECONCILE_ROOM','STOP')),
  "egress_id" TEXT,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "completed_at" TIMESTAMPTZ,
  CHECK (("kind" = 'STOP') = ("egress_id" IS NOT NULL))
);
CREATE INDEX "qa_recording_commands_pending_idx" ON "qa_audio_recording_commands" ("completed_at", "created_at");
CREATE UNIQUE INDEX "qa_recording_one_start_per_call_idx" ON "qa_audio_recording_commands" ("call_id") WHERE "kind" = 'START_ONCE';
