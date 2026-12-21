# Initial API contract

**Status:** Local contract inventory; provider and production flows are not verified
**Base path:** `/api/v1`
**Type source:** [`packages/contracts/src/index.ts`](../../packages/contracts/src/index.ts)
**OpenAPI UI:** `/docs` (outside the `/api/v1` route prefix)

| Method | Path | Purpose | Auth |
|---|---|---|---|
| POST | `/auth/otp/request` | Request OTP through the local development adapter | No |
| POST | `/auth/otp/verify` | Verify OTP, enforce 18+, create session | No |
| POST | `/auth/refresh` | Rotate refresh token and issue access token | Refresh token |
| POST | `/auth/logout` | Revoke current refresh session | Bearer |
| GET | `/me` | Read current user's safe profile | Bearer |
| PATCH | `/me` | Update profile fields, including optional public `locationName` (a user-selected city/region label; raw coordinates are never accepted) | Bearer |
| GET | `/me/export` | Export the caller's account and stored product data; excludes OTP and token hashes | Bearer |
| DELETE | `/me/account` | Immediately delete the caller's account, cascaded data, OTP challenges, and sessions | Bearer |
| GET | `/notifications` | Read the latest 50 in-app friend request/acceptance/direct-message updates; direct-message events contain no message body | Bearer |
| POST | `/notifications/:id/read` | Mark one caller-owned notification as read | Bearer |
| POST | `/notifications/read-all` | Mark all caller-owned notifications as read | Bearer |
| GET | `/admin/reports` | List paginated member safety reports | Admin bearer |
| POST | `/admin/reports/:id/review` | Move a report to REVIEWING, RESOLVED, or DISMISSED and audit the decision | ADMIN or MODERATOR |
| GET | `/admin/users` | List paginated members with masked phone numbers; optional `q` nickname/UUID, `status`, and `developmentSeed` filters | Admin bearer |
| GET | `/admin/users/:id` | Read masked member summary, operational counts, and recent audited access decisions | ADMIN or MODERATOR |
| POST | `/admin/users/:id/access` | Suspend or reactivate a member, revoke sessions on suspension, and audit the transition | ADMIN or MODERATOR |
| GET | `/admin/overview` | Read aggregate operational counts | ADMIN, MODERATOR, SUPPORT |
| GET | `/admin/users` | Read paginated members with masked phone numbers | ADMIN, MODERATOR, SUPPORT |
| GET | `/admin/users/:id` | Read masked member summary, operational counts, and recent access audit events | ADMIN, MODERATOR |
| GET | `/admin/creators` | Read creator applications | ADMIN, MODERATOR |
| GET | `/admin/reports` | Read safety reports and member-supplied details | ADMIN, MODERATOR |
| GET | `/admin/calls` | Read call session metadata | ADMIN, MODERATOR |
| GET | `/admin/rooms` | Read room metadata | ADMIN, MODERATOR |
| GET | `/admin/finance` | Read demo ledger entries and balances | ADMIN |
| GET | `/admin/audit-logs` | Read administrator audit events | ADMIN, MODERATOR |
| GET | `/admin/finance` | Read demo ledger entries and aggregate balances | ADMIN only |
| GET | `/creators/application` | Read the current creator application status | Bearer |
| POST | `/creators/application` | Submit or resubmit a local host application | Bearer |
| DELETE | `/creators/application` | Withdraw a pending creator application | Bearer |
| GET | `/discovery/recommended` | Return profiles with recent presence, at least one enabled call type and no engaged call; exclude the caller and both sides of blocks; optional `limit` (default 20, max 50), repeated or comma-delimited `languages` and `topics` (up to 20 values each, AND across fields, OR within a field) | Bearer |
| POST | `/matches` | Start a mode-specific random match; returns queued, ringing or incoming direction when paired with a queued request | Bearer |
| GET | `/matches/:id` | Read match state | Bearer |
| GET | `/calls` | Read current user's call history | Bearer |
| GET | `/calls/:id` | Read current user's call | Bearer |
| GET | `/calls/:id/media-token` | Issue a short-lived local LiveKit token to a participant in an active call | Active call participant |
| POST | `/calls/:id/accept` | Accept a pending call | Bearer |
| POST | `/calls/:id/end` | End an active call | Bearer |
| POST | `/calls/:id/cancel` | Cancel a queued/ringing call | Bearer |
| POST | `/safety/reports` | Report another user | Bearer |
| POST | `/safety/blocks/:userId` | Block another user | Bearer |
| GET | `/safety/blocks` | List the authenticated owner's blocked accounts with profile-safe fields only | Bearer |
| DELETE | `/safety/blocks/:userId` | Remove the authenticated owner's block; repeated requests are idempotent | Bearer |
| GET | `/friends` | Read accepted friends and visible pending requests | Bearer |
| POST | `/friends/requests` | Send an idempotent friend request | Bearer |
| POST | `/friends/requests/:id/accept` | Accept an incoming request | Bearer |
| DELETE | `/friends/requests/:id` | Decline incoming or cancel outgoing request | Bearer |
| GET/POST | `/conversations` | List or create a direct conversation between accepted friends | Bearer |
| GET/POST | `/conversations/:id/messages` | Read paginated messages or send text | Bearer |
| GET/POST | `/rooms` | List live local-simulation rooms (optional case-insensitive `language`, 2–32 characters) or create a room | Bearer |
| GET | `/rooms/:id` | Read room and active participants | Bearer |
| POST | `/rooms/:id/join` | Join as a listener | Bearer |
| POST | `/rooms/:id/leave` | Leave, or end the room when the host leaves | Bearer |
| POST | `/rooms/:id/speakers/:userId` | Host promotes an active listener (maximum six speakers including host) | Bearer |
| GET | `/rooms/:id/speaker-requests` | Host reads pending listener requests in queue order | Room host |
| GET | `/rooms/:id/speaker-requests/mine` | Active listener reads their current request state | Active room member |
| POST | `/rooms/:id/speaker-requests` | Active listener requests a speaking slot; a declined request may be renewed | Active listener |
| DELETE | `/rooms/:id/speaker-requests/mine` | Cancel the current pending request | Request owner |
| POST | `/rooms/:id/speaker-requests/:requestId/accept` | Host approves a request and promotes the listener if a speaker slot is open | Room host |
| POST | `/rooms/:id/speaker-requests/:requestId/decline` | Host declines a pending request | Room host |
| POST | `/rooms/:id/end` | Host ends room | Bearer |
| GET | `/rooms/:id/messages` | Read the latest 50 room messages in chronological order | Active room member |
| POST | `/rooms/:id/messages` | Send a trimmed 1–1000 character text message | Active room member |
| GET | `/wallet` | Read DEMO_UCOINS ledger balance and latest entries, with explicit non-monetary flags | Bearer |
| POST | `/wallet/demo-grant` | Claim one idempotent 100-credit local development grant | Bearer, development only |
| GET | `/rooms/:id/gifts/catalog` | Read the fixed local gift catalog | Active room member |
| GET | `/rooms/:id/gifts` | Read recent gifts in a live room | Active room member |
| POST | `/rooms/:id/gifts` | Send an idempotent demo-credit gift between active room members | Active room member |
| GET | `/rooms/:id/games` | Read the latest ten completed trivia games and team results | Active room member |
| GET | `/rooms/:id/games/current` | Read the latest trivia session and current scoreboard; correct answer is hidden until reveal | Active room member |
| POST | `/rooms/:id/games/trivia/start` | Host starts five persisted 25-second trivia rounds for 2–12 current room participants | Room host |
| POST | `/rooms/:id/games/trivia/answer` | Submit one answer choice (0–3) for the open round; each player may answer once | Rostered game player |
| POST | `/rooms/:id/games/trivia/next` | Host advances after every player answers or the server deadline expires | Room host |
| POST | `/admin/auth/login` | Admin sign-in; token held in memory by the admin UI | No |
| GET | `/admin/overview` | Ledger-backed/DB-backed operational counts only | Admin Bearer |
| GET | `/admin/users` | Paginated user records | Admin Bearer |
| GET | `/admin/creators` | Paginated creator records | Admin Bearer |
| POST | `/admin/creators/:id/review` | Approve or reject a pending creator application; ADMIN and MODERATOR only; decision is audited | Admin Bearer |
| GET | `/admin/audit-logs` | Read recorded administrator decisions | Admin Bearer |
| GET | `/admin/reports` | Paginated moderation reports | Admin Bearer |
| GET | `/admin/calls` | Paginated call records | Admin Bearer |
| GET | `/admin/rooms` | Paginated room records | Admin Bearer |
| GET | `/admin/finance` | DEMO_UCOINS ledger totals and entries with no-cash-value metadata | Admin Bearer |

Local OTP behavior must be visibly marked and must not be enabled in production. A `developmentCode`, when used for a local-only demo, must only be returned when `NODE_ENV=development` and the `LOCAL_OTP_EXPOSE_CODE=true` flag is enabled; it must never be sent in production. Standard wire DTOs omit date of birth and phone number; the authenticated owner's `/me/export` response includes these fields by design. Creator applications store a host name and short introduction only; this local flow does not collect identity or banking documents. ADMIN and MODERATOR roles can approve or reject pending applications; each decision and resulting state is written to the administrator audit log in the same transaction. Administrator read access is role-scoped on the server: SUPPORT can read only aggregate overview and member rows with masked phone numbers, MODERATOR can read operational, safety, and audit records, and only ADMIN can read finance ledger rows and balances. See [administrator read authorization](admin-read-authorization.md) for the full matrix. Direct chat is plain text stored locally and is limited to accepted, unblocked friend pairs; after a successful send, the recipient gets a generic inbox event with no message content. Room chat is plain text stored locally, limited to active room members, and read through a latest-50 endpoint. Push delivery (only the in-app friend request/acceptance/direct-message inbox is implemented), production retention, content filtering, and encryption design are deferred. See [blocked accounts](blocked-accounts.md) for owner scoping, response fields, idempotent unblock behavior, and mobile states. Room endpoints return `provider: LOCAL_SIMULATION`; rooms, speaking requests, and trivia do not request microphone access or transmit audio/video. Speaker requests are stored per room/listener, require host approval, and are promoted transactionally only while a speaker slot remains. Trivia uses a fixed five-question server catalog, stores roster, balanced team assignments, and scores in `RoomGame`/`RoomGamePlayer`, and stores one answer per rostered user and round in `RoomGameAnswer`. The server reveals the correct option only after all rostered players answer or the round deadline passes. Completed room history retains the latest ten results with winning team and scores. Wallet and room gifts use local-only `DEMO_UCOINS`; one grant per account and both sides of every gift transfer are recorded in the ledger, with the transfer and gift record created in one serializable transaction. Gift sends require both accounts to be active room members and unblocked, and use a sender-scoped idempotency key. Credits have no cash value and cannot be purchased, redeemed, or paid out. Mobile refreshes room chat, speaking requests, gifts, and game state through authenticated polling; no WebSocket events are emitted.

Mobile login submits valid phone numbers in E.164 format. OTP verification also requires a date-only birth date, age confirmation, and separate Terms and Privacy acceptance flags. Consent versions are configured with `TERMS_VERSION` and `PRIVACY_VERSION`. The local OTP adapter limits requests by phone and network address in process memory. See [mobile login and account creation](mobile-login.md) for request bodies, field validation, database columns, security controls, and verification boundaries.

## Mobile release notes

Release notes are database records, never bundled copy. The additive release-notes migration starts with no records. Store the actual release UTC instant (or an equivalent explicit ISO 8601 offset), platform, app version, build identifier, fixes and improvements for each release. An app version and build identifier are unique together per platform.

- Public: `GET /api/v1/release-notes?platform=IOS&limit=20` (also `ANDROID`). Default limit 20; max 50. Successful response is `{data: [...]}`, newest release first, containing only `platform`, `appVersion`, `buildId`, `releasedAt`, `fixes`, and `improvements`. A platform with no published notes returns an empty list. There is no public visibility filter; unexpected query parameters are rejected.
- Admin: `GET` and `POST /api/v1/admin/release-notes` require active `ADMIN` authorization. Create accepts the public fields plus optional `channel` (`PRIVATE_QA` by default, or `PUBLIC`). Creation is never publication.
- Admin: `PATCH /api/v1/admin/release-notes/:id/publication` accepts `{"published":true}` or `{"published":false}`. Private QA records cannot be published. For a public release scheduled in the future, a published record remains invisible until its release time. Writes and admin audit records are transactional.
