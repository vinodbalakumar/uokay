# Spin & Win — wheel and verified rewarded ad lifecycle

## Current behavior and root cause

The prior Spin screen mounted its primary wheel only while `status.eligible` was true. Every successful daily claim flips eligibility to false immediately. That removed the active wheel before the animation could start or complete; the result fallback timer then jumped to the reward screen. The new screen keeps the same wheel mounted through claim, exact outcome animation, and result modal. Stale receipts are cleared at the start of each new/recovered claim. The Home banner remains unchanged.

The wheel uses equal visible SVG segments, a metallic gold rim, fixed golden pointer and stationary original logo. Segment target rotation is calculated from the server-supplied reward ID, independently of probability. Actual backend odds are shown in Prizes & Rules; changing the visualization never changes any reward, weight, price, or free cooldown. A native-driven 4.6-second spin moves forward through five full revolutions plus the target offset, or stops immediately when reduced motion is enabled. Result modal includes a spring/coin celebration only for positive rewards, calm Better Luck Next Time for zero, actual balance and Next Spin if available. Device screenshots and performance remain pending.

## Demo-only secure ad lifecycle

The existing applied migration `20261218160000_spin_rewarded_ad_grants` already created the claim source enum and grant table, but the current Prisma schema did not map them. The abandoned historical demo-completion endpoint accepted a client idempotency key as proof of watching an ad. It must not be restored. Map the existing schema and apply the new additive `20261223060000_verified_spin_ad_grants` migration only after review/isolated verification; existing rows remain, but unverified legacy rows are never eligible.

This increment prepares Google AdMob's server-side verification (SSV) path. It DOES NOT add or initialize a native ad SDK, change any live app/provider configuration, advertise production inventory, or enable paid/chance-based purchases. Actual ad video/playable playback is not available until an approved compatible native SDK is integrated, the consent flow reviewed, and a new Android/iOS binary built. No fake playback or client-side success is credited.

- Free cooldown and free rewards stay unchanged. A verified ad earns one demo spin independently of the free spin. Ten verified ad views are allowed in a rolling 24 hours (server clock), superseding the former proposed 9 ad + 1 free cap. Verified unused grants are available for the same rolling 24 hours from verification.
- `POST /api/v1/spin/ad/start` is authenticated; request platform and an idempotency key. It creates a server-generated opaque attempt UUID, one pending at a time, 15-minute expiry and throttle of 30 starts/hour. It returns only Google's documented private-QA rewarded test ad unit ID and the non-identifying customData/expiry.
- `POST /api/v1/spin/ad/cancel` is authenticated and owner scoped; an interrupted/skipped/failed ad can cancel its own unverified pending attempt. It never cancels an already verified reward.
- `GET /api/v1/spin/ad/admob-ssv` is a provider callback, available only when operator explicitly enables `SPIN_ADMOB_QA_ENABLED=true` outside production. Endpoint validates Google's ECDSA signature with fixed gstatic public-key endpoint, one-hour bounded key cache, rotation refresh on unfamiliar key IDs, exact ordered query with final signature/key_id and Tink's one percent-decode semantics. Encoded delimiters, duplicate fields, unknown keys, invalid signature, wrong ad unit, wrong/expired nonce, invalid timestamps and duplicate event IDs fail closed. A user token is not accepted as proof of callback. The nonce maps to the active owner server-side; do not pass phone, name or actual user ID as AdMob customData. Never trust client elapsed time, ad earned callback, or display result for monetary/reward integrity.
- Valid callbacks lock the user's row, count current verified views and mark the corresponding grant verified atomically. Repeat event/attempt is idempotent; event ID is globally unique. Declared reward amount from provider never controls UCoins; one verified event means one entitled spin.
- `POST /api/v1/spin/claim` accepts the optional source `REWARDED_AD`. It consumes a verified unexpired unused grant under the user lock and creates exactly one server-random claim and ledger credit in the same transaction. Retrying identical claim key returns the original receipt; zero credits still consume one grant. Historical unverified demo grants are excluded. Source is visible in spin and admin claim history. Existing clients omitting source continue daily-free behavior.
- `GET /api/v1/spin` returns optional `rewardedAd` status with availability, daily limit, verified views remaining, verified earned spins available and next slot reset. Existing clients ignore these fields. New client uses a distinct ad claim-key prefix so persisted recovery cannot turn an ad spin into a free spin. A Watch action remains disabled until a real playback function is wired. No automatic viewing.

All credits are DEMO_UCOINS, not cash, transferable credit or paid rewards. Keep paid spins disabled. Provider configuration and native playback need approval, test IDs only, user consent, actual key/callback fixture and separate platform/legal review before any real inventory. The shared Google test ad unit may render a test ad but cannot be assumed to call this server; a project-specific rewarded unit configured for SSV, test-device registration, and the provider's verification tool may be required for end-to-end verification. Do not grant on the native callback when SSV is missing.

Provider references:
- https://developers.google.com/admob/android/ssv
- https://github.com/tink-crypto/tink-java-apps/blob/main/rewardedads/src/main/java/com/google/crypto/tink/apps/rewardedads/RewardedAdsVerifier.java
- https://developers.google.com/admob/android/rewarded
- https://developers.google.com/admob/ios/rewarded

## Verification state

- Focused mobile source/geometry/recovery tests: run `node --experimental-strip-types --test apps/mobile/tests/spin-wheel-target.test.mjs apps/mobile/tests/spin-experience.test.mjs apps/mobile/tests/spin-claim-recovery.test.mjs`. Tests check exact target, forward rotation, mounted-wheel source invariant, modal, narrow viewports, errors and claim recovery.
- Crypto unit test: `node --experimental-strip-types --test apps/api/scripts/spin-admob-ssv.test.mjs`; uses a generated synthetic P-256 key, not an ad provider callback. Tests reject tampering, duplicate params, mismatched units, encoded separators.
- Service tests: `pnpm --filter @uokay/api test -- spin.service.spec.ts spin-rewarded-ad.service.spec.ts` (requires fresh generated Prisma client).
- Apply migrations, authenticated HTTP, concurrent claims and database verification ONLY on a disposable test database before promotion. Keep feature flag false unless explicitly approved. No environment credentials in logs.
- Must still verify live native playback on Android/iOS, SSV callbacks with the approved test project, new native build/screenshots/recordings, accessibility/reduced motion, navigation/recovery, and actual rendered layout. Do not mark those complete from source tests.

## Integrated Windows QA verification (2026-12-23)

Candidate based on e9a58fe, with subsequent strict type corrections for callback match groups, test fixtures and optional location metadata. Lockfile-identical pinned offline dependencies; no SDK added or paid provider enabled.

- Prisma schema validation and Prisma Client 7.10.1 generation passed.
- Contracts, API and mobile TypeScript checks passed.
- Focused mobile: 51 passed (spin, recovery, foreground location, profile settings, sessions, call media, cleanup and random call mode).
- Pure API: 8 passed (synthetic SSV signature/tampering and location normalization).
- Focused API Jest: 8 suites, 79 passed, 1 skipped (spin, rewarded-ad grants, admin spin, IP geo, profile, users, RTC and calls).
- Staged disposable PostgreSQL 18: applied all 48 historical migrations, inserted an unverified historical ad grant and manually entered location fixture, applied both additive migrations (50 total), and verified preservation of both fixtures, no trust of historical grants, check-constraint rejection of incomplete provider verification, unique provider event enforcement, only verified grants counted, and new location source enum values. The temporary container and staging directory were removed. No live DB touched.

This is source, synthetic database and automated test evidence only. Native ad playback, genuine Google SSV delivery, real-device audio/video, mobile location permission and Android/iOS device rendering remain unverified.
