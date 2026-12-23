# Payment and UCoin purchase readiness

Audit date: 2026-12-23. This note describes source readiness only. No provider account, live service, store, or user account was accessed or changed.

## Current product baseline

- The wallet is an authenticated, persisted **demo ledger** (`DEMO_UCOINS`). Its balance is calculated from ledger entries; it is not a payment wallet, cash balance, redeemable credit, or proof of purchase.
- The ordinary wallet has no purchase adapter. Its optional `qa-purchase` route is a private QA simulation: development-only feature flag, exact enrolled QA account, accepted terms/privacy, server-owned sample package catalog, row lock, idempotency replay/conflict checks, and a three-per-24-hour limit. It writes a `QA_TEST_COIN_PURCHASE` demo ledger entry and returns non-purchasable/non-redeemable flags. Prices are illustrative test metadata only.
- Spin's separate QA cart is also a simulation. Its server-owned test packages create only account-scoped `qa_spin_operations` test entitlements; they do not write the UCoin ledger or ordinary SpinClaim. The UPI-style UI does not create a QR, initiate UPI, contact a merchant, or charge a user. It has row locking, replay/conflict handling, a three-per-24-hour limit, and strict development/QA gating.
- Spin extra test animations and QA coin packages are different flows. Neither enables paid spins, chance-based paid rewards, cash-out, transfer, or payout. Keep the ordinary demo ledger and QA test entitlements separate.

## Provider and store blockers

- **Cashfree:** no adapter or credentials are present. Merchant approval is unavailable/rejected for the requested setup. Webhook signature verification, payment idempotency, reconciliation, refund lifecycle, and audited payment-to-ledger posting are not implemented. Do not expose checkout or treat a client callback as payment proof.
- **PayPal:** no integration exists. Sandbox partner permission is missing, so even sandbox checkout cannot currently be validated. No real payment work can proceed until the account owner obtains the required partner permission and a separately reviewed integration is approved.
- **Apple App Store:** UCoins consumed for in-app features are digital goods. A future iOS sale must use the purchase method currently permitted for each distribution region and entitlement; StoreKit product setup, server-side transaction verification, restore/refund handling, notifications, tax/pricing, and review are all absent.
- **Google Play:** virtual currency sold for in-app use is a digital purchase. A future Play build must use Play Billing unless an applicable, currently available regional/program exception is formally enrolled and implemented. Billing products, server verification, acknowledgement/consumption, refund/revocation handling, real-time notifications, tax/pricing, and review are absent.
- Rules and available alternatives vary by storefront and region. Recheck the current official policies and program terms during implementation; this note is not a policy approval. Current references: [Apple App Review Guidelines](https://developer.apple.com/app-store/review/guidelines/) and [Google Play Payments policy](https://support.google.com/googleplay/android-developer/answer/10281818).

## Requirements before selling UCoins

1. Choose the launch storefronts and supported regions. Obtain and document the platform/merchant approvals and currently permitted billing path for each.
2. Define a server-owned SKU catalog and a provider-independent purchase state machine. Verify transactions server-side with provider evidence; never credit from a client success callback.
3. Make transaction posting atomic and idempotent by provider transaction identity, with replay/conflict handling, account binding, and duplicate webhook protection.
4. Add signed webhook/notification verification, bounded retry handling, reconciliation, refund/revocation compensation, audit trail, and operational alerting before any production crediting.
5. Test only in provider sandboxes and store test tracks with synthetic accounts. Keep paid/chance-based spin purchases disabled and preserve the no-cash-value/no-redemption product rules unless separately reviewed.

## Evidence in source

- `apps/api/src/wallet.service.ts` and `apps/api/src/qa-coin-purchase.spec.ts`: QA wallet package validation, account gating, replay/conflict behavior and cap.
- `apps/api/src/spin.service.ts` and `apps/api/src/qa-spin-simulation.spec.ts`: isolated QA cart entitlement flow and replay/conflict behavior.
- `apps/api/src/wallet.dto.ts`: strict package ID and idempotency-key DTO validation.
- `docs/integrations/providers.md`: existing provider register and integration status.

These controls support private simulations only. They do not establish payment readiness or authorize enabling either QA flag on a live service.
