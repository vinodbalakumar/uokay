# Administrator read authorization

The API verifies every administrator bearer token with `AdminAuthGuard`, including the current active account and role. `AdminController` then applies a server-side resource policy before querying data. Hiding a portal section is convenience only; API policy is authoritative.

| Role | Read access | Write access |
|---|---|---|
| `ADMIN` | Overview, members, creators, reports, calls, rooms, demo ledger, audit log, public support queues | Creator decisions, report decisions, member suspension/reactivation, public support status |
| `MODERATOR` | Overview, members, creators, reports, calls, rooms, audit log | Creator decisions, report decisions, member suspension/reactivation |
| `SUPPORT` | Aggregate overview, members with masked phone numbers, contact inquiries, account-deletion requests | Public support status only; no moderation, finance, or member-access changes |

Finance ledger rows and balances are ADMIN-only. SUPPORT cannot read member detail, creator applications, safety report details, call or room records, audit metadata, or finance records. ADMIN and MODERATOR may read member details limited to a masked phone, account status/timestamps, four operational counts, and the latest ten access audit decisions. Member lists expose a masked phone number; no administrator read route returns a full member phone number, date of birth, OTP, or token. Public support queues are exposed only to ADMIN and SUPPORT; only those roles can update their status, with status changes audited. Deletion requests remain unverified intent until staff verify account ownership.

The admin portal filters navigation and quick links from the signed-in role. Direct API requests remain protected if a client bypasses the navigation. Role changes invalidate old tokens because the auth guard compares token role with the current database role.

## Verification

The API authorization matrix tests allow/deny decisions for every admin read resource and the existing write policies. The admin UI tests verify visible sections for all three roles. The current policy is local development evidence; production account provisioning, audit retention, and organization-specific access review remain unconfigured.
