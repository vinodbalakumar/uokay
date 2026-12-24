-- Preserve historical A-D receipts; configured simulation receipts are
-- immutable R1:<reward UUID>:<credits>:<configuration version>.
-- No ordinary credit ledger, existing entitlement or provider data changes.
ALTER TABLE "qa_spin_operations"
  DROP CONSTRAINT "qa_spin_operation_kind_delta",
  ADD CONSTRAINT "qa_spin_operation_kind_delta" CHECK (
    ("kind"='AD_TEST' AND "delta"=1) OR
    ("kind"='CART_TEST' AND "delta" IN (1,3,5)) OR
    ("kind"='SPIN_TEST' AND "delta"=-1 AND (
      "detail" IN ('A','B','C','D') OR CASE
        WHEN "detail" ~ '^R1:[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}:(0|[1-9][0-9]{0,9}):[1-9][0-9]{0,9}$'
        THEN split_part("detail",':',3)::bigint <= 2000000000 AND split_part("detail",':',4)::bigint <= 2147483647
        ELSE false END
    ))
  );
