-- Disposable test database only. No production migration or wallet dependencies.
DO $$ BEGIN
 IF current_database() <> 'feed_qa' THEN RAISE EXCEPTION 'Requires feed_qa'; END IF;
END $$;
CREATE SCHEMA feed_qa;
REVOKE ALL ON SCHEMA feed_qa FROM PUBLIC;

CREATE VIEW feed_qa.adults AS
 SELECT u.id, EXISTS (SELECT FROM creator_applications c
   WHERE c."userId"=u.id AND c.status='APPROVED') AS creator
 FROM users u WHERE qa_test_account AND status='ACTIVE'
 AND "ageSelfConfirmedAt" IS NOT NULL
 AND "dateOfBirth" <= (now() AT TIME ZONE 'UTC')::date - interval '18 years';

-- Media is a closed catalog of immutable synthetic asset IDs, never URLs.
CREATE TABLE feed_qa.posts (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 author uuid NOT NULL REFERENCES users(id),
 kind text NOT NULL CHECK(kind IN ('FREE','PREMIUM','STORY')),
 rights boolean NOT NULL CHECK(rights),
 consent boolean NOT NULL CHECK(consent),
 submitted timestamptz NOT NULL DEFAULT now(),
 full_asset text NOT NULL CHECK(full_asset='qa-sunset-v1'),
 teaser text CHECK(teaser='qa-preview-v1'),
 CHECK((kind='PREMIUM')=(teaser IS NOT NULL)),
 full_review text NOT NULL DEFAULT 'pending' CHECK(full_review IN ('pending','safe','rejected')),
 teaser_review text NOT NULL DEFAULT 'pending' CHECK(teaser_review IN ('pending','safe','rejected')),
 published timestamptz,
 CHECK(published IS NULL OR (full_review='safe' AND (kind<>'PREMIUM' OR teaser_review='safe')))
);
CREATE TABLE feed_qa.reports (
 post uuid REFERENCES feed_qa.posts, reporter uuid REFERENCES users,
 reported timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(post, reporter)
);
CREATE TABLE feed_qa.accounts (
 viewer uuid PRIMARY KEY REFERENCES users, opening integer NOT NULL CHECK(opening>=0)
);
-- Append-only test journal. Debit is also the entitlement. Refund is terminal.
CREATE TABLE feed_qa.entries (
 viewer uuid REFERENCES feed_qa.accounts, post uuid REFERENCES feed_qa.posts,
 amount integer CHECK(amount IN (-5,5)), created timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(viewer,post,amount)
);
CREATE FUNCTION feed_qa.refund(buyer uuid, item uuid) RETURNS void LANGUAGE sql AS $$
 INSERT INTO feed_qa.entries(viewer,post,amount)
 SELECT viewer,post,5 FROM feed_qa.entries WHERE viewer=buyer AND post=item AND amount=-5
 ON CONFLICT DO NOTHING
$$;
CREATE FUNCTION feed_qa.visible(buyer uuid)
 RETURNS TABLE(id uuid,"creatorId" uuid,kind text,"priceUCoins" integer,locked boolean)
 LANGUAGE sql STABLE AS $$
 SELECT p.id,p.author,p.kind,CASE WHEN p.kind='PREMIUM' THEN 5 ELSE 0 END,
   p.kind='PREMIUM' AND p.author<>buyer AND NOT EXISTS
     (SELECT FROM feed_qa.entries e WHERE e.viewer=buyer AND e.post=p.id AND e.amount=-5)
 FROM feed_qa.posts p JOIN feed_qa.adults a ON a.id=p.author AND a.creator
 JOIN feed_qa.adults v ON v.id=buyer
 WHERE p.published<=now() AND (p.kind<>'STORY' OR p.published+interval '24 hours'>now())
 AND NOT EXISTS (SELECT FROM feed_qa.entries e WHERE e.viewer=buyer AND e.post=p.id AND e.amount=5)
 AND NOT EXISTS (SELECT FROM feed_qa.reports r WHERE r.post=p.id)
 AND NOT EXISTS (SELECT FROM user_blocks b WHERE
   (b."blockerId"=buyer AND b."blockedId"=p.author) OR
   (b."blockedId"=buyer AND b."blockerId"=p.author))
 ORDER BY p.published DESC,p.id
$$;
