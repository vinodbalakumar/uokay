ALTER TABLE "users"
  ADD COLUMN "presencePreferenceStartsAt" TIMESTAMP(3);

CREATE INDEX "users_presence_schedule_idx"
  ON "users"("presencePreference", "presencePreferenceStartsAt", "presencePreferenceExpiresAt");
