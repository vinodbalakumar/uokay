ALTER TABLE "LedgerEntry"
ADD CONSTRAINT "LedgerEntry_credits_positive_check" CHECK ("credits" > 0);

ALTER TABLE "DemoCreditGrant"
ADD CONSTRAINT "DemoCreditGrant_credits_positive_check" CHECK ("credits" > 0);

ALTER TABLE "VirtualGift"
ADD CONSTRAINT "VirtualGift_credits_positive_check" CHECK ("credits" > 0);
