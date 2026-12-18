# Provider integration register

## Agora

- Purpose: real-time voice/video media.
- Official docs: https://docs.agora.io/en/
- Selected library/version: none installed.
- Current adapter: local call lifecycle only; no media transport.
- Credentials: none; do not request or store yet.
- Permissions/data: microphone/camera permissions must be requested only in the call flow; actual media routing/retention remains unverified.
- Errors/retry: real-provider mapping not designed.
- Cost/rate limits: not evaluated; no billing enabled.
- Status: PLANNED. The product must not represent local call states as a verified RTC connection.

## Cashfree

- Purpose: future Indian payment collection and refunds.
- Official docs: https://www.cashfree.com/docs/
- Selected library/version: none installed.
- Current adapter: none verified; real-money checkout is disabled.
- Credentials and merchant approval: not available; no payment or payout calls may be made.
- Webhooks, signature verification, idempotency, reconciliation, and refund lifecycle: not implemented/verified.
- Status: BLOCKED pending merchant approval and audited ledger design.

## Apple and Google store billing

- Purpose: future in-app digital goods purchase.
- Official docs: https://developer.apple.com/in-app-purchase/ and https://developer.android.com/google/play/billing
- Selected library/version: none installed.
- Sandbox, receipt validation, refunds, taxes, regional rules, and server notifications: not implemented/verified.
- Status: BLOCKED pending developer accounts and store review.

## Firebase, storage, email, and SMS

- Purpose: push notifications, private media storage, and future verified OTP delivery.
- Official docs: https://firebase.google.com/docs, https://firebase.google.com/docs/cloud-messaging, https://firebase.google.com/docs/storage
- Selected client/server libraries: none confirmed by source.
- Local adapter: OTP and communication must remain development-only until a provider and abuse controls are reviewed.
- Status: PLANNED; no provider credentials or production delivery.
