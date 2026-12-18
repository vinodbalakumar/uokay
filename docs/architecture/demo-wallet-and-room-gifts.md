# Demo wallet and room gifts

**Status:** Local simulation only; no financial value or production path

## Data model

- `LedgerEntry` records a user's credit or debit, reason, amount, and optional reference. Wallet balance is the sum of credits minus debits; wallet endpoints do not edit prior entries.
- `DemoCreditGrant` has a unique `userId`, so an account can receive at most one local 100 DEMO_UCOINS grant.
- `VirtualGift` records room, sender, recipient, fixed catalog code, demo-credit amount, and sender-scoped idempotency key. Database uniqueness prevents replay from creating a second gift.
- Database check constraints reject zero or negative amounts in ledger entries, grants, and gift records.

## Grant and transfer behavior

The grant route only works in development. It creates the unique grant and a matching ledger credit in one serializable transaction. Repeated requests return the existing balance.

A gift requires an active sender and recipient who are both active members of the live room, a non-blocked pair, a catalog gift, and sufficient demo balance. One serializable transaction writes the gift, sender debit, and recipient credit. Replaying the same key and payload returns the original gift; changing its payload returns a conflict. The room endpoint exposes the fixed catalog and latest 30 gifts to active room members.

## Money boundary

The unit is `DEMO_UCOINS`. It has no cash value and cannot be purchased, redeemed, transferred outside room gifts, or paid out. No payment provider, pricing, refund, payout, or production onboarding path exists. Admin finance is an aggregate view of this demo ledger and labels it as a simulation.

## Client behavior

The profile wallet and live-room gift panel show a no-cash-value notice. The local grant is explicitly labeled as demo credits. Room gift sends reuse an idempotency key when a request must be retried. UI refresh uses authenticated polling; it is not real-time delivery.
