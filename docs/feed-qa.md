# UOkay Feed • isolated QA backend

Feed belongs in a separate section of the UOkay middle tab alongside Nearby Friends. Preserve genuine discovery, personal audio/video pricing and voluntary gifts. No feed UI, seed content or activation ships here. Keep Feed hidden when unavailable.

## Local integration check

Use Node 24, the locked workspace dependencies and a fresh disposable PostgreSQL cluster bound to 127.0.0.1. Create an empty database named feed_qa. From apps/api set DATABASE_URL to its postgresql:// loopback URL (literal IPv4 address, no query), NODE_ENV=test and FEED_QA=synthetic. Never use shared databases. Run the following with the corresponding connection settings for psql.

1. Run pnpm exec prisma generate and pnpm exec prisma db push against that empty database.
2. Run psql -v ON_ERROR_STOP=1 -f scripts/feed-qa.sql followed by psql -v ON_ERROR_STOP=1 -f scripts/feed-qa-review.sql in that database. These are separate test fixtures outside Prisma migrations.
3. Run pnpm exec tsc then node scripts/feed-qa-http.mjs. It starts the compiled AppModule on ephemeral loopback, creates synthetic QA accounts, sessions and fixtures, and closes the app. Discard the disposable cluster afterwards.

## Client contract

All paths below follow /api/v1. Use the existing bearer session. Only active QA adults with DOB and age confirmation qualify. The author also needs a current approved creator application.

- GET /feed returns data with stories and posts from up to 100 recent visible items. Show free Stories first. Show FREE and PREMIUM cards below. Use the contracts FeedCard and FeedPage. No coordinates or public object URLs.
- POST /feed accepts exactly kind, rights and consent per FeedQaSubmission. Both attestations must be true. The server selects versioned, bounded PNG fixtures. No files, links, captions or creator material accepted.
- Show Premium Post and **Unlock for 5 UCoins (QA only)** before confirmation. Fetch GET /feed/{id}/preview for the separate teaser. POST /feed/{id}/unlock takes an empty object. Display the returned card and fetch GET /feed/{id}/full only when unlocked. Never persist media in client caches. Handle 404 by clearing stale media. A 400 on claim can indicate insufficient QA credits.
- POST /feed/{id}/report quarantines visible content for everyone. Existing user blocks work in either direction. Clear displayed media when blocked, reported, expired or signed out. Stories expire 24 hours after publication.

## Trusted test operations

Inspect feed_qa.posts for pending full_review and, when teaser is present, teaser_review. In the disposable DB call feed_qa.review(item_uuid, 'full' or 'teaser', verdict) separately. Only safe passes. Refuse nudity, sexual content, exploitation and any uncertain or other unsafe material. Use verdicts nudity, sexual, exploitation or other. Rejection is terminal. Inspect feed_qa.reports separately.

Synthetic opening credits live only in feed_qa.accounts. A viewer row lock serializes claims. The unique -5 journal entry grants access. Trusted feed_qa.refund(viewer_uuid, item_uuid) appends at most one +5 reversal, hides the item and prevents repurchase. Reports do not automatically refund. No DEMO_UCOINS, paid lots, creator proceeds, payments or payouts are involved.

## Release blockers

No production switch exists. Before any real launch obtain policy and payment approval, implement verified age and rights workflows, private media ingestion with type and size validation, metadata stripping, independent moderation and audit controls, report handling and refund policy, retention and deletion, pagination, payment accounting and approved UI. Synthetic generation verifies transport and access only. There is no real upload scanner or moderator portal. No device or store validation.
