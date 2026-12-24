CREATE TABLE "call_gifts" (
  "id" UUID NOT NULL PRIMARY KEY,
  "call_id" UUID NOT NULL REFERENCES "call_sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "sender_id" UUID NOT NULL REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "recipient_id" UUID NOT NULL REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "idempotency_key" VARCHAR(80) NOT NULL,
  "gift_code" VARCHAR(32) NOT NULL,
  "sender_points" INTEGER NOT NULL,
  "recipient_points" INTEGER NOT NULL,
  "receipt_mode" VARCHAR(40) NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "call_gifts_no_self" CHECK ("sender_id" <> "recipient_id"),
  CONSTRAINT "call_gifts_qa_catalog" CHECK ("receipt_mode" = 'QA_NONREDEEMABLE_SAME_UNIT' AND "sender_points" = "recipient_points" AND (("gift_code" = 'heart' AND "sender_points" = 5) OR ("gift_code" = 'clap' AND "sender_points" = 10)))
);
CREATE UNIQUE INDEX "call_gifts_sender_replay_key" ON "call_gifts"("sender_id", "idempotency_key");
CREATE INDEX "call_gifts_call_date_idx" ON "call_gifts"("call_id", "created_at");
CREATE INDEX "call_gifts_recipient_date_idx" ON "call_gifts"("recipient_id", "created_at");
