# Release note timestamp serialization

## Root cause

PostgreSQL stores `ReleaseNote.releasedAt` as `TIMESTAMPTZ(3)`. The stored instant is correct, but Prisma 7.10.1's PostgreSQL adapter decoded a result using the database session's `America/Phoenix` wall time as if it were UTC. For example, the database held `2026-12-22 00:10:35.455-07`, which is `2026-12-22T07:10:35.455Z`; the API serialized the JavaScript `Date` as `2026-12-22T00:10:35.455Z`.

Changing the database or process timezone would affect unrelated `DateTime` fields. The list endpoints instead read epoch milliseconds with `EXTRACT(EPOCH ...)` and build the response's UTC ISO string from that number. The stored timestamps and migration history remain untouched.

## Verification

- A disposable PostgreSQL 18 instance configured with `TimeZone=America/Phoenix` reproduced the adapter discrepancy. The raw epoch remained `1797923435455`, while Prisma's decoded `Date` was seven hours earlier when serialized.
- The focused controller regression sets `TZ=America/Phoenix` and expects the exact UTC ISO timestamp from epoch milliseconds. The admin list also serializes its three returned timestamp fields from epoch values.
- No live endpoint, account, database, or container was changed for this fix.

## Safe rollout plan

The change is API-only and requires no schema migration. Coordinate its source push with the in-flight Android automation commit. Build from the reviewed commit, then deploy only the API service using the existing development Compose overlay and no dependency restarts. Verify `/health`, the session-switch capability, and both public feeds' raw `releasedAt` values against their exact stored instants; verify unauthenticated admin access remains denied. Roll back only the API image if these checks fail. Do not include the timestamp fix in a mobile build until the corresponding source commit is agreed.

## Owner QA credential retrieval

The one configured credential is stored in the ACL-restricted local file under `%LOCALAPPDATA%\UOkayQA\Otp\qa-credential.json`. The owner can run `Show-UOkay-QACode.ps1` from that same directory to display the code in a local dialog. The code is not recorded in this document. Synthetic login verification is possible with the existing disposable QA fixture and generated credential; it does not require a live-account login.

## Auth and Phoenix-time regression evidence

The deployed API image `uokay-api-private-qa:7f49af22642c3140675bf21c4a2bd1d963e8a363` was exercised only against a disposable PostgreSQL 18 database with `TimeZone=America/Phoenix` and a synthetic QA user/credential. All 44 migrations applied to that disposable database. The HTTP flow passed OTP request/verify, same-session refresh rotation, logout followed by refresh denial, a second-device confirmation, denial of the replaced session's refresh, and rejection of a replayed switch confirmation (`SESSION_SWITCH_INVALID`). The OTP request response contained no code. No public account, SMS, live database, or live service was used.

OTP and switch challenge expiries, session revocation timestamps, `User.lastSeenAt`, and call timestamps use PostgreSQL `timestamp(3) without time zone` in this schema. The 5-minute OTP challenge had the expected remaining lifetime after the HTTP sequence, and `lastSeenAt` age matched elapsed wall-clock time in the fixture. Persistent refresh sessions use `expiresAt = NULL`; refresh tokens rotate and are revoked by logout or confirmed takeover. Access tokens remain 15-minute tokens. These auth/presence values did not show the seven-hour shift seen on `timestamptz` release-note fields.

One prior test harness stopped after the old-session refresh returned HTTP 401 because it expected the error code at the wrong JSON level. A corrected focused check confirmed both HTTP 401 and `SESSION_SWITCH_INVALID` on replay. A real two-user call was not exercised; its duration is computed from the difference between application-written `startedAt` and `endedAt` values, so this run does not claim call delivery or media validation.

## Development deployment record

- `origin/develop` integration: `700fde4b60eb05fb371e524da8dc65fce2af69cd` (timestamp fix, QA workflow/docs, and website source/docs). The separate data-only release-note migration is `b9295264dc0a369afd52daffb981b662713dca4b`.
- API image: `uokay-api-private-qa:700fde4b60eb05fb371e524da8dc65fce2af69cd`, image digest `sha256:841c4d756d611171be50dcf91fef661c24485cd27b9c57ac1a5af4e362ef6d85`. The API container started at `2026-12-22T08:01:02.133Z`; only the API service was recreated. The previous image remains tagged `uokay-api-private-qa:rollback-before-700fde4`.
- Data-only migration `20261222120000_publish_timestamp_fix_backend_notes` has checksum `e96259784a709dd7ba0354d8b2b9979d006148648fc561fe3815dc12c62907f4`. Its two public entries use `Backend` / `API-700fde4`, with `releasedAt` `2026-12-22T08:01:02.133Z`. Database epoch values confirm both rows share this release instant; `publishedAt` was set to the actual insertion time.
- Both public feeds return the exact backend-only text and retain the earlier `API-7f49af2` and `API-4ff2bc3` entries. `/health` and session-switch capability return 200; unauthenticated admin release-note access remains 401. No mobile app source, login configuration, other service, or user account was changed. The website source was pushed but not deployed.

## Integrated API deployment (2026-12-22)

- Deployed source: `0ce17d162a2fc4fb20b4fc29b8004b9f927f232f` (`origin/develop` at deployment). API image: `uokay-api-private-qa:0ce17d1`, image ID `sha256:c62649a58a8e5dfc76008099bd07e9c7758d401fcab1eddbfddac58e2fc35918`.
- API container started at `2026-12-23T03:48:48.446Z` (`2026-12-22 20:48:48.446 -07:00`, Phoenix). The prior API rollback image remains `uokay-api-private-qa:c762bdd` (`sha256:ea178bae0df7afb4dc0d3caa4996d5453cfe0694a80c5387338285326ae9edbf`). No schema or migration changes were present, and no migration ran against the live database.
- Pre-deployment checks: API typecheck passed; 13 focused Jest suites passed (100 passed, one skipped); all 48 current migrations applied to disposable PostgreSQL 18. Synthetic HTTP spin smoke returned 200 for claim and replay, confirmed idempotent replay, a deterministic zero-credit claim with zero ledger rows, and `Cache-Control: no-store`; the disposable test user and containers were removed.
- Post-deployment checks: API health 200; `/admin/` and both referenced JS/CSS assets 200; iOS and Android public release-note feeds 200 (four entries each). Unauthenticated QA target, admin password-change, and Spin endpoints returned 401. GeoIP remained disabled, admin bootstrap inputs remained empty, and the QA credentials bind remained read-only.
- The Admin container remains `uokay-local-admin:251d0f4`; the gateway image and start time are unchanged. No emulator, account, credential, gateway, or other service was changed.
