-- Source-only future rollout; private asset data and entitlement issuance remain OFF.
CREATE TABLE "celebrity_private_photos" (
  "id" UUID PRIMARY KEY,
  "owner_id" UUID NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "private_asset_id" UUID NOT NULL UNIQUE,
  "consent_notice_version" VARCHAR(32) NOT NULL CHECK (length("consent_notice_version") > 0),
  "consent_granted_at" TIMESTAMPTZ(3) NOT NULL,
  "moderation_status" VARCHAR(16) NOT NULL DEFAULT 'PENDING' CHECK ("moderation_status" IN ('PENDING','APPROVED','REJECTED')),
  "approved_ordinal" INTEGER,
  "tier" VARCHAR(8),
  "approved_at" TIMESTAMPTZ(3),
  "revoked_at" TIMESTAMPTZ(3),
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "celebrity_photo_approval_binding_check" CHECK (
    ("approved_ordinal" IS NULL AND "tier" IS NULL AND "approved_at" IS NULL AND "moderation_status" <> 'APPROVED') OR
    ("approved_ordinal" IS NOT NULL AND "approved_ordinal" > 0 AND "tier" IS NOT NULL AND "approved_at" IS NOT NULL AND "approved_at" >= "consent_granted_at" AND (("approved_ordinal" <= 2 AND "tier" = 'FREE') OR ("approved_ordinal" > 2 AND "tier" = 'PREMIUM')))),
  CHECK ("revoked_at" IS NULL OR "revoked_at" >= "consent_granted_at"),
  CONSTRAINT "celebrity_private_photos_owner_ordinal_key" UNIQUE ("owner_id", "approved_ordinal"),
  CONSTRAINT "celebrity_private_photos_id_owner_key" UNIQUE ("id", "owner_id")
);
CREATE INDEX "celebrity_private_photos_owner_status_idx" ON "celebrity_private_photos"("owner_id", "moderation_status", "revoked_at");
CREATE TABLE "celebrity_photo_entitlements" (
  "id" UUID PRIMARY KEY,
  "photo_id" UUID NOT NULL,
  "owner_id" UUID NOT NULL,
  "viewer_id" UUID NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "spend_reference" VARCHAR(200) NOT NULL UNIQUE CHECK (length("spend_reference") > 0),
  "credits_spent" INTEGER NOT NULL CHECK ("credits_spent" > 0),
  "verified_at" TIMESTAMPTZ(3) NOT NULL,
  "revoked_at" TIMESTAMPTZ(3),
  FOREIGN KEY ("photo_id", "owner_id") REFERENCES "celebrity_private_photos"("id", "owner_id") ON DELETE CASCADE,
  CHECK ("viewer_id" <> "owner_id"),
  CHECK ("revoked_at" IS NULL OR "revoked_at" >= "verified_at"),
  CONSTRAINT "celebrity_photo_entitlements_viewer_photo_key" UNIQUE ("viewer_id", "photo_id")
);
CREATE INDEX "celebrity_photo_entitlements_photo_owner_idx" ON "celebrity_photo_entitlements"("photo_id", "owner_id", "revoked_at");
-- A photo identity cannot be repointed, its approval tier cannot change, and a
-- revoked identity stays retired. Approval slots are chronological and never reused.
-- A future trusted moderation transaction must lock the owner first, this photo second,
-- use Serializable, and retain retired metadata (only account deletion may cascade).
CREATE FUNCTION celebrity_private_photo_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE next_slot integer;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.moderation_status <> 'PENDING' OR NEW.approved_ordinal IS NOT NULL OR NEW.revoked_at IS NOT NULL THEN RAISE EXCEPTION 'Photo must enter moderation pending'; END IF;
    RETURN NEW;
  END IF;
  IF NEW.id IS DISTINCT FROM OLD.id OR NEW.owner_id IS DISTINCT FROM OLD.owner_id OR NEW.private_asset_id IS DISTINCT FROM OLD.private_asset_id OR NEW.consent_notice_version IS DISTINCT FROM OLD.consent_notice_version OR NEW.consent_granted_at IS DISTINCT FROM OLD.consent_granted_at OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN RAISE EXCEPTION 'Photo identity and consent are immutable'; END IF;
  IF OLD.revoked_at IS NOT NULL AND (NEW.revoked_at IS DISTINCT FROM OLD.revoked_at OR NEW.moderation_status IS DISTINCT FROM OLD.moderation_status) THEN RAISE EXCEPTION 'Revoked photo remains retired'; END IF;
  IF OLD.approved_ordinal IS NOT NULL THEN
    IF NEW.approved_ordinal IS DISTINCT FROM OLD.approved_ordinal OR NEW.tier IS DISTINCT FROM OLD.tier OR NEW.approved_at IS DISTINCT FROM OLD.approved_at THEN RAISE EXCEPTION 'Approved slot and tier are immutable'; END IF;
  ELSIF NEW.approved_ordinal IS NOT NULL THEN
    IF NEW.moderation_status <> 'APPROVED' OR NEW.revoked_at IS NOT NULL THEN RAISE EXCEPTION 'Only an active approved photo receives a slot'; END IF;
    PERFORM "id" FROM "users" WHERE "id" = NEW.owner_id FOR UPDATE;
    SELECT COALESCE(max("approved_ordinal"), 0) + 1 INTO next_slot FROM "celebrity_private_photos" WHERE "owner_id" = NEW.owner_id;
    IF NEW.approved_ordinal <> next_slot THEN RAISE EXCEPTION 'Photo approval slots must be sequential'; END IF;
  END IF;
  RETURN NEW;
END; $$;
CREATE TRIGGER "celebrity_private_photo_immutable_trigger" BEFORE INSERT OR UPDATE ON "celebrity_private_photos" FOR EACH ROW EXECUTE FUNCTION celebrity_private_photo_immutable();
-- An entitlement is one independently verified receipt, not a mutable balance or reusable key.
CREATE FUNCTION celebrity_photo_entitlement_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE eligible_photo boolean;
BEGIN
  IF TG_OP = 'INSERT' THEN
    SELECT ("moderation_status" = 'APPROVED' AND "tier" = 'PREMIUM' AND "revoked_at" IS NULL AND "approved_at" <= NEW.verified_at) INTO eligible_photo FROM "celebrity_private_photos" WHERE "id"=NEW.photo_id AND "owner_id"=NEW.owner_id FOR UPDATE;
    IF eligible_photo IS DISTINCT FROM true OR NEW.revoked_at IS NOT NULL THEN RAISE EXCEPTION 'Entitlement requires an active approved premium photo'; END IF;
    RETURN NEW;
  END IF;
  IF NEW.id IS DISTINCT FROM OLD.id OR NEW.photo_id IS DISTINCT FROM OLD.photo_id OR NEW.owner_id IS DISTINCT FROM OLD.owner_id OR NEW.viewer_id IS DISTINCT FROM OLD.viewer_id OR NEW.spend_reference IS DISTINCT FROM OLD.spend_reference OR NEW.credits_spent IS DISTINCT FROM OLD.credits_spent OR NEW.verified_at IS DISTINCT FROM OLD.verified_at OR (OLD.revoked_at IS NOT NULL AND NEW.revoked_at IS DISTINCT FROM OLD.revoked_at) THEN RAISE EXCEPTION 'Verified entitlement proof is immutable'; END IF;
  RETURN NEW;
END; $$;
CREATE TRIGGER "celebrity_photo_entitlement_immutable_trigger" BEFORE INSERT OR UPDATE ON "celebrity_photo_entitlements" FOR EACH ROW EXECUTE FUNCTION celebrity_photo_entitlement_immutable();
