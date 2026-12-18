# Security controls

**Scope:** verified current local implementation. “Implemented” describes code behavior; it does not imply production readiness.

| Control | Current implementation | Evidence | Status / gap |
|---|---|---|---|
| Local-only mode | API bootstrap and auth services reject production mode; payment and RTC remain local-only. | `apps/api/src/config.ts`, `auth.service.ts`, `admin-auth.service.ts`; `providers.md` | Implemented for this build. Production deployment is not tested or authorized. |
| Member authentication | Local OTP simulation; challenge hash uses salted scrypt; expires after five minutes, five verification attempts maximum, per-process request throttle; code exposure only in development with explicit flag. | `auth.service.ts`, `security.ts`; `API-017` | Local simulation. Fixed code is not verified contact authentication. Throttles reset on restart and are not shared across instances. |
| Admin authentication | Email/password local login, scrypt password hash and salt, generic credential error, per-process attempt throttle, 15-minute admin JWT; guard rechecks active account and role. | `admin-auth.service.ts`, `admin-auth.guard.ts`, `security.ts` | No MFA; no production admin provisioning or recovery design. |
| Session lifecycle | 15-minute access JWT; refresh token stored as HMAC-SHA256 hash, rotated in serializable transaction; logout, account deletion, and suspension revoke refresh sessions; member guard checks the session row. | `auth.service.ts`, `user-auth.guard.ts`, `account-privacy.service.ts`; `API-012`, `API-015` | Implemented locally; device compromise and production key rotation are not tested. |
| Role-based access | Admin read policy is server-side; SUPPORT sees aggregate overview and masked members; MODERATOR has operational reads except finance; only ADMIN/MODERATOR perform creator, report, and member-access decisions. | `admin-authorization.ts`, `admin.controller.ts`; `admin-read-authorization.md`; `API-019` | Local role matrix tested; MFA and organization-specific access reviews are absent. |
| Input validation | Global `ValidationPipe` transforms values, whitelists DTO properties and rejects unknown properties; DTOs enforce formats/ranges. | `main.ts`, `dto.ts` | Implemented at API boundary; full validation inventory and Unicode/security edge review remain. |
| Database access | Prisma ORM operations; no unsafe raw SQL found. The only raw query is static `SELECT 1` health check. | `apps/api/src` search; `health.controller.ts` | No independent injection assessment. |
| Browser and transport controls | Helmet middleware; CORS uses configured admin origins and `credentials: false`; API auth uses bearer tokens rather than cookies. | `main.ts` | Helmet CSP is explicitly disabled; local API listens on `0.0.0.0`; HTTPS/TLS and production browser hardening are not configured or verified. |
| Error responses | Exception filter returns status, code and a user-facing message; unexpected errors return a generic message without stack traces in the response. | `http.ts` | Logging/redaction behavior has not had a dedicated review. |
| Object-level privacy | Account export is owner-scoped and omits credential secrets; notifications, chat, call transitions, room membership and gift routes apply owner/participant checks. | `account-privacy.service.ts`, domain services; `API-012`, `API-013`, `API-018` | Coverage is selective; broad object-authorization and concurrency tests remain. |
| Safety actions | Report, block, owner-scoped blocked-account list/unblock; blocking cancels shared active calls and removes both parties from shared live rooms. | `safety.service.ts`; `API-005`, `API-018` | Human moderation operations, appeals, staffing and policy are Not specified. |
| Financial integrity | Demo-only ledger, positive-credit checks, idempotency, atomic gift transfer; responses state no cash value/purchase/redemption/payout. | `wallet.service.ts`, Prisma migrations; `API-010` | No real payment or payout code is enabled. Refunds and reconciliation do not exist. |
| Audit | Creator decisions, report decisions, and member access changes create admin audit records in the transaction. | `admin.controller.ts`; `API-011`, `API-014`, `API-015` | Audit immutability, access review, alerting and retention are Not specified. |
| Data deletion | User-owned rows cascade; creator-application audit target is redacted; session rows and OTP challenges are removed. | `account-privacy.service.ts`, schema; `API-012` | Backups, infrastructure logs, external copies, and exported files are not purged by deletion. |
| Media privacy | No audio/video transport, recording, transcription, face detection, or capture-protection implementation is enabled. | `CallSession` model, `calls.service.ts`, provider register | No device verification; do not make media-privacy or screenshot-prevention claims. |
| Dependency audit | Production dependency audit reported zero advisories after dependency updates. | `TEST-RESULTS.md`, `SECURITY-002` | Development dependencies were excluded; this is not a code audit or a continuing monitoring guarantee. |

## Operational boundaries

- Never put `.env`, JWT keys, administrator passwords, real contact data, or payment secrets in Git or documentation.
- Do not enable production deployment, real money movement, customer onboarding, public distribution, recording, or transcription.
- PostgreSQL and Valkey are loopback-bound; avoid exposing them on LAN/public interfaces. The API's all-interface bind is for local device access and should be used only on a trusted development network.
- Backup files may contain personal data. Per-table retention, access controls, encryption, and purge schedules are **Not specified / Review required**.
