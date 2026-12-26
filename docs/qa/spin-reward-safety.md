# Spin reward safety

The ordinary spin claim path now has a server-side global rolling 24-hour
UCoins ceiling, configured with `SPIN_DAILY_REWARD_BUDGET_UCOINS`. The default
is `0`, which rejects new ordinary spin claims and makes the status response
show spin rewards as temporarily unavailable. No production budget was chosen
or enabled by this change.

The budget check counts committed `SpinClaim` credits from the prior 24 hours.
Before choosing an outcome, the API requires that the maximum configured prize
still fits in the remaining budget. This conservative reservation can leave a
small unused remainder, but it cannot exceed the configured cap. Claim checks
hold the singleton reward-config row with an exclusive lock through the claim,
one-use ad-entitlement consumption, and ledger write. A replay with the same
idempotency key returns its committed receipt and does not create another
claim or ledger entry.

Verified ad entitlements remain bound to the account and a provider event,
expire, and are consumed only in the same transaction as an admitted claim.
When the budget is closed or exhausted, the entitlement remains unconsumed.
Test ad playback and private QA simulation remain separate from ordinary
claims. The implementation does not add payment, cash value, redemption,
production ad delivery, or a production spin path; production claims remain
explicitly rejected by the existing API guard.

The app reports temporary budget unavailability without exposing the operator's
budget amount. A zero-credit outcome is shown as no reward, with no balance
change; a positive result is reported only after the API returns the committed
claim and balance. The app states that daily spins are free and UCoins have no
cash value. Recharge remains unavailable.

Focused source tests cover a zero budget, a full/insufficient budget, concurrent
claims, rolling-window expiry, idempotent retry, verified-ad entitlement
preservation while budget is closed, and existing provider replay/expiry paths.
No real account, balance, database, ad provider, or production configuration
was changed. Real provider delivery and a physical-device ad flow remain
unverified.
