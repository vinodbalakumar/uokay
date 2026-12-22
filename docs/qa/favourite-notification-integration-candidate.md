# Favourite availability notification integration candidate

## Scope and state

This local candidate is based on `fd63c976d47ef5daeb94d0d6a5fc6a11e952ec7f` and includes the verified favourite-availability feature (`31b14221a518abb9c16851277eec42cae57dd722`), its isolated HTTP/DB test commit (`2755e64c66bb0b6f296860ad47f6efb250fb9870`), the Android QA workflow fix (`81b2f9e8a216e2f48e7c577fdc484fb58adc3b2f`), and website deployment evidence (`e7030bd12984c195b1bd4e28558baecb396511c4`). It is a local QA candidate only.

The feature creates deduplicated, cooldown-limited in-app inbox records on a verified offline-to-available transition for active opted-in favourites. It does not send remote push. APNs, FCM, device-token registration, and native push deep links are not configured. The candidate changes no RTC provider/configuration and has not been deployed or migrated against a shared database.

Mobile source changes are limited to `apps/mobile/App.tsx`, `apps/mobile/src/NotificationsInbox.tsx`, and `apps/mobile/src/SessionsScreen.tsx`; its focused test is `apps/mobile/tests/favourite-online-notification.test.mjs`. Android QA workflow changes are under `scripts/qa/` only.

## Verification

- API-only Docker candidate build passed frozen pnpm 11.25.0 installation, Prisma Client 7.10.1 generation, and Nest compilation. Local image: `uokay-api-private-qa:candidate-a06fc60`, digest `sha256:357b6bc66038f3bb85eda062de72dbf18a8f39054b80d20b9bb2c54e4fab5703`.
- Eight focused API suites passed: notification service, presence transition, session takeover, auth guard, profile, safety, release-note controller, and auth service (50 tests total).
- Favourite-notification mobile routing test passed (1 test).
- Android QA workflow test passed (7 checks), including path/device scope, existing signed ARM64/x86_64 APK metadata and hash verification, wrong-ABI rejection, CMake recovery guard, and secret scan.
- The feature worker's recorded disposable PostgreSQL 18 run passed 21 synthetic authenticated HTTP checks and applied all 46 migrations to an empty disposable database. No live account or shared database was used.

## Not verified in this local pass

- Mobile TypeScript typecheck and a new native build were not run; the isolated API-only candidate does not include mobile dependencies. Existing recorded mobile suite limitations remain in `recents-favourites-verification.md`.
- No live migration, API deployment, external push, real call/media, or notification delivery while the app is backgrounded was attempted.
- Do not push or deploy this candidate until the separate RTC worker result is reconciled.

## Combined RTC integration handoff

The RTC hardening commit `b8ad86564104ea1096b4e21192cf6a9efe5e5874` was integrated locally as `229f1ab952cf772011766f1239db289acf0e8287`. The safety-service overlap preserves the transaction row lock used by favourite notifications and defers LiveKit room cleanup until after the database transaction commits. The blocked-call test fixture now models that lock.

- Combined focused API suites passed: 10 suites, 81 tests, covering RTC, calls, safety, notifications, presence, auth/session takeover, profile, and release notes.
- Focused mobile tests passed: 5 tests covering favourite notification routing and native media cleanup. A frozen-lockfile, offline pnpm install and mobile TypeScript check also completed in this isolated worktree.
- The candidate API image built successfully with the pinned Node 24, pnpm 11.25.0, and Prisma Client 7.10.1 toolchain. Image: `uokay-api-private-qa:candidate-rtc-229f1ab`; digest `sha256:3f47e67dc40c6eca1f017b117b8b44690e61f4b7e7a370e363101dfb0bf69c62`. The only source adjustment after this image build is a test-only mock correction; test files are excluded from the API image build context.
- The RTC worker's isolated evidence records 120 signaling checks, including strict LiveKit replay rejection. No new schema migration is required for RTC; the sole migration in this candidate remains the additive favourite-notification migration.
- `.env.example` retains `RTC_PROVIDER=local` and `LIVEKIT_CALL_ROOMS_EXPLICIT_ONLY=false`; runtime RTC provider/configuration was not changed. No live call, external push, APNs/FCM delivery, deployment, or shared database operation was attempted.

Remote `origin/develop` remains `fd63c976d47ef5daeb94d0d6a5fc6a11e952ec7f` as of this handoff. This is a local QA candidate; push and API rollout are still pending review and coordination of a combined Android/iOS build.

## Location privacy and timestamp integration

The opt-in location privacy and UTC hardening commit `67e5e566cf6577c6755f6881c5f8fe07577c80c6` was integrated as `2d5a219`. The `ProfileService` overlap was resolved to retain both the favourite availability transition recording and the location timestamp normalization/UTC transaction behavior. Location remains gated by explicit consent, verified proxy handling, and runtime configuration; this candidate does not enable GeoIP or add a schema migration.

- Regenerated Prisma Client 7.10.1 using only a loopback placeholder URL, then API and mobile TypeScript checks passed.
- Combined focused API run passed 12 suites / 97 tests (one existing test skipped), including location trust/privacy, profile, user, auth/session takeover, in-app notifications, RTC, calls, safety, presence, and auth guard.
- Combined mobile focused run passed 9 tests covering profile/location privacy settings, favourite notifications, and media cleanup.
- API Nest compilation (`pnpm --filter @uokay/api build`) passed.
- Isolated location worker evidence records 68 trusted/untrusted Phoenix/PostgreSQL/DB-IP synthetic HTTP checks. No live GeoIP provider or proxy trust was enabled.

Read-only live preflight: API health and both public release-note feeds returned 200; unauthenticated admin release-note access returned 401. Current API image was `7f49af...`; runtime `RTC_PROVIDER=local`. `LIVEKIT_CALL_ROOMS_EXPLICIT_ONLY` and `IP_GEOLOCATION_ENABLED` were unset, which the application defaults treat as false. The prior protected rollback artifact was present at the verified local recovery path. No production records were read or changed.

The candidate is ready for a fast-forward push and API-only development rollout. Before deployment, build the exact final image and confirm the existing additive notification migration is already applied or apply only that pending migration through the established operator workflow. Preserve the existing notes; publish a new backend-only note only after health and behavior checks confirm deployment. No native build, live location lookup, real call, remote push, SMS, or other service restart is included.

## Backend-only deployment note

A versioned data-only migration publishes one `Backend`/`API-06d8dcd` note to each platform feed after the API health checks. It uses a transaction advisory lock, the actual publication-time clock, fixed reviewed content, and refuses non-identical conflicts without overwriting earlier entries. The migration does not change application schema or authentication.

The exact migration was tested on disposable PostgreSQL 18: first run created two rows, a repeated run kept two rows, and a deliberately modified synthetic row caused a conflict refusal while leaving the row count unchanged. No live note rows were modified during that test.

## Development API rollout evidence

- Final application image revision: `06d8dcdb2f97025c269ed992dc7b38483f0e0ecf`; digest `sha256:f8bb7de6fc04071432b2015c571ab229f33586d5789068e11b886c168694da3d`. API container started at `2026-12-22T09:13:51.191Z` (`2026-12-22 02:13:51.191 MST`, America/Phoenix). Only the API service was recreated; gateway, website, admin, LiveKit, and Valkey remained running.
- Prisma applied only `20261222130000_favourite_online_notifications` through `migrate deploy`. The reviewed data-only release-note migration `20261222140000_publish_backend_notification_privacy_release_notes` was applied through the previously rehearsed `db execute` then `migrate resolve --applied` workflow. A post-rollout Prisma status found 48 migrations and no pending migration.
- Public `/health` returned 200 with PostgreSQL ready. `/api/v1/auth/session/switch/capabilities` returned 200 with protocol 1. Unauthenticated `/api/v1/admin/release-notes` returned 401.
- Both public platform feeds returned 200 and contain one `Backend` note for `API-06d8dcd` at `2026-12-22T09:22:03.808Z`. Existing `API-700fde4`, `API-7f49af2`, and `API-4ff2bc3` entries remain present. The note states that automatic IP detection, remote push, and real media calls remain disabled; no new mobile build was included.
- Runtime `RTC_PROVIDER=local`; `LIVEKIT_CALL_ROOMS_EXPLICIT_ONLY` and `IP_GEOLOCATION_ENABLED` remain unset and therefore false under application defaults. No real login, OTP, user-row access, user-account mutation, SMS, call, or location lookup was performed.
- The previously verified protected rollback artifact remained present at `%LOCALAPPDATA%\UOkayRecovery\notes.vhdx`; no new backup was taken in this rollout.

The final source push after this record contains no further mobile changes; the last mobile source changes are those already described above. Root can build both platforms from the final `origin/develop` SHA.
