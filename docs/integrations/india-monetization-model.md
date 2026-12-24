# India pilot monetization model and decision record

**Owner correction (Dec 23, 2026):** Diamonds supersede the earlier Flowers terminology. Only eligible earned Diamonds may be withdrawn; purchased and promotional UCoins remain non-cashable. The rate and INR 100 threshold are unchanged.

**Status:** Product decision record and planning model only. No real billing, purchase, earnings, or payout is enabled by this document.

This note records the owner's current India-pilot direction and separates it from assumptions that still need confirmation. Amounts below are illustrations, not a price sheet, earnings promise, tax determination, or profit forecast.

## Owner-confirmed pilot direction

- Pilot market: India.
- Proposed service compensation: an eligible opposite-gender recipient earns **one Diamond (INR 1) for each three completed, verified connected call minutes**. It is not one Diamond per minute. Only the eligible recipient earns this compensation; an eligible call must satisfy server-verifiable connected-media and completion rules.
- Minimum withdrawal: **100 Diamonds = INR 100**, corresponding to **300 eligible connected minutes** at the proposed rate.
- Earned service compensation is a separate liability ledger from purchased UCoins and promotional/free-spin UCoins. Purchased and promotional UCoins cannot be cashed out. Do not silently convert coin balances to Diamonds.
- Before cash-out, require identity, PAN and bank verification, plus provider, legal, tax, fraud, and applicable storefront-policy readiness. None of these gates is evidence of actual approval or current payout availability.
- Existing Random Connect rates are configured at **10 UCoins/min for audio** and **60 UCoins/min for video**. Real billing remains disabled until verified media connection and metering exist. Current rates must come from the backend pricing contract, not client constants.
- Initial recharge promotion direction: the **first 10 recharges** receive **2 UCoins per INR 1**. The owner is willing to accept a lower margin for the first three months, but not a loss.

## Decisions still open

These are proposals/questions, not approved configuration:

1. What counts as one of the first ten recharges: globally, per account, per verified person, or another eligibility scope? Can the promotion combine with coupons, store offers, or other discounts?
2. When does the promotion start and end? Is it ten recharges per user, ten total, or ten per account in a fixed launch window? Define timezone, cutoff, retries, refunds, and abuse exclusions.
3. Proposed post-promotion rate: **1 UCoin per INR 1**. Owner confirmation and SKU/storefront pricing review are still required.
4. Decide how calls funded by mixed purchased and promotional balances affect recipient Diamonds. Options include no earnings on promotional-funded minutes, proportional attribution, or another rule. Do not enable earnings until one rule is approved, disclosed, and testable.
5. Define the exact opposite-gender eligibility rule, identity/age assurance, recipient enrollment/consent, call exclusions, rounding, disconnect and refund treatment, and when a completed minute is final.
6. Confirm payout cadence, fees, tax withholding/reporting, failed/returned bank transfer behavior, dormant balances, account closure, disputes, appeals, and audit retention with the provider and qualified India counsel/tax advisors.

## Worked examples (illustrative)

At the proposed 2 UCoins per INR 1 promotion:

| Example | Arithmetic | Interpretation |
|---|---:|---|
| INR 100 recharge | INR 100 x 2 = **200 UCoins** | Promotional rate illustration; purchase must remain unavailable until the correct store billing path is approved and verified. |
| Audio usage | 200 / 10 = **20 minutes** | Uses the current configured 10 UCoins/minute rate; actual billing is disabled. |
| Recipient liability | 20 / 3 = **INR 6.67** | Prorated illustration at INR 1 per three completed eligible minutes. Decide whether balances accrue fractionally or round only at a defined settlement boundary. |
| Hypothetical net after fees/taxes | INR 100 - 30% (INR 30) - INR 6.67 = **INR 63.33** | Before infrastructure, support, refunds/chargebacks, moderation, fraud, payout fees, and other costs. This is not profit. The 30% is a hypothetical scenario, not a confirmed fee or tax rate. |
| Video usage | 200 / 60 = **3 1/3 minutes** | Illustrative at configured 60 UCoins/minute; actual billing is disabled. |
| Minimum payout threshold | 100 Diamonds x INR 1 = **INR 100**; 100 x 3 = **300 eligible minutes** | This is a threshold calculation, not a guaranteed payout. |

The simple example uses the INR 100 recharge as gross customer payment, assumes all 200 promotional UCoins are spent on eligible audio calls, and uses only the hypothetical 30% deduction. It omits all remaining costs and assumes a confirmed coin-to-call attribution rule that does not yet exist. It must not be used to promise margin or creator earnings.

## Ledger and consent boundaries

- Keep at least three non-interchangeable accounting domains: purchased UCoins, promotional/free-spin UCoins, and earned Diamonds/service compensation. Maintain immutable movement records and source references for audit and reversal.
- Do not let paid or promotional UCoins become withdrawable. Do not credit Diamonds from call intent, ringing, signaling-only sessions, failed calls, disconnected time, or unverified media.
- Before any paid call, disclose the applicable rate and whether the call can generate eligible recipient compensation. Obtain clear opt-in from the payer for the relevant funding class and clear participation/earnings consent from the recipient. Revoke/decline must prevent the relevant call or earnings path. Record consent version and timestamp without exposing one participant's private financial balance to the other.
- Mixed-balance calls remain blocked from earnings until the owner chooses and publishes a deterministic allocation rule. The server must enforce the rule from verified spend lots, not trust client-selected labels.
- Call metering must be server-reconciled against verified media-connected intervals, with idempotent finalization, rate snapshots, pause/disconnect handling, and auditable disputes. A media session that is merely signaling or locally simulated is never billable.

## Spin, ads, and promotion economics

- Spin & Win is currently free/demo. No paid spin or cash-prize mechanic is approved here. Promotional/free-spin UCoins remain non-cashable.
- A custom video clip or client playback event is not an ad impression, ad completion, or revenue. No ad revenue should be forecast or credited until an approved ad provider supplies verifiable server-side callbacks and its store, privacy, consent, and fraud requirements are implemented.
- For any future forecast, model recharge promotion cost as the incremental UCoin liability caused by the extra coin grant and expected usage, not as cash revenue. Model spin promotional credits, verified ad revenue share, store/merchant fees, refunds, payout fees, taxes, fraud, moderation, and infrastructure as separate line items. Keep best/base/stress scenarios and avoid treating gross sales as margin.
- No approved cash cost per UCoin, spin fulfillment cost, ad eCPM, fill rate, or revenue share is recorded. For scenario modeling only, expected spin credits equal `sum(reward UCoins x configured probability)`; estimate their cost only after the marginal liability/usage policy is defined. Forecast ads only from provider-verified impressions/completions and the contract net share (for example, valid paid impressions / 1,000 x realized net eCPM); a custom clip has zero verified ad revenue. Do not substitute assumed ad views or generic market CPMs for provider evidence.
- Validate the stated “not a loss” objective across the full cost model and promotion window before enabling the offer. The first-three-month lower-margin tolerance is not approval to launch below cost.

## Anti-fraud and payout controls required before launch

- Verify purchaser and earning-recipient identity with a reviewed provider flow. Bind store transactions to one account and make claims/refunds/revocations idempotent. Detect duplicate, refunded, shared, or chargeback-linked transactions.
- Enforce account eligibility and call limits on the server. Flag collusion, repeated short calls, self-dealing, device/account farms, abnormal payer-recipient pairs, replayed media events, and suspicious rapid balance accumulation for review. Do not automatically confiscate legitimate earnings without a documented appeal path.
- Reconcile provider transactions, store notifications, purchased lots, call-metering events, Diamond accruals, payout requests, bank/provider confirmations, reversals, and manual adjustments. Require immutable audit entries, dual review for sensitive adjustments, and daily exception reports before any payout operation.
- Prevent duplicate payout through a unique payout request/provider reference, pre-submit balance reservation, idempotent retries, and confirmed terminal states. A failed/returned payout must restore the exact reserved Diamonds once. Keep payout provider keys and bank data out of logs.
- Require a verified balance of at least 100 Diamonds, identity/PAN/bank checks, eligible account status, no unresolved fraud hold, and a configured, approved payout route. State clearly if fees, tax deductions, or timing change the recipient net amount.

## Store, provider, and policy launch gates

1. Select the India-supported app distribution/store path and obtain current Apple/Google developer/store approvals. Digital UCoins used in-app must follow the applicable store billing rules; verify official regional exceptions at implementation time rather than assuming one.
2. Obtain written merchant/payment and payout-provider approval for India, the supported use case, KYC/PAN/bank collection, settlement, refunds, chargebacks, and reconciliation. The existing docs record Cashfree merchant approval as unavailable/rejected and PayPal sandbox partner permission as missing; neither is a usable provider today.
3. Obtain India legal and tax review of the paid-calling/creator-compensation model, eligibility, consumer disclosures, KYC, tax reporting/withholding, record retention, dispute handling, and any applicable platform rules. This note is not legal or tax advice.
4. Approve the rate card, promo scope/window, mixed-funding policy, rounding, payout terms, refund policy, and clear payer/recipient consent copy.
5. Build and independently test authenticated server-side purchase verification, real-media metering, separate ledgers, idempotent refunds/reversals, risk controls, payout reconciliation and audit. Keep all live routes disabled until owner approval and verified provider/store test evidence.

## Synthetic acceptance scenarios

Before activation, automated tests should prove:

1. Exactly 3 verified eligible connected minutes accrue 1 Diamond; 2:59 does not; a signaling-only or failed call accrues zero.
2. Duplicate finalization, reconnect/retry, or replayed media events cannot double-accrue call time or Diamonds; disconnected gaps are excluded.
3. Audio/video rates are read from backend configuration; with billing disabled, no UCoins are debited and no Diamonds accrue.
4. Purchased, promotional, and spin-granted balances remain distinct; no source can cash out directly.
5. A mixed-balance call cannot earn until the allocation rule is approved; after approval, server-derived attribution follows exact rounding tests.
6. First-ten-recharge boundary, competing retries, refund/revocation, duplicate transaction across accounts, and promotion-expiry cases follow the approved scope without duplicate credits.
7. At 99 Diamonds a payout is blocked; at 100 it is only eligible for a guarded request, not automatically sent. Duplicate payout retries do not send twice; failed/returned transfers restore a reserved balance exactly once.
8. Missing KYC/PAN/bank verification, provider outage, stale or invalid evidence, fraud hold, blocked account, or unverified media all fail closed.
9. Consent decline/revoke blocks the relevant call/earnings path; disclosure versions and payout state are auditable without revealing another user's balance.

## Current implementation evidence and non-goals

The current wallet is a persisted demo ledger. A separate store-purchase foundation is fail-closed, empty/disabled by default, has no provider adapter, no client purchase UI, and is not connected to call charging. Random rates are configured, but `billingEnabled` is false until verified media-connected metering is available. Spin remains a free/demo flow; custom video is not ad delivery. No real transactions, user funds, payouts, bank data, or production configuration were used for this record.

See [payment and UCoin purchase readiness](payment-purchase-readiness.md), [demo wallet and room gifts](../architecture/demo-wallet-and-room-gifts.md), [Spin & Win](../architecture/spin-and-win.md), and [provider register](providers.md) for implementation-specific status.
