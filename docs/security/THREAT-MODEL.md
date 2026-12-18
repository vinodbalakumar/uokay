# UOkay threat model

**Scope:** local development build on `develop`, as reviewed 2026-12-12. This is an engineering threat inventory, not a penetration test or production approval. Real payments, payouts, public distribution, production onboarding, and media transport are disabled.

## Assets

| Asset | Evidence in source | Security concern |
|---|---|---|
| Phone number, DOB, consent, profile and activity metadata | `User` model in `apps/api/prisma/schema.prisma` | Identity, age, and activity data; formal classification and retention are not specified. |
| OTP challenge hash/salt and refresh-session token hash | `OtpChallenge`, `RefreshSession`; `security.ts` | Credential and session compromise could permit account access. Raw access and refresh tokens are returned only to the authenticated client. |
| Admin credentials, roles and audit events | `AdminAccount`, `AdminAuditLog`; `AdminAuthService` | Privileged account takeover or inappropriate operational access. |
| Messages, safety reports and block reasons | `ChatMessage`, `RoomMessage`, `SafetyReport`, `UserBlock` | Private communications and abuse reports; message encryption and retention policy are not specified. |
| Call and room records | `CallSession`, `LiveRoom`, membership/game models | Relationship and activity metadata. The current call model stores signaling state only; no media recording or RTC transport is implemented. |
| Demo-credit ledger and gifts | `LedgerEntry`, `DemoCreditGrant`, `VirtualGift` | Integrity and replay risk. These units are explicitly simulated and have no cash value. |
| Local secrets and database backups | `.env` guidance and local operations runbook | Accidental disclosure or retention beyond account deletion. Backups may contain personal data. |

## Trust boundaries

1. Mobile/web clients are untrusted. The API validates DTOs and derives member identity from signed bearer claims; UI visibility is not an authorization control.
2. The API and database are local development services. PostgreSQL and Valkey bind to loopback; the API listens on `0.0.0.0` to support local device access. Host firewall and LAN exposure are outside the app's enforcement.
3. The admin browser is untrusted. Admin API routes verify the current active account and role on each guarded request.
4. Third-party RTC, SMS, payment, push, email, storage, and age-verification systems are not connected. No provider token, webhook, or media path is treated as verified.
5. Local backup files and exports leave the database boundary when a developer or member saves/shares them. Their subsequent retention is not controlled by the app.

## Threats and current mitigations

| Threat | Current mitigation/evidence | Residual risk |
|---|---|---|
| OTP guessing or replay | OTP challenge expiry, bounded attempts, per-process request throttling, one-time transactional consumption; integration smoke covers refresh replay rejection and underage denial. | OTP code is a fixed local simulation; throttling is in memory and is not distributed. No verified phone delivery. |
| Session theft or reuse | 15-minute access token; refresh token is HMAC-hashed at rest and rotated transactionally; logout and suspension revoke session rows; guard checks session row. | Device compromise, HTTPS/TLS, secure production key management and device binding have not been assessed. |
| Admin privilege misuse | DB role is checked on every request; SUPPORT is limited to overview/masked members, MODERATOR cannot read finance, write actions are role-gated and audited; `API-019` smoke verifies denial. | No MFA, formal privileged-access review, audit retention policy, or appeal workflow. |
| Cross-account object access | Owner/participant checks in account export, notifications, conversations, calls, room chat and gifts; blocked pairs are denied in matching/social flows; integration smoke tests key isolation paths. | `SECURITY-001` remains PARTIAL; no comprehensive object-authorization fuzzing or concurrency audit. |
| Malicious input / injection | Global Nest validation pipe transforms, whitelists, and rejects non-whitelisted properties; Prisma parameterized operations; only raw query is static `SELECT 1`. | Validation coverage is not fully inventoried; no independent injection or XSS assessment. |
| Sensitive-content exposure | Peer profile DTO omits phone/DOB; support member list masks phones; account export excludes credential hashes; error filter emits sanitized generic 500 messages. | Local chat/report data is plain text; formal classification, encryption-at-rest, log review, and retention remain open. |
| Double-spend/replay of demo gifts | Serializable transactions, unique sender idempotency key, positive-credit DB checks, both ledger sides written atomically; `API-010` smoke checks replay and balance. | No purchased credits, refunds, chargebacks, reconciliation, creator earnings, or payout lifecycle exists. |
| Accidental production use | API refuses `NODE_ENV=production`; local OTP/admin login refuse production; payment/RTC are local and disabled; `SECURITY-002` audits production dependencies only. | No production deployment controls have been independently tested; development audit and device security remain outstanding. |
| Backup/export persistence after deletion | Account deletion cascades account-owned rows and redacts creator audit target. | Deleted data may remain in backups, logs, or copies previously exported; retention and purge schedules are Not specified. |

## Review status

No formal STRIDE workshop, external penetration test, abuse-case review, or production architecture review is recorded. See [security test results](SECURITY-TEST-RESULTS.md) and [vulnerability register](VULNERABILITY-REGISTER.md). Production threat acceptance is **Review required**.
