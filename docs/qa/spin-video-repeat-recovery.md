# Spin video repeat playback and sale retirement

## Owner correction

Spin purchase is removed, including simulated spin cart, purchase endpoint, price/package DTO, contracts, client helpers and navigation. Existing UCoins purchase/ledger behavior is not changed. No actual money, ad revenue, real payout or production deployment is enabled. The old additive QA operations migration and historical entries are retained non-destructively for audit; an obsolete cart grant can never fund a new spin. Active earned entitlement is a running, zero-floor balance of only AD_TEST and SPIN_TEST events, consuming earned credits first. Historical excess test claims do not create debt against future video earnings. No ordinary SpinClaim or UCoins ledger mutations are made by this QA path.

## Repeat playback failure paths fixed in source

The reported iOS second Watch Video failure has not been reproduced on an actual device in this workstream. Source review identified four concrete blockers:

- The previous client incremented a separate SecureStore video count even on replayed completion and intersected it with unrelated provider-ad status. The private QA video now uses only the account's authenticated server state, independent of the AdMob availability flag. Unknown quota is unavailable, never filled with fictitious 10 views. It refreshes on entry, failure/cancel and while the screen is idle, and immediately adopts the server completion response.
- A new watch previously rejected an open attempt for its full 15-minute lifetime if cancellation or a prior HTTP response was lost. The authenticated, allowlisted account's deliberate new request now atomically expires earlier incomplete private-video attempts under the existing user lock. A retry of the same start idempotency key returns its original active attempt; a closed replay does not replace newer attempts. Rate-limit: at most 30 starts per rolling hour in addition to 10 completed QA views per 24 hours.
- The previous successful completion simultaneously dismissed the video modal and opened a separate spin modal, an unsafe iOS native presentation sequence. Completion now returns to the main screen. The next video or spin is an explicit action. Player instance is keyed to the server attempt and uses a fresh authenticated URL; native cleanup tolerates a released player, and playback failures can start a fresh attempt.
- The previous completion failure left a settled native player with no completion retry. The single synchronous phase gate permits only the natural playback-end event to submit completion and explicitly retries the same attempt after a failed response; duplicate end/cancel/start events do not create another reward. Closing uncertain completion refreshes server state. A server elapsed clock floor of 160 seconds (approved clip approximately 165 seconds) rejects premature private-video completion, but this is not independently verified human viewing.

The ready pill now includes only actionable server-reported regular plus earned private QA spins and explains the QA subset (no UCoins or money). The primary action chooses a valid regular spin, otherwise a private QA video spin. Separate QA result history remains strictly nonredeemable. No obsolete package count is shown.

## Acceptance gates

- In a fresh backend deployment with old spin purchase route absent, QA-only gates still control video/claim; no production payment or ad activation.
- New Android and iOS builds: open Spin, verify no spin-sale card or route and separate UCoins access unchanged.
- Play approved private video to natural end. Compare before/after authoritative count: exactly one more earned spin and one fewer remaining view. Do not auto-present a second modal.
- Immediately watch a second full video. Exactly one additional earned spin and one fewer remaining view.
- Close before end or simulate offline cancellation; new explicit Watch Video can start, no earlier reward. Simulate a lost completion response; retry same attempt and verify one receipt only.
- Verify rolling cap 10 and later restoration after relevant 24-hour window, no local count divergence. Confirm no real wallet or payout change.
- Device tests, actual deployed regression and real provider verification remain pending.

## Source verification

Focused API Jest: 6 suites, 28 passed and one existing private-file case skipped (no clip access). Sequential first/second, start replay, cancellation, abandoned-attempt replacement, early completion rejection, account scope, cap restoration and existing provider/advertiser analytics checks exercised. Full mobile Node suite 254/254 pass; pure state tests confirm repeated watch and completion retry without duplicate transition, actionable server counts, unknown quota, and purchase removal. No native build/device or live DB changes.

The later actual iOS 401 reproduction and refresh-aware sandbox download correction are documented in [iOS private video auth recovery](spin-ios-video-auth-recovery.md). This requires a fresh backend and native build; no device pass is claimed.
