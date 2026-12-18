# Admin member access

**Status:** Local authenticated access management; no production customer accounts

## State changes

ADMIN and MODERATOR roles can transition a member between `ACTIVE` and `SUSPENDED`. SUPPORT remains read-only. A `DELETION_PENDING` account cannot be changed through this route. Repeating the current status is idempotent and does not create another audit event.

Suspension and refresh-session revocation run in one serializable database transaction. Revoking each session causes `UserAuthGuard` to reject access tokens backed by those sessions, while the refresh endpoint also rejects the revoked refresh tokens. Reactivating the account does not restore old sessions; the member must sign in again after the OTP rate limit permits a new request.

Every actual transition writes an audit event with the administrator, previous status, and new status. The response reports how many refresh sessions were revoked.

## API and client

- `GET /admin/users` returns paginated member rows with masked phone numbers.
- `POST /admin/users/:id/access` accepts `{ "status": "SUSPENDED" | "ACTIVE" }` and returns the member status, update time, and revoked-session count.

The Members admin section shows Suspend or Reactivate only to ADMIN/MODERATOR. It does not offer an access action for accounts pending deletion. The interface refreshes after API success and does not assume the requested state was saved before the response arrives.

## Verification limits

Local smoke verifies suspension, access/refresh rejection, reactivation, idempotent retry, and audit records. It does not verify production appeals, account investigation policy, moderation staffing, or authenticated visual review.
