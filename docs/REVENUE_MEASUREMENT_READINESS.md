# Revenue measurement readiness (source-only, no collection)

Current approved store adapter is `UnavailableStorePurchaseVerifier`; configured SKU prices are not transactions. Production verification/refunds, settlement, feature attribution, eligible impressions and metered AI cost are unavailable. The Admin Revenue readiness page returns status and definitions only, no fabricated zero values, real-money estimates or user records. Existing UCoins ledger, QA Spin and QA advertising stay separate, never counted as revenue.

## Proposed measurement contract (not implemented or activated)

Use server-owned events with explicit production vs QA/simulation source and authorized product/feature. No client-reported money or entitlement is authoritative. Do not send prompts, messages, profile pictures, location, IP, free text, raw OTPs, receipt evidence, or personal identifiers to analytics. Keep any internal account linkage needed for unique counting in restricted server-side data, aggregate before Admin display, and use policy-approved retention/minimum cohort size. No external analytics egress by default.

| Event | Required fields (design only) | Authority |
| --- | --- | --- |
| eligible_impression | event_id, event_time_utc, measured_feature, opaque session-scoped exposure reference, eligible policy/version, production source | Supported client confirms actual render; server checks eligibility/consent and deduplicates member-feature-day. |
| purchase_intent | opaque attribution reference, measured_feature, offer/version, currency, expiry, production source | Server issues after explicit product selection; no purchase inferred from a tap. |
| verified_purchase | provider transaction dedupe key, purchase_time_utc, product, currency, amount_minor, production environment, optional server-owned intent reference | Verified server-side store/payment receipt; never accept QA or client assertions. |
| verified_refund | provider event dedupe key, verified original transaction reference, refund_time_utc, currency, amount_minor, production source | Verified provider event or reconciliation, distinguish partial/full before reporting. |
| settlement | provider statement reference, settlement period, currency, actual proceeds, fee/tax/refund/adjustment fields | Reconciled provider settlement statement; do not call retail price net receipts. |
| ai_cost | opaque request dedupe key, measured_feature, model, provider meter units, currency, actual cost_minor or higher-precision billed units, cost period | Provider usage/billing reconciliation, no prompt or response content. |

## Reporting definitions

- Paying users: unique members with a verified nonrefunded real transaction in the selected UTC period.
- Repeat purchasers: at least two distinct nonrefunded verified transactions in that period; retry/replay never counts twice.
- Verified purchases and refunds: unique verified provider transactions/events, reported separately; refunds can arrive after purchase.
- Gross verified receipts: retail price evidence before refund, fees or tax, grouped by currency; never add different currencies.
- Net cash receipts: reconciled settlement proceeds separately by currency and settlement period. Not the outstanding purchased credit balance, demo credits, a credit spend or a catalog price.
- Feature conversion: unique eligible members exposed to a feature who complete a verified, server-attributed purchase in the defined cohort window / unique eligible exposed members. Display unavailable when denominator/source or attribution is absent; define window and cohort before collection.
- AI cost: actually billed usage reconciled to provider statement; a free curated question is not a paid AI request. Missing invoice is unavailable, not zero.

No event ingestion, provider integration, payment/spend, consent change, live telemetry, migrations or deployment is part of this readiness change. Future activation requires approved real-store verification and reconciliation, consent/privacy review, proven idempotency, and measured QA/production separation. Retention and aggregation rules must be approved before collecting new events.
