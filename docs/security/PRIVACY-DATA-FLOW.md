# Privacy data flow

**Scope:** current local application paths. This documents known data movement from source code/schema; external provider flows are not configured. Retention and legal bases are **Not specified / Review required**.

```mermaid
flowchart LR
  Member[Member device / browser] -->|phone and OTP request| API[Local UOkay API]
  API -->|salted challenge hash| DB[(Local PostgreSQL)]
  Member -->|OTP, self-declared DOB, terms acceptance| API
  API -->|account, consent timestamp, refresh-token hash| DB
  Member <-->|bearer-authenticated profile, discovery, friends, inbox| API
  API -->|profile, relationships, notifications| DB
  Member <-->|plain-text chat and room messages| API
  API <-->|messages and room records| DB
  Member <-->|call lifecycle metadata only| API
  API <-->|simulated call state; no media| DB
  Member <-->|DEMO_UCOINS and room gifts| API
  API <-->|transactional demo ledger| DB
  Member -->|explicit export request| API
  API -->|JSON export to client/share sheet| Member
  Member -->|explicit deletion request| API
  API -->|cascades owned rows; redacts creator audit target| DB
```

## Flow inventory

| Flow | Data in scope | Storage / recipients | Current control | Retention / unresolved issue |
|---|---|---|---|---|
| Local OTP registration | Phone, six-digit code input, self-declared DOB, terms acceptance | OTP challenge hash/salt and expiry; user phone, DOB and consent timestamp/version | DTO validation, scrypt challenge hash, short expiry, attempt and request limits; under-18 self-declared DOB is denied | OTP delivery and verified contact are not configured; age assurance and lawful consent wording are Review required. |
| Session | Access JWT and refresh token | Access token held by client; native client uses SecureStore; refresh-token hash in PostgreSQL | 15-minute access JWT; refresh rotation; revoke on logout/suspension/deletion | Web tokens are memory-only; device compromise/key rotation policy not assessed. |
| Profile and discovery | Nickname, avatar URL, bio, languages, interests, online state | `User` row; limited profile DTO sent to eligible clients | Phone/DOB omitted from peer profile; blocked/unavailable profiles excluded | Public visibility rules beyond current local endpoints are Not specified. |
| Friend requests and notifications | Relationship status and fixed friend-event notification text | PostgreSQL friend request and owner-scoped notification rows | Owner checks; duplicate suppression; block-aware relation checks | Push delivery is not configured; notification retention Not specified. |
| Direct and room chat | Member-entered plain text; sender/time/room/conversation metadata | `ChatMessage`, `RoomMessage` in local PostgreSQL; sent to authorized conversation or room members | Accepted friend pair required for direct chat; active room membership required for room chat; blocks deny access | Encryption-at-rest, end-to-end encryption, content moderation, retention, and legal basis are Not specified. |
| Safety and moderation | Report category/details, block reason, review status, admin decision metadata | Local PostgreSQL reports/blocks/audit log; details visible to authorized admin roles | Role-gated review; transactions and audit records for admin decisions; block removes shared calls/room membership | Evidence handling, staff process, appeal, and retention are Not specified. |
| Calls and rooms | Call state, participants, timestamps; room participants and game state | Local PostgreSQL; active call media passes through the local LiveKit server | Call token endpoint requires an active call participant; one-to-one audio/video requests device permissions; rooms remain `LOCAL_SIMULATION` | Call recording/transcription is not implemented. Local development media is not retained by UOkay; production RTC, retention and legal review are not configured. |
| Demo wallet and gifts | Simulated credit units, direction/reason, gift recipient and event | Local transactional ledger and gift rows | Fixed server-side catalog, idempotency, serializable transaction, positive amount checks; no real-money path | No cash value, purchase, redemption, payout, or refund. Financial/accounting legal treatment remains Review required. |
| Account export | Account/profile, safe session metadata, calls, safety, friends, messages, creator, rooms, games, demo wallet and notifications | Authenticated JSON response; user chooses share destination | Owner-scoped export; excludes token/password/OTP hashes; mobile requires explicit action | Copies saved by user or OS are outside app control. |
| Account deletion | Account ID and associated rows | Immediate serializable database transaction; creator-audit target redacted; FK cascades remove account-owned records | Deleted access session no longer passes guard; integration smoke covers deletion and token invalidation | Backups, logs, and previously exported copies are not purged. Retention/purge obligations are Not specified. |

## External transfers

No Agora, SMS, Cashfree, app-store billing, Firebase push, external storage, or KYC provider is configured. No provider webhook or media data flow is active. The local API is HTTP development traffic; production TLS, privacy notice, lawful basis, cross-border transfer analysis, and data-subject request operations are **Review required**.
