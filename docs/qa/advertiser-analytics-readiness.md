# Advertiser campaign and video analytics: private QA foundation

## Scope and safety

The owner requested UOkay-hosted advertisements attributed to each business
client with unique viewers, total views, full completions, drop-offs and
verified-view billing. This vertical slice implements private development
reporting around the existing approved Spin video pipeline, **not production
advertising**. No real advertiser, contract, bill, invoice, third-party data,
new media upload, provider integration, or public clip delivery was created.
The existing owner-supplied file retains its current exact hash/size, private
allowlist and authenticated range checks. It is never advertised as a real
client's asset. No historical counts are guessed or backfilled.

## Enablement and operator interface

1. In an isolated development database only, apply additive migration
   `20261223203000_qa_advertiser_analytics` using the ordinary migration process.
   It creates empty tables, not data. Never run it as a production rollout
   without review.
2. Default is disabled. Only `NODE_ENV=development` and both explicit switches
   `QA_SPIN_SIMULATION_ENABLED=true` and
   `QA_SPIN_AD_ANALYTICS_ENABLED=true` permit receipt collection/reporting.
   Keep the existing separate protected QA file configuration unchanged.
3. Sign into the Admin console as an authorized ADMIN. Open **Advertiser
   analytics** under Monetization. Moderators, support and user tokens do not
   have access. Disabled environments display a disabled notice, not invented
   zero activity.
4. Explicitly select **Register internal QA fixture**. It registers a fixed,
   truthful internal advertiser/campaign/creative identity for the already
   approved private video, without creating playback events. The action is
   idempotent and auditable. Nothing registers itself on startup.
5. A new mobile QA build appends the exact server-issued playback attempt ID to
   its authenticated media URL. Existing builds can still play the approved
   video but are not counted as media-requested attributions unless they send
   that ID. QA rewards and advertiser counts remain separate.
6. Run only authorized, eligible private QA sessions and refresh the report.
   There are no live charges, payments or payouts.

Endpoints:

| Method | Route | Access / purpose |
|---|---|---|
| GET | /api/v1/admin/advertiser-analytics?page=1&limit=20 | ADMIN; aggregate paginated lifetime QA creative records, private no-store |
| POST | /api/v1/admin/advertiser-analytics/register-internal-qa | ADMIN + both development gates; explicit internal metadata fixture (no uploads or views) |
| POST | /api/v1/spin/qa/video/start | Existing QA authenticated/allowlisted start; creates one attribution if fixture and gates are present |
| GET | /api/v1/spin/qa/video?attemptId=<opaque server UUID> | Existing authenticated exact approved media; validates successful range selection and binds first request to own unexpired attempt |
| POST | /api/v1/spin/qa/video/complete or cancel | Existing authenticated, capped, idempotent QA ledger/expiry; no separate advertiser reward or billing action |

## Data dictionary

| Table | Key fields | Constraints and intent |
|---|---|---|
| qa_advertisers | id UUID, code VARCHAR(80), display_name VARCHAR(120), created_at | Unique internal QA identity; no client contact data |
| qa_ad_campaigns | id, advertiser_id FK, code, display_name, created_at | Restrict parent deletion; unique immutable code |
| qa_ad_creatives | id, campaign_id FK, code, display_name, asset_sha256 CHAR(64), asset_bytes INT, qa_elapsed_threshold_ms INT, created_at | Unique code and asset hash; positive length/threshold; pins approved file identity |
| qa_ad_playbacks | attempt_id FK and PK, creative_id FK, started_at, media_requested_at | One attribution per server attempt; first owner-bound valid media request only; account deletion cascades through existing grant |
| Existing spin_ad_grants | id, user_id, expires_at, idempotency_key | Existing authenticated start, expiry and explicit cancellation |
| Existing qa_spin_operations | user_id, idempotency_key, kind, detail, created_at | Existing unique PRIVATE_VIDEO_COMPLETED client-completion receipt; no secondary accounting or reward |

Only opaque creative/campaign identity and aggregate counts leave the API;
viewer IDs are used internally to count distinct accounts and are never
returned. No contact information, location, IP address, device identifier,
personal profile or behavioral log is included in the report. No secret,
protected file location, or clip bytes are returned by the analytics API.

## Report definitions (per creative; lifetime, QA only)

- **Attempts:** server-issued and attributed playback attempts (one per ID).
- **Media views:** unique attempts with at least one valid, authenticated media
  request against the exact attempt, not each HTTP range, retry or player
  event. A request does not prove a human watched the video.
- **Unique viewers:** distinct authenticated QA user IDs with a counted media
  request (not the sum across multiple creatives).
- **Client completions:** media-requested attempts with one matching existing
  client-reported completion receipt from the QA ledger. This is not
  independently verified video attention or viewability.
- **Time-qualified QA:** client completion at least 160 seconds after first
  eligible media request for this approximately 165-second approved QA file.
  Server clock duration is one sanity signal, not proof of uninterrupted playback.
- **Dropped/expired:** media-requested attempts without completion, whose grant
  was cancelled or expired. Abandonment without cancel is counted after expiry.
- **Pending:** media-requested and still-open incomplete attempts.
- **No media:** attributed attempts with no eligible media request, separated
  from dropped/expired media attempts.
- **Completion without media:** anomaly counter; excluded from the reported
  media-view completions. Never counted as a billable view.
- **Verified billable:** always zero. No independent verification means no
  advertiser invoices or transfer. No user can turn QA events into money.

A report stores no fictional events, and retries don't increment counts.
The fixed approved internal fixture is the only supported creative for the
current QA playback endpoint. Client contracts, client portal accounts,
commercial upload and malware/content-rights checks, creative scheduling,
consented analytics/retention, anti-fraud/attention verification, immutable
billable event ledger, price/tax rules and verified advertiser reporting are
future production gates. A commercial deployment requires explicit approval,
independent verification and actual device end-to-end tests.

## Verification

- Focused API: 3 suites passed; 12 passed, one existing exact clip file test
  skipped because this workstream intentionally did not access the private file.
- Disposable, no-network, resource-capped PostgreSQL 18 fixture applied the
  actual migration and extracted real analytics SQL with synthetic test-only
  IDs. Five attempts, including duplicate attribution and media retries:
  four media-requested attempts, three unique viewers, two completion signals,
  one elapsed-qualified, one dropped/expired, one pending, one with no media
  and one completion-without-media anomaly. Wrong-owner media was ignored;
  deletion cascade passed. Temporary container removed. No live DB touched.
- Prisma schema validate passed; Admin role navigation and report rendering tests 12/12; Admin TypeScript check passed. Targeted analytics API TypeScript check with an isolated regenerated Prisma client passed; updated mobile TSX transpiles with zero diagnostics. Full API typecheck was not verified: the existing dependency setup and isolated generated-client mapping produce diagnostics in four untouched files (auth/calls/release-notes error narrowing and missing maxmind types), so a full fresh dependency/client check is still required.
- Reproduce the SQL fixture by generating SQL with `python apps/api/scripts/qa-ad-analytics-disposable-fixture.py` and running it only against a new empty disposable PostgreSQL database with stop-on-error. It aborts if any public tables already exist and rolls back its synthetic fixture. Do not run it against the UOkay development/production database.
- Device rendering, real media attributed end to end, and advertiser UX
  verification require a fresh QA API migration/deployment and new Android/iOS
  builds. These have not been deployed or tested here.
