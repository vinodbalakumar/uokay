# UOkay MVP product requirements

**Status:** Initial implementation baseline
**Updated:** 2026-12-12

## Product intent

Help adults find low-pressure, language-aware conversations through one-to-one audio/video and social experiences. UOkay is an original product, not a clone. The first implementation proves the authenticated conversation loop locally before adding real providers or monetization.

## Business requirements

| ID | Requirement | Acceptance evidence | Status |
|---|---|---|---|
| BR-AGE-001 | Admit only users who meet the 18+ eligibility rule | Server-side age boundary tests; eligibility and consent persisted | In progress |
| BR-SAFETY-001 | Let users report and block others from a profile/call | Authenticated API and UI; blocked users are excluded from discovery and matching | In progress |
| BR-PRIVACY-001 | Minimize personal data and avoid storing call media | Data inventory; no media recording/transcription path; authenticated export and account deletion flows | Local implementation and export/delete integration smoke pass; operational retention and UI visual review remain |
| BR-NOTIF-001 | Keep members informed about friend activity | Authenticated, persistent in-app request/acceptance inbox; no unconfigured push claims | Local inbox verified; push delivery and visual review remain pending |
| BR-MODERATION-001 | Let authorized staff review and close member safety reports | ADMIN/MODERATOR-only report state transitions; each decision is audited | Local review and resolution flow verified; production moderation procedures remain pending |
| BR-ACCESS-001 | Let authorized staff suspend and restore member access | ADMIN/MODERATOR-only ACTIVE/SUSPENDED transitions; suspension revokes sessions; each change is audited | Local member access lifecycle verified; operational appeal procedures remain pending |
| BR-LOCAL-001 | Run the MVP locally without third-party credentials | Compose, migration, health, and client connectivity evidence | In progress |
| BR-OPERATIONS-001 | Keep production deployment and real-money flows disabled | Config validation and no production provider credentials/actions | In progress |

## Functional requirements

| ID | Requirement | Acceptance criteria | Priority | State |
|---|---|---|---|---|
| FR-AUTH-001 | Phone OTP sign-in through a local adapter | Request, verify, rate limit; local-only code exposure is opt-in; sessions can rotate/revoke | P0 | In progress |
| FR-AUTH-002 | Adult eligibility and consent | Server validates date of birth; under-18 requests are denied; terms acceptance is timestamped | P0 | Local server gate verified; age is self-declared, identity assurance pending |
| FR-PROFILE-001 | Profile creation/edit | Nickname, bio, languages, interests; validation and safe response DTO | P0 | In progress |
| FR-DISCOVERY-001 | Language/interests discovery | Paginated eligible candidates; excludes self, blocked, and unavailable accounts | P0 | In progress |
| FR-CALL-001 | Audio/video match request and lifecycle | API-backed local match and persisted call history, incoming/outgoing accept/cancel/end, one-to-one LiveKit audio/video | P0 | Local LiveKit and authenticated media-token path wired; browser/native two-device call verification remains pending |
| FR-SAFETY-001 | Report and block | Reports persist with category; block applies immediately to discovery and future matching | P0 | In progress |
| FR-ADMIN-001 | Admin sign-in and operational visibility | No bypass; role-gated API; empty state when DB has no records; finance numbers come only from ledger | P1 | In progress |
| FR-SOCIAL-001 | Friends and messaging | Friend requests, durable direct text messages, unread state, and block integration | P1 | Local slice implemented and HTTP-verified; UI/device review pending |
| FR-ROOMS-001 | Live audio rooms | Local room lifecycle, host/speaker/listener state, member-only text chat, and host-reviewed speaking requests; audio transport, moderation controls, and co-hosting remain future work | P1 | Room, chat, and speaking-request lifecycle locally HTTP-verified; no media |
| FR-GAME-001 | Room trivia game | Authenticated room membership; host starts and advances five timed rounds; each rostered player answers once per round; correct answers score one point; correct answers stay hidden until all answer or time expires; scores persist and rejoining restores the game | P1 | Local room-game slice implemented and HTTP-verified; mobile UI visual review remains pending |
| FR-WALLET-001 | Demo UCoins ledger and room gifts | Local-only simulated credits with explicit no-cash-value disclosure; one grant per account; atomic ledger-backed gift transfers and idempotency; no purchases, redemption, or payouts | P1 | Local slice implemented; API smoke, tests, typecheck, lint, and builds pass; visual review pending |
| FR-CREATOR-001 | Creator host application and review | Members submit/withdraw/resubmit a short application; ADMIN/MODERATOR can approve or reject; each review is audit logged; no KYC or financial details collected | P1 | Implemented locally; authenticated integration verification pending |
| FR-PRIVACY-001 | Export and delete account data | Authenticated export covers account and stored product records but excludes credential hashes; confirmed delete removes account-owned records, OTP challenges, and sessions | P1 | Local HTTP export/deletion and session invalidation verified; authenticated UI visual review pending |
| FR-NOTIF-001 | In-app notifications | Authenticated inbox stores friend request and acceptance updates; owner can mark one or all read; records are included in account export and cascade on deletion | P1 | Local inbox and HTTP lifecycle verified; push delivery and visual review remain pending |
| FR-MODERATION-001 | Admin report moderation | ADMIN/MODERATOR can move reports to REVIEWING, RESOLVED, or DISMISSED; terminal reports cannot be changed and decisions are audited | P1 | Local admin HTTP lifecycle and audit verification pass; authenticated visual review pending |
| FR-ACCESS-001 | Member access management | ADMIN/MODERATOR can suspend an ACTIVE member or reactivate a SUSPENDED member; suspension revokes sessions; DELETION_PENDING cannot be changed by this flow | P1 | Local admin HTTP lifecycle, access/refresh invalidation, idempotency, and audit checks pass; visual review pending |

## Non-functional requirements

- NFR-SEC-001: All state-changing APIs require authentication and authorization; validate inputs at the boundary.
- NFR-SEC-002: Passwords and opaque refresh tokens are stored as salted hashes; use bounded access-token lifetimes and session revocation.
- NFR-PRIV-001: Do not log OTPs, auth tokens, DOB, full phone numbers, message content, or payment secrets.
- NFR-REL-001: API returns explicit error codes and the clients display loading, empty, offline, and failure states.
- NFR-RESP-001: Mobile supports compact widths from 320 logical units through tablet layouts; touch targets meet platform guidance.
- NFR-ACC-001: Respect safe areas, text scaling, focus order, contrast, and reduced motion.
- NFR-PERF-001: Paginate discovery and history; avoid unbounded lists and retries.
- NFR-OPS-001: Local services have health checks; startup and shutdown commands are documented; UOkay infra is isolated from unrelated services.

## Explicit exclusions for this local MVP

Real-money payments, actual payouts, live provider billing, production deployment, public app-store distribution, call recording, automatic transcription, and production customer data are excluded. Provider-shaped interfaces may exist, but simulated providers must be labeled as such.
