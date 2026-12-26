CREATE TYPE "CallListenAuditState" AS ENUM ('PENDING','CONSENTED','DECLINED','REVOKED','EXPIRED','CALL_ENDED','CASE_CLOSED','SESSION_INVALID');
CREATE TABLE "call_listen_audit_requests" (
  "id" UUID PRIMARY KEY,
  "call_id" UUID NOT NULL UNIQUE REFERENCES "call_sessions"("id") ON DELETE CASCADE,
  "report_id" UUID NOT NULL REFERENCES "safety_reports"("id") ON DELETE CASCADE,
  "admin_id" UUID NOT NULL REFERENCES "admin_accounts"("id") ON DELETE RESTRICT,
  "initiator_id" UUID NOT NULL,
  "receiver_id" UUID NOT NULL,
  "state" "CallListenAuditState" NOT NULL DEFAULT 'PENDING',
  "notice_version" VARCHAR(64) NOT NULL,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "expires_at" TIMESTAMPTZ NOT NULL,
  "closed_at" TIMESTAMPTZ,
  CHECK ("initiator_id" <> "receiver_id"),
  CHECK ("expires_at" > "created_at" AND "expires_at" <= "created_at" + INTERVAL '2 minutes'),
  CHECK (("state" IN ('PENDING','CONSENTED') AND "closed_at" IS NULL) OR ("state" NOT IN ('PENDING','CONSENTED') AND "closed_at" IS NOT NULL))
);
CREATE INDEX "call_listen_audit_requests_report_id_created_at_idx" ON "call_listen_audit_requests"("report_id","created_at");
CREATE INDEX "call_listen_audit_requests_state_expires_at_idx" ON "call_listen_audit_requests"("state","expires_at");
CREATE TABLE "call_listen_audit_affirmations" (
  "request_id" UUID NOT NULL REFERENCES "call_listen_audit_requests"("id") ON DELETE CASCADE,
  "user_id" UUID NOT NULL,
  "session_id" UUID NOT NULL,
  "notice_version" VARCHAR(64) NOT NULL,
  "indicator_acknowledged" BOOLEAN NOT NULL CHECK ("indicator_acknowledged"),
  "affirmed_at" TIMESTAMPTZ NOT NULL,
  PRIMARY KEY ("request_id","user_id")
);
CREATE TABLE "call_listen_audit_events" (
  "id" UUID PRIMARY KEY,
  "request_id" UUID NOT NULL REFERENCES "call_listen_audit_requests"("id") ON DELETE CASCADE,
  "actor_type" VARCHAR(16) NOT NULL CHECK ("actor_type" IN ('ADMIN','PARTICIPANT','SYSTEM')),
  "actor_id" UUID,
  "action" VARCHAR(32) NOT NULL CHECK ("action" IN ('REQUESTED','AFFIRMED','BOTH_AFFIRMED','DECLINED','REVOKED','EXPIRED','CALL_ENDED','CASE_CLOSED','SESSION_INVALID')),
  "created_at" TIMESTAMPTZ NOT NULL,
  CHECK (("actor_type"='SYSTEM' AND "actor_id" IS NULL) OR ("actor_type"<>'SYSTEM' AND "actor_id" IS NOT NULL))
);
CREATE INDEX "call_listen_audit_events_request_id_created_at_idx" ON "call_listen_audit_events"("request_id","created_at");
