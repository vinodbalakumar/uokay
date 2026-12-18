BEGIN;

CREATE TYPE "PresencePreference" AS ENUM ('ONLINE', 'OFFLINE', 'DO_NOT_DISTURB', 'AWAY');

ALTER TABLE "users"
  ADD COLUMN "presencePreference" "PresencePreference" NOT NULL DEFAULT 'ONLINE',
  ADD COLUMN "presencePreferenceExpiresAt" TIMESTAMP(3);

CREATE INDEX "users_presencePreference_presencePreferenceExpiresAt_idx"
  ON "users"("presencePreference", "presencePreferenceExpiresAt");

COMMIT;
