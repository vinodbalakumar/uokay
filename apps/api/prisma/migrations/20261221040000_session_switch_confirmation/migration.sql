ALTER TABLE "refresh_sessions"
  ADD COLUMN "revokedReason" VARCHAR(32);

CREATE TABLE "session_switch_challenges" (
  "id" UUID NOT NULL,
  "tokenHash" TEXT NOT NULL,
  "userId" UUID NOT NULL,
  "observedSessionId" UUID NOT NULL,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "consumedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "session_switch_challenges_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "session_switch_challenges_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "session_switch_challenges_tokenHash_key"
  ON "session_switch_challenges"("tokenHash");
CREATE INDEX "session_switch_challenges_userId_expiresAt_idx"
  ON "session_switch_challenges"("userId", "expiresAt");
CREATE INDEX "session_switch_challenges_expiresAt_idx"
  ON "session_switch_challenges"("expiresAt");
