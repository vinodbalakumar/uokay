ALTER TABLE "users"
  ADD COLUMN "waitingCallDirectAudioJoin" BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE "users"
  ADD CONSTRAINT "users_direct_audio_waiting_join_lease_check"
  CHECK (NOT "waitingCallDirectAudioJoin" OR ("waitingCallLeaseId" IS NOT NULL AND "waitingCallMode" = 'AUDIO'));
