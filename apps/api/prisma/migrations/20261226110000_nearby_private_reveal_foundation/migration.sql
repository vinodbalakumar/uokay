CREATE TABLE "nearby_reveal_consents" (
  "owner_id" UUID PRIMARY KEY REFERENCES "users"("id") ON DELETE CASCADE,
  "revision" INTEGER NOT NULL CHECK ("revision" > 0),
  "notice_version" VARCHAR(32) NOT NULL,
  "private_asset_id" UUID NOT NULL,
  "granted_at" TIMESTAMPTZ NOT NULL,
  "revoked_at" TIMESTAMPTZ
);
CREATE TABLE "nearby_reveal_cards" (
  "token_hash" CHAR(64) PRIMARY KEY,
  "owner_id" UUID NOT NULL REFERENCES "nearby_reveal_consents"("owner_id") ON DELETE CASCADE,
  "viewer_id" UUID NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "viewer_session_id" UUID NOT NULL,
  "consent_revision" INTEGER NOT NULL CHECK ("consent_revision" > 0),
  "match_scope" VARCHAR(8) NOT NULL CHECK ("match_scope" IN ('CITY','STATE')),
  "created_at" TIMESTAMPTZ NOT NULL,
  "expires_at" TIMESTAMPTZ NOT NULL,
  "revoked_at" TIMESTAMPTZ,
  CHECK ("owner_id" <> "viewer_id"),
  CHECK ("expires_at" > "created_at" AND "expires_at" <= "created_at" + INTERVAL '5 minutes')
);
CREATE INDEX "nearby_reveal_cards_viewer_id_viewer_session_id_expires_at_idx" ON "nearby_reveal_cards"("viewer_id","viewer_session_id","expires_at");
CREATE INDEX "nearby_reveal_cards_owner_id_consent_revision_idx" ON "nearby_reveal_cards"("owner_id","consent_revision");
CREATE TABLE "nearby_reveal_entitlements" (
  "id" UUID PRIMARY KEY,
  "owner_id" UUID NOT NULL REFERENCES "nearby_reveal_consents"("owner_id") ON DELETE CASCADE,
  "viewer_id" UUID NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "consent_revision" INTEGER NOT NULL CHECK ("consent_revision" > 0),
  "spend_reference" VARCHAR(200) NOT NULL UNIQUE,
  "credits_spent" INTEGER NOT NULL CHECK ("credits_spent" > 0),
  "verified_at" TIMESTAMPTZ NOT NULL,
  "expires_at" TIMESTAMPTZ NOT NULL,
  "revoked_at" TIMESTAMPTZ,
  CHECK ("owner_id" <> "viewer_id"),
  CHECK ("expires_at" > "verified_at")
);
CREATE INDEX "nearby_reveal_entitlements_viewer_owner_revision_expiry_idx" ON "nearby_reveal_entitlements"("viewer_id","owner_id","consent_revision","expires_at");
