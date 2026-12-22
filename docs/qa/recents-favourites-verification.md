# Recents and Favourites verification

This checklist records the evidence required before the Recents and Favourites module can be called production ready. A checked item must have a test result or captured device evidence linked below; implementation alone is not verification.

## Automated checks

| Area | Verification | Evidence |
| --- | --- | --- |
| API contracts | Authenticated history paging, favourites list/add/remove, report, block/unblock and notification preference routes; reject unauthenticated, invalid, cross-user and blocked-pair requests | Focused API service suites pass; favourite notification paths passed synthetic authenticated HTTP tests on an isolated DB |
| Database | Additive migration applies against an isolated PostgreSQL database with existing records preserved; favourite uniqueness and ownership enforced | Pass: all 46 migrations deployed to empty ephemeral PostgreSQL 18; latest migration adds an enum value, nullable columns, FK and indexes only |
| Call history | Stable pagination preserves distinct sessions for repeated counterpart; local day grouping and order; duration is null until a connected call ends and then equals connected-to-ended time | Mobile model/cache tests pass; API focused tests pass |
| Presence/call controls | Derive online and availability from current server state, both users' call preferences, blocks, active calls and presence privacy; fail closed when unavailable | Call eligibility service tests pass; native device calling is unverified |
| Favourites | Add/remove reconciliation, persistence, no duplicate relation, notification preference defaults off | API uniqueness and service tests pass; mobile handles duplicate add/removal responses and re-reads canonical list |
| Favourite availability feed | Atomic server-observed offline-to-available edge; active/visible/not-busy target; opted-in owners; block exclusion; 30-minute cooldown; unique event key | Pass: 21 synthetic authenticated HTTP checks against compiled API + isolated PostgreSQL, plus notification service, heartbeat guard, profile, auth and transition policy suites |
| In-app notification navigation | Favourite availability item opens Favourites and marks unread item read | Pass: mobile notification routing test |
| Native push | OS permission, APNs/FCM send and platform deep link | Not implemented or verified: no provider or device-token infrastructure exists. The HTTP feed item kind is `FAVOURITE_AVAILABLE`; existing mobile routing test confirms it opens Favourites. |
| Safety | Report persists for admin review; repeated taps cannot submit duplicate reports; blocking denies calls both ways, removes favourites and prevents future alerts | Pending API/mobile tests |
| Navigation and accessibility | Recents/Favourites tabs retain the navigation stack; menu closes on outside press and Android back; touch targets, labels, font scaling and safe areas work | Pending mobile tests/device evidence |
| Regression | Existing mobile, API, shared contracts and admin tests continue to pass | Mobile full suite has two pre-existing failures below; complete API suite was not rerun after final eligibility updates |

## Local verification commands

Run from the repository root after the feature is integrated:

```powershell
pnpm --filter @uokay/api db:generate
pnpm --filter @uokay/api typecheck
pnpm --filter @uokay/api test
pnpm --filter @uokay/api build
pnpm --filter @uokay/mobile test
pnpm --filter @uokay/mobile typecheck
pnpm --filter @uokay/contracts typecheck
```

Run database integration checks only when `DATABASE_URL` points to a dedicated disposable QA database. Do not use a shared or live database and do not run destructive reset commands. The checked-in Compose configuration starts Valkey and LiveKit; it does not provision PostgreSQL. The API's `test:integration` script starts the local smoke flow and should not be run until its configured database is verified to be isolated.

The favourite notification runner also refuses databases outside loopback or names not starting with `uokay_favourite_notification_it_`. It expects a built API (`pnpm --filter @uokay/api build`), starts the compiled API on a temporary local port, creates only synthetic fixtures, and cleans those records when done. It verifies the durable in-app feed only; it never sends remote push notifications.

## Results from the isolated feature worktree

| Check | Result |
| --- | --- |
| Mobile sessions and cache model tests | Pass: 10 tests, including calendar grouping/DST, duplicate call preservation, availability gates, duration formatting, menu bounds and offline cache privacy/limits; notification routing adds 1 passing test. |
| Mobile typecheck | Pass. |
| API focused suites (notifications, presence transition, auth guard, session takeover, profile, safety) | Pass: 6 suites, 36 tests. |
| API, mobile and contracts typecheck | Pass. |
| Changed API source/spec lint | Pass. Full API lint still reports baseline `no-explicit-any` errors in `auth-session-takeover.spec.ts` and unused `_input` parameters in `auth.service.spec.ts`. |
| Prisma schema validation and client generation | Pass with an inert local URL; no database connection or migration was performed. |
| Full API suite | Earlier baseline run: 27/28 suites and 183/184 tests passed. The single failure is `discovery.service.spec.ts`; the discovery service and spec are unchanged from `origin/develop`. After the eligibility update, the full suite was not rerun. |
| Full mobile suite | Feature tests pass, but two existing checks fail: the mobile-only boundary test finds the baseline `installation-identity-platform.web.ts`, and the theme test finds baseline literal colors in unrelated portions of `App.tsx`. |
| Database integration | Pass: ephemeral `postgres:18-alpine`, loopback-only, all 46 migrations. A compiled local API and synthetic bearer sessions exercised 21 assertions: offline-to-online insert, online no-op, explicit duplicate-key suppression, cooldown/reconnect, opt-out, owner-only visibility, both block directions, busy active-call, DND/hidden and offline/unavailable suppression. Fixture records and container were removed after the run. |
| Android/iOS builds, real-device calls, APNs/FCM delivery and device screenshots | Not run or verified. No Android SDK/ADB, Apple toolchain or push provider is configured in this Windows environment. |

The full-suite failures are recorded rather than fixed here because they are in unchanged baseline discovery and mobile boundary/theme checks outside this module. The failing discovery test expects a stale-presence predicate that the unchanged service does not include. The mobile boundary failure reflects a platform file already present on `origin/develop`; matching literal colors in `App.tsx` also predate this module work.

## Device evidence still required

Capture real screenshots for Recents, the row menu, Favourites and notification settings, report and block confirmation/result states, plus a compact phone and tablet/iPad layout. Exercise Android 10+ and iOS 17+ with accessibility font scaling, portrait, supported landscape and long usernames/history. Record OS/build/device and app commit with each screenshot.

Real audio/video initiation and push delivery must be reported separately from UI/API tests. The baseline API documentation describes `RTC_PROVIDER=local` as signaling-only simulation and has no push delivery provider. A local LiveKit setup may establish an API/media path but does not prove calls on both physical platforms. Native device calling and APNs/FCM delivery remain unverified; in-app Favourites routing is unit tested but has not been exercised on a device.

## Workflow availability

No AIDLC instructions or workflow were found in the `origin/develop` checkout during inspection. The repository also has no mobile end-to-end runner or device automation setup in its package scripts; mobile tests are Node's built-in test runner over `.test.mjs` files. API tests use Jest, and `test:integration` is a local smoke script, not a mobile end-to-end test. This work therefore follows the repository guidance in `AGENTS.md`: isolate the feature, preserve existing functionality, use additive migrations, use local adapters only when clearly labelled, and avoid production deployment or real customer data.
