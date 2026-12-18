# Account export and deletion

**Status:** Local authenticated flows; no external processing provider

## Data export

`GET /me/export` returns data for the authenticated account only. The export contains the account's phone number, country code, date of birth, profile, account status, last-seen time, and consent fields; non-secret refresh-session metadata; calls; reports and blocks; friend requests; direct conversations and message history; creator application; hosted and joined rooms, room messages, speaker requests and games; notification records; and demo-wallet ledger, grant, and gift records.

OTP hashes/salts, refresh-token hashes, access tokens, signing keys, and administrator password data are excluded. Export data is returned in JSON. The mobile app opens the operating-system share sheet only after the member chooses “Export my data”; the member selects the destination. If sharing is unavailable, the app displays selectable JSON in the settings screen.

## Account deletion

The mobile settings screen requires a second explicit confirmation before calling `DELETE /me/account`. The API performs immediate deletion in one serializable transaction: it redacts any admin audit-log target that points at the user's creator application, deletes OTP challenges for the user's normalized phone number, and deletes the account. Database cascade rules remove refresh sessions and account-owned profile, conversation, room, report/block, creator, game, and wallet rows. Any access token backed by a deleted refresh-session row is rejected by `UserAuthGuard`.

The API returns only `{ deleted: true }`; the client clears its in-memory and secure-store session and returns to the welcome screen. Deletion does not purge database backups, infrastructure logs, or exported copies already saved by the member; those require operational retention procedures.

## Verification scope

Local integration smoke checks the export contains account/product data and safe session metadata, immediate deletion succeeds, the deleted access token is rejected, and refresh-token replay after deletion is rejected. It does not claim backup purge or production retention compliance.
