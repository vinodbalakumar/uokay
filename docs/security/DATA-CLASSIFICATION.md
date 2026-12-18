# Data classification inventory

**Status:** Structural review only. The repository has no approved data-classification policy. Every formal classification below is therefore **Not specified** and requires product/security/legal review. Field groupings are based on the Prisma schema and service DTOs; they are not an approved sensitivity label.

| Data group | Source fields / records | Observed handling | Formal classification | Retention / legal decision |
|---|---|---|---|---|
| Account identifiers and age claim | `User.phoneE164`, `countryCode`, `dateOfBirth`, `acceptedTermsAt`, `acceptedTermsVersion` | Stored in local PostgreSQL; standard peer profile DTO omits phone and DOB; admin member list masks phone. | Not specified; Review required | Not specified; Review required before onboarding beyond local development. |
| Authentication material | `OtpChallenge.phoneE164`, `codeHash`, `salt`; `RefreshSession.tokenHash`; `AdminAccount.email`, `passwordHash`, `passwordSalt` | OTP and admin password hashes use scrypt; refresh tokens are HMAC-hashed. Raw user tokens are returned to clients; admin uses password flow. | Not specified; Review required | Not specified. Credential cleanup follows account/session deletion behavior; no independent retention schedule. |
| Profile and presence | `User.nickname`, `avatarUrl`, `bio`, `languages`, `interests`, `lastSeenAt` | Safe profile DTO exposes profile fields and online state, not account identifiers. | Not specified; Review required | Not specified. |
| Member communications | `ChatMessage.body`, `RoomMessage.body`, `Notification.title/body` | Plain text in local PostgreSQL; chat is limited to accepted unblocked friends, room chat to active members. No media transport or attachment endpoint is present. | Not specified; Review required | Not specified; messages are removed through applicable account/room/conversation cascades, but production retention is unset. |
| Safety and moderation | `SafetyReport.category/details/status`, `UserBlock.reason`, admin moderation audit metadata | User can report/block; admin roles can review reports; block actions are immediate in local flows. | Not specified; Review required | Not specified; moderation case, evidence, appeal, and audit retention rules are absent. |
| Social and activity metadata | Friend requests, conversations, call participants/status/timestamps, room membership, games, speaker requests | Stored as structured metadata; call rows contain lifecycle metadata only, not audio/video. | Not specified; Review required | Not specified. |
| Creator application | `CreatorApplication.displayName`, `introduction`, `status` | Local application and role-gated review; no identity or banking documents are collected. | Not specified; Review required | Not specified. |
| Demo financial simulation | `LedgerEntry`, `DemoCreditGrant`, `VirtualGift` | Transactional demo ledger; `DEMO_UCOINS` is disclosed as simulated with no cash value and no purchase/redemption/payout. | Not specified; Review required | Not specified. No financial record retention/reconciliation policy. |
| Local secrets and exports | `.env` configuration; user-generated export JSON; optional local backup | `.env` is ignored by Git; exports are shared only after member action; backups may contain personal data. | Not specified; Review required | Not specified; protect local files and delete temporary artifacts when no longer needed. |

## Required decisions

- Assign approved classifications and access/handling rules for each data group.
- Define encryption in transit and at rest, masking, key management, log redaction, and breach response.
- Define retention/deletion for records, audit metadata, local backups, exported copies, and operational logs.
- Complete jurisdiction-specific privacy, age-assurance, and community-safety review before production onboarding.

No user-row values were used to generate the database column inventory. See [sensitive data inventory](../database/SENSITIVE-DATA-INVENTORY.md) for the full structural field list.
