ALTER TABLE "call_sessions"
ADD COLUMN "lastActivityAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

CREATE INDEX "call_sessions_status_lastActivityAt_idx"
ON "call_sessions"("status", "lastActivityAt");
