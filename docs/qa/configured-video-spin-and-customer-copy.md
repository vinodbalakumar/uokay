# Configured video spin outcomes and customer-facing copy

The private video completion entitlement is still nonredeemable and
development/owner-only. The old A-D test animation is retired for new claims.
The API now uses the same locked, active, weighted reward configuration as
regular spins and stores a replayable R1 reward UUID, amount and configuration
version in the existing QA receipt detail. The additive DB check migration
accepts valid R1 receipts while preserving existing A-D, ad and historical cart
records. It neither issues UCoins on this QA path nor alters the ordinary
credit ledger, payout or provider verification. Legacy replay confirms its
original receipt without displaying a made-up prize; the new UI skips animation
if the receipt's configuration or reward no longer matches the current wheel.
A positive simulation shows its selected amount as a test outcome and explicitly
states no reward was issued; zero shows Better Luck Next Time.

The main page keeps the configured wheel through the action. The top close X
replaces the Spin back icon while preserving navigation and is sticky. The
Watch Video modal has one 48-point top close X with safe-area padding; it pauses
and gates cancellation before natural end, disables dismissal during completion
submission, and does not invalidate a completed server receipt.

Customer-facing account, wallet, gifts, discovery, room and Spin names were
normalized. Recharge is disabled in the visible wallet; example prices and
simulated checkout controls are removed. Historical QA coin credits remain in
the ledger and are labeled as previous test credit. No-cash-value disclosures
and draft legal status remain; actual service availability is accurately stated.

Verification: 292 full mobile tests, mobile typecheck, 20 focused API tests;
disposable PostgreSQL 18 probe applied original schema then the new migration,
preserved old A-D and accepted positive/zero R1, rejected malformed/out-of-range
R1 and rolled back. No private live database mutation by this source workstream.
Coordinate private QA migration/API deployment and fresh Android+iOS candidates
before native retest. No public or payment rollout.
