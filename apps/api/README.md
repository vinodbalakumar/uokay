# UOkay API

The public website uses `POST /api/v1/public/contact-inquiries` and `POST /api/v1/public/account-deletion-requests`. Both require validated JSON, support a `website` honeypot field, and share a five-submissions-per-hour source limit. Source IPs are HMAC-hashed with the configured access secret; raw addresses are not stored in the request tables.

Staff review requests through the admin API. Account deletion form submissions record intent only; they do not invoke account deletion. See [public website and support intake](../../docs/architecture/public-website.md) for payloads, CORS, retention, and production limits.

NestJS 12 development API for the UOkay local monorepo. This build is intentionally local-only. It refuses to start with `NODE_ENV=production`; provider integrations, production onboarding, real payments, and real payouts are not implemented.

## Requirements and setup

- Node.js 24.11 or later.
- PostgreSQL 15 or later.
- `DATABASE_URL` for the local `uokay` database.
- Root pnpm workspace dependencies installed.

From the repository root:

```powershell
pnpm docker:up
pnpm --filter @uokay/api db:generate
pnpm --filter @uokay/api exec prisma migrate dev --name init
pnpm --filter @uokay/api db:seed
pnpm dev:api
```

The API listens on `http://localhost:8080`; health is at `/health` and OpenAPI UI at `/docs`. Local audio/video call tokens are issued by `GET /api/v1/calls/:id/media-token` only to participants in an active call.

## Authentication behavior

- No SMS delivery provider is implemented. OTP requests fail closed with `OTP_DELIVERY_UNAVAILABLE` unless an owner explicitly supplies a protected `QA_OTP_CREDENTIALS_FILE` for `NODE_ENV=development`.
- A QA credentials file may contain at most 20 entries, each binding one existing QA phone number and exact user ID to a distinct 32-byte random Base64URL credential. The database user must also have `qaTestAccount=true`; new accounts and ordinary accounts are refused. The credential is never returned by the API. Keep this file outside the repository, readable only by the API service identity, and provision it through an approved secret-handling process; never put codes in `.env`, command arguments, logs, or chat.
- QA credentials are accepted by the mobile QA form only when the API returns `QA_SIMULATION`; normal OTP remains six digits. The legacy broad integration scripts that create random users from a shared code are disabled and need synthetic fixtures before they can be used again.
- A QA challenge expires after five minutes, is single-use, and permits at most five guesses. Requests retain the local limiter of four per phone in 15 minutes plus a 30-second resend delay. Limiter state is process-local, so it is not suitable as a distributed production limiter.
- Age is checked on the server using UTC calendar dates. The exact date of birth and phone number are never returned in user profile DTOs.
- Access tokens last 15 minutes. Refresh tokens are random opaque values, stored only as HMAC hashes, rotate on use, and can be revoked by logout. Each API request confirms the session remains active.
- Development access-token signing keys are process-random when `JWT_ACCESS_SECRET` is missing or left at the example placeholder; tokens then become invalid after an API restart.

## Local administrator

Admin login is at `POST /api/v1/admin/auth/login`. Set both `ADMIN_EMAIL` and a unique `ADMIN_PASSWORD` (at least 16 characters) in the local `.env`; if configured, the password is scrypt-hashed in PostgreSQL. No default account and no authentication bypass are created. Admin tokens expire after 15 minutes; all read-only admin endpoints verify the account remains active.

The read-only endpoints are:

- `GET /api/v1/admin/overview`
- `GET /api/v1/admin/users`
- `GET /api/v1/admin/users/:id` (ADMIN/MODERATOR only; safe masked summary and access history)
- `GET /api/v1/admin/creators`
- `GET /api/v1/admin/reports`
- `GET /api/v1/admin/calls`
- `GET /api/v1/admin/rooms`
- `GET /api/v1/admin/finance`

List endpoints use `page` (default 1) and `limit` (default 20, maximum 100). User results include a masked phone number only, never date of birth. Finance represents UCoins ledger entries, not currency or cash; values are queried from persisted ledger rows. There are no payment or payout operations.

## Development seed data

`db:seed` is refused when `NODE_ENV=production`. It creates two explicitly marked `isDevelopmentSeed=true` profiles with reserved-looking local-only numbers, no real users, and no external messages. It is safe to rerun. Do not use this script with real customer databases.

## Endpoints

Successful responses use `{ "data": ... }`; failures use `{ "error": { "statusCode", "code", "message" } }`.

- `POST /api/v1/auth/otp/request` and `/otp/verify`
- `POST /api/v1/auth/refresh` and `/logout`
- `GET/PATCH /api/v1/me`
- `GET /api/v1/discovery/recommended?limit=20&languages=English,Hindi&topics=Music,Travel`
- `GET /api/v1/rooms?language=Hindi` (optional case-insensitive persisted-language filter)
- `POST /api/v1/matches`; `GET /api/v1/matches/:id`
- `GET /api/v1/calls` and `/calls/:id`; `POST /api/v1/calls/:id/accept|end|cancel`
- `POST /api/v1/safety/reports`; `POST /api/v1/safety/blocks/:userId`
- `GET/POST /api/v1/rooms`; `GET /api/v1/rooms/:id`; `POST /api/v1/rooms/:id/join|leave|end`; `POST /api/v1/rooms/:id/speakers/:userId`
- `GET /api/v1/friends`; `POST /api/v1/friends/requests`; `POST /api/v1/friends/requests/:id/accept`; `DELETE /api/v1/friends/requests/:id`
- `GET/POST /api/v1/conversations`; `GET/POST /api/v1/conversations/:id/messages`

Discovery filters are optional. `languages` and `topics` accept comma-separated values or repeated query parameters; values are trimmed, deduplicated, and must be 1–32 characters, with up to 20 values per filter. Language matches use `User.languages`, topic matches use `User.interests`, and supplying both requires at least one match in each field. Results still exclude the caller, inactive accounts, and users in either direction of a block. `limit` defaults to 20 and is capped at 50.

Room language filtering is optional. `language` must contain 2–32 non-whitespace characters and matches persisted room language case-insensitively. Results remain limited to live rooms visible to an active caller and exclude rooms hidden by existing block relationships. See [room language filter](../../docs/architecture/room-language-filter.md) and [admin member lookup](../../docs/architecture/admin-member-lookup.md) for API and UI behavior.

Call matching and status are API-backed and persisted in PostgreSQL. Private one-to-one RTC remains disabled until the configured LiveKit service has strict explicit-only room provisioning proven and `LIVEKIT_CALL_ROOMS_EXPLICIT_ONLY=true` is set. See [call RTC QA and deployment gates](../../docs/qa/call-media-rtc-hardening.md). Authorized active calls receive two-minute source-scoped participant tokens; native two-way media remains unverified. `RTC_PROVIDER=local` keeps call rows in signaling-only simulation mode. Rooms persist host, speaker, listener, and ended membership state. With local LiveKit enabled, joined room members can request a short-lived audio-only token; only the host and accepted speakers can publish microphone audio, while listeners are subscribe-only. Room audio has not been verified on a native device. A room supports at most six active speakers including its host. Blocking someone in the same active room removes both blocked-pair memberships from that room.

## Data model and limits

The Prisma schema models users, OTP challenges, refresh sessions, development admins, calls, blocks, reports, friend requests, direct conversations/messages, creator applications, live rooms with participant membership history, and UCoins ledger entries. Chat is plain text stored in the local database, friend-gated, and denied when either user blocks the other. There is no push delivery, encryption-at-rest policy, or production retention policy yet. Creator and ledger tables support read-only admin views; monetization workflows are not implemented here.

## Verification commands

```powershell
pnpm --filter @uokay/api db:generate
pnpm --filter @uokay/api typecheck
pnpm --filter @uokay/api test
pnpm --filter @uokay/api build
```
