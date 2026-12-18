CREATE TYPE "CallFeedbackTag" AS ENUM (
  'FRIENDLY',
  'FUN',
  'POLITE',
  'GOOD_TALK',
  'WOULD_CALL_AGAIN',
  'GREAT_CONVERSATION',
  'AUDIO_ISSUES',
  'VIDEO_ISSUES',
  'CALL_DROPPED',
  'UNEXPECTED_BEHAVIOR',
  'SAFETY_CONCERN'
);

CREATE TABLE "call_feedback" (
  "id" UUID NOT NULL,
  "callSessionId" UUID NOT NULL,
  "authorId" UUID NOT NULL,
  "recipientId" UUID NOT NULL,
  "rating" INTEGER NOT NULL,
  "tags" "CallFeedbackTag"[] NOT NULL DEFAULT ARRAY[]::"CallFeedbackTag"[],
  "privateComment" VARCHAR(500),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "call_feedback_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "call_feedback_callSessionId_fkey" FOREIGN KEY ("callSessionId") REFERENCES "call_sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "call_feedback_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "call_feedback_recipientId_fkey" FOREIGN KEY ("recipientId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "call_feedback_rating_check" CHECK ("rating" >= 1 AND "rating" <= 5),
  CONSTRAINT "call_feedback_participants_check" CHECK ("authorId" <> "recipientId")
);

CREATE UNIQUE INDEX "call_feedback_callSessionId_authorId_key" ON "call_feedback"("callSessionId", "authorId");
CREATE INDEX "call_feedback_recipientId_createdAt_idx" ON "call_feedback"("recipientId", "createdAt");
