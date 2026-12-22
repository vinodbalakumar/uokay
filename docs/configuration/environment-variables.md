# Environment variable inventory

**Updated:** 2026-12-16
**Authority:** Current `.env.example` and application source. Update this table as source usage changes.

| Variable | Module | Purpose | Type | Required | Default | Sensitive | Environment | Validation / failure behavior |
|---|---|---|---|---|---|---|---|---|
| `NODE_ENV` | API | Select runtime safety mode | enum | Yes | `development` | No | all | Unknown value should fail startup |
| `API_PORT` | API | HTTP port | integer | No | `8080` | No | local | Must be 1–65535 |
| `DATABASE_URL` | API | Connection to the system-installed local PostgreSQL database | URL | Yes | none | Yes | local | Must target the approved local UOkay database; fail startup/migrations if invalid or unreachable |
| `VALKEY_URL` | API | Presence/cache endpoint | URL | Yes | none | Potentially | local | Fail health if unavailable; no fallback to other projects |
| `JWT_ACCESS_SECRET` | API | Sign short-lived access tokens | string | Yes | none | Yes | local only | Must be random; production validation must reject placeholder |
| `JWT_ACCESS_TTL_SECONDS` | API | Access-token lifetime | integer | No | `900` | No | all | Positive bounded duration |
| `JWT_REFRESH_TTL_SECONDS` | API | Refresh-token lifetime | integer | No | `2592000` | No | all | Positive bounded duration |
| `ADMIN_WEB_ORIGIN` | API | Allowed admin browser origins | Comma-separated URLs | Yes | `http://localhost:5173` | No | local | CORS allowlist for the secured admin portal |
| `PUBLIC_WEB_ORIGIN` | API | Allowed public website origins | Comma-separated URLs | No | none | No | local | CORS allowlist for public support submission endpoints |
| `VITE_PUBLIC_API_URL` | Website | Public API base including `/api/v1` | URL | No | same origin | No | build-time | Public website API origin; contains no secret |
| `VITE_PUBLIC_SITE_URL` | Website | Canonical public website origin | URL | No | none | No | build-time | Generates absolute sitemap entries only when a verified origin is configured |
| `VITE_SUPPORT_EMAIL` | Website | Verified customer support email | Email | No | unset | No | build-time | Displayed publicly only when configured; do not invent an address |
| `ADMIN_EMAIL` | API | Local admin bootstrap email | email | Yes for local admin login | none | No | local only | Paired with `ADMIN_PASSWORD`; startup refuses a partial pair |
| `ADMIN_PASSWORD` | API | Local admin bootstrap password; stored only as a salted hash | string | Yes for local admin login | none | Yes | local only | Must be >=16 characters; production API is disabled |
| `ADMIN_DISPLAY_NAME` | API | Local admin label | string | No | `UOkay Development Admin` | No | local only | Used only when creating a new local admin account |
| `VITE_API_BASE_URL` | Admin | API base URL | URL | No | local UOkay API | No | local | UI shows connection errors |
| `MOBILE_API_URL` | API/docs | Mobile client API URL | URL | No | `http://localhost:8080` | No | local | Use LAN URL for physical device |
| `EXPO_PUBLIC_API_URL` | Mobile | Public API base URL | URL | No | `http://localhost:8080` | No | local | Publicly bundled; never put secrets here |
| `QA_OTP_CREDENTIALS_FILE` | API | Path to separately provisioned per-account QA credentials | protected file path | No | unset | No | development/test only | Absent or invalid configuration makes OTP requests fail closed; credentials must be outside the repository and ACL-protected |
| `PAYMENTS_MODE` | API | Select payment adapter | enum | Yes | `local` | No | local | Production mode disabled |
| `RTC_PROVIDER` | API/mobile | Select RTC adapter | enum | Yes | `local` | No | local | `local` is simulation, not verified media calling |
| `LIVEKIT_CALL_ROOMS_EXPLICIT_ONLY` | API | Explicit operator opt-in for private call media after strict server/room compatibility verification | boolean | No | false | No | false | Leave false until [RTC QA gates](../qa/call-media-rtc-hardening.md) pass |
| `MATRIMONY_ENABLED` | API | Enable Matrimony endpoints | boolean | No | `false` | No | local only | Keep false until product approval; disabled routes return `FEATURE_DISABLED` |

No actual secret values are documented here. Source-level config validation remains to be verified.
