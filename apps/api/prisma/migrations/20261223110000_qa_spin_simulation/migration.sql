-- Isolated private QA UI simulation; no wallet or real spin modifications.
CREATE TABLE "qa_spin_operations" (
  "id" UUID NOT NULL PRIMARY KEY,
  "user_id" UUID NOT NULL REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "kind" VARCHAR(16) NOT NULL,
  "idempotency_key" VARCHAR(80) NOT NULL,
  "detail" VARCHAR(80) NOT NULL,
  "delta" INTEGER NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "qa_spin_operation_kind_delta" CHECK (
    ("kind"='AD_TEST' AND "delta"=1) OR
    ("kind"='CART_TEST' AND "delta" IN (1,3,5)) OR
    ("kind"='SPIN_TEST' AND "delta"=-1 AND "detail" IN ('A','B','C','D'))
  )
);
CREATE UNIQUE INDEX "qa_spin_operations_replay_key" ON "qa_spin_operations"("user_id","kind","idempotency_key");
CREATE INDEX "qa_spin_operations_owner_date_idx" ON "qa_spin_operations"("user_id","created_at");
