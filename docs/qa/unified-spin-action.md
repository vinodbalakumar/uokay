# Unified Spin action and earned video entitlements

The previous QA implementation displayed an additional "Private QA video spin"
card and a second wheel. This was introduced to keep test video entitlements
separate from the ordinary demo UCoin reward ledger. That internal separation
remains necessary, but the duplicate user-facing entry point is removed.

The same Spin & Win screen, main Spin the Wheel button, wheel component and
result interface now handle eligible free and earned video spins. The main
action selects a pending regular claim first, an existing pending QA video
receipt next, then daily free, verified rewarded-ad and authorized private
video entitlement in that order. Server eligibility and counters remain the
authority; no new balance or quota is inferred from local playback.

A QA video spin animates the same wheel position on the same screen with its
server-defined nonredeemable A-D outcome, not a fabricated UCoin prize.
Disclosure states test-only no UCoin or cash value; normal earned verified
rewarded-ad spin and free spin retain their actual server-configured prize
outcomes. No second screen, alternate claim card, sale or payment is added.

The existing pending QA request-key format is preserved across upgrades.
Failed or lost responses retain their original key; only an acknowledged
test receipt retires it. A pending receipt is recovered even if the original
entitlement has already been consumed. The private API remains explicitly
development/owner QA gated and uses the segregated QA ledger. Production
cannot use it. No backend or existing ledger history changes are required.
Native iOS and Android validation against the integrated candidate is pending;
no live deployment or real payout is authorized by this change.
