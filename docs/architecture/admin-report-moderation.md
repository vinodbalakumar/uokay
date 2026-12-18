# Admin report moderation

**Status:** Local authenticated review flow; no production moderation operation

## Report state

An ADMIN or MODERATOR can move an open safety report to `REVIEWING`, `RESOLVED`, or `DISMISSED`. A report already in `REVIEWING` may be resolved or dismissed. Repeating the current state is idempotent; a resolved or dismissed report cannot be reopened or changed by this endpoint. State changes use a conditional update in a serializable transaction.

Each actual transition writes an `AdminAuditLog` row with the administrator, previous status, new status, and report identifier in the same transaction. SUPPORT and other non-review roles can read permitted admin data but cannot make report decisions.

## API and client

- `GET /admin/reports` returns paginated reports.
- `POST /admin/reports/:id/review` accepts `{ "status": "REVIEWING" | "RESOLVED" | "DISMISSED" }` and returns the updated identifier, status, and timestamp.

The admin Trust & Safety queue displays report details and exposes actions only to ADMIN/MODERATOR. It refreshes after a successful decision and reports request errors without changing local row status optimistically.

## Verification limits

Local HTTP smoke verifies review, resolution, idempotent repeat, closed-state conflict, and audit persistence. Admin client tests and builds pass. Authenticated visual review, response playbooks, escalation/SLA processes, appeals, and production moderation staffing remain outside this local slice.
