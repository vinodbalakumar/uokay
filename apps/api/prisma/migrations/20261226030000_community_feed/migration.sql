-- Additive real community feed. No seed posts; no synthetic QA schema changes.
CREATE TABLE "community_moments" (
  "id" UUID NOT NULL,
  "author_id" UUID NOT NULL,
  "kind" VARCHAR(8) NOT NULL,
  "body" VARCHAR(1000) NOT NULL,
  "status" VARCHAR(12) NOT NULL DEFAULT 'PENDING',
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "published_at" TIMESTAMPTZ(3),
  "expires_at" TIMESTAMPTZ(3),
  CONSTRAINT "community_moments_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "community_moments_author_fkey" FOREIGN KEY ("author_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "community_moments_kind_check" CHECK ("kind" IN ('STORY','POST')),
  CONSTRAINT "community_moments_status_check" CHECK ("status" IN ('PENDING','APPROVED','REJECTED','REMOVED')),
  CONSTRAINT "community_moments_body_check" CHECK (length(btrim("body")) BETWEEN 1 AND 1000),
  CONSTRAINT "community_moments_published_check" CHECK ("status" <> 'APPROVED' OR ("published_at" IS NOT NULL AND ("kind" = 'POST' OR ("expires_at" IS NOT NULL AND "expires_at" > "published_at"))))
);
CREATE INDEX "community_moments_author_created_idx" ON "community_moments"("author_id", "created_at" DESC);
CREATE INDEX "community_moments_feed_idx" ON "community_moments"("status", "kind", "published_at" DESC, "id" DESC);
CREATE TABLE "community_moment_likes" (
  "moment_id" UUID NOT NULL,
  "user_id" UUID NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "community_moment_likes_pkey" PRIMARY KEY ("moment_id", "user_id"),
  CONSTRAINT "community_moment_likes_moment_fkey" FOREIGN KEY ("moment_id") REFERENCES "community_moments"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "community_moment_likes_user_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "community_moment_likes_user_idx" ON "community_moment_likes"("user_id");
CREATE TABLE "community_moment_reports" (
  "moment_id" UUID NOT NULL,
  "user_id" UUID NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "community_moment_reports_pkey" PRIMARY KEY ("moment_id", "user_id"),
  CONSTRAINT "community_moment_reports_moment_fkey" FOREIGN KEY ("moment_id") REFERENCES "community_moments"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "community_moment_reports_user_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "community_moment_reports_user_idx" ON "community_moment_reports"("user_id");

-- One policy shared by feed reads, likes, and reporting. Eligibility and
-- two-way blocking are checked on every operation, not just at creation.
CREATE FUNCTION community_feed_eligible(account UUID) RETURNS BOOLEAN
LANGUAGE SQL STABLE SECURITY INVOKER AS $$
  SELECT EXISTS (
    SELECT 1 FROM "users" u WHERE u."id" = account AND u."status" = 'ACTIVE'
    AND NOT u."isDevelopmentSeed" AND u."onboardingCompleted"
    AND u."dateOfBirth" <= (CURRENT_DATE - INTERVAL '18 years')::date
    AND u."ageSelfConfirmedAt" IS NOT NULL
    AND u."acceptedTermsAt" IS NOT NULL AND u."acceptedPrivacyAt" IS NOT NULL
  );
$$;
CREATE FUNCTION community_feed_visible(viewer UUID)
RETURNS SETOF "community_moments" LANGUAGE SQL STABLE SECURITY INVOKER AS $$
  SELECT p.* FROM "community_moments" p
  WHERE community_feed_eligible(viewer) AND community_feed_eligible(p."author_id")
    AND p."status" = 'APPROVED' AND p."published_at" <= CURRENT_TIMESTAMP
    AND (p."kind" = 'POST' OR p."expires_at" > CURRENT_TIMESTAMP)
    AND (p."author_id" = viewer OR EXISTS (
      SELECT 1 FROM "creator_follows" f WHERE f."followerId" = viewer AND f."creatorId" = p."author_id"
    ))
    AND NOT EXISTS (SELECT 1 FROM "user_blocks" b
      WHERE (b."blockerId" = viewer AND b."blockedId" = p."author_id")
         OR (b."blockedId" = viewer AND b."blockerId" = p."author_id"))
    AND NOT EXISTS (SELECT 1 FROM "community_moment_reports" r WHERE r."moment_id" = p."id" AND r."user_id" = viewer);
$$;
