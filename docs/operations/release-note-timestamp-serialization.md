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
