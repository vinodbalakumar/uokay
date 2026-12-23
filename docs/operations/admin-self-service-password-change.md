# Admin self-service password change

## Behavior and safety

The authenticated administrator can change only their own password at `POST /api/v1/admin/auth/change-password`. The request body contains current, new, and confirmation fields; it contains no administrator identifier. The API verifies the current password with the existing scrypt verifier, requires a distinct 16–256 character replacement, applies a per-process limit of five attempts per 15-minute window, and uses a transaction with a compare-and-update condition on the prior active account hash and salt. The attempt count is reserved before asynchronous password verification so concurrent requests cannot race the limit. The same transaction writes `ADMIN_PASSWORD_CHANGED` with `method: self_service`; neither the audit event nor the response contains a password, salt, hash, JWT, or other account identifier supplied by the caller.

Admin JWTs now carry an HMAC credential-version claim derived from the current password hash. The authenticated guard compares that claim to the active account on every request. A successful change therefore invalidates every previously issued Admin JWT immediately; the user must sign in again. Existing Admin JWTs issued before this change do not carry the version claim and require a fresh sign-in after the API rollout. Regular member tokens and their authentication flow are unchanged. No database schema migration is required.

The Admin Settings form uses browser password-autofill hints, accessible show/hide controls, and keeps values only in component memory. It clears all fields after a success or failure and returns the administrator to sign-in after a successful change. The browser never persists the password values.

## Tests

- API service tests cover current-password verification, minimum length, confirmation, distinctness, throttling, atomic compare-and-update, stale/racing updates, and secret-free audit metadata.
- API guard tests cover matching credential versions and rejection of missing or stale versions.
- Admin API client and navigation tests cover the authenticated endpoint contract and Settings visibility.
- No real account password was changed by these tests.

The throttle is in process memory and applies to the single API instance in the current development stack. A multi-instance deployment would need shared rate-limit state.

## Development rollout gates

Deploy only the API and Admin images for the reviewed source commit. Before recreating the API, verify the existing protected development runtime still has admin bootstrap inputs disabled; `AdminAuthService` intentionally provisions or resets an account when both bootstrap values are configured at startup. Keep the existing QA account allowlist, owner binding, and credential file unchanged. Preserve the previous API and Admin images for rollback. After deployment, verify API health, public Admin HTML/JS/CSS, and that the password-change route returns 401 without a bearer token. Do not verify by changing a real account password.

## Verified development deployment

- Source commit pushed to `origin/develop`: `251d0f4078b8a0752164d41ded67f02583a21110`.
- API image `uokay-api-private-qa:251d0f4`, image ID `sha256:4570dfe0b862f77d481ae4a97ad46681fdfc7dd85d4aa7e6ddd358373fc62376`; container started 2026-12-22 20:20:53.785 Phoenix.
- Admin image `uokay-local-admin:251d0f4`, image ID `sha256:edb5173bd8bc241db93eb1e5eb658db680a23180fc4adc2141b3bb8575bb3a49`; container started 2026-12-22 20:21:08.177 Phoenix.
- Public `/admin/` returned 200; linked JavaScript and CSS under `/admin/assets/` returned 200 and contained the Settings and QA-code UI. Public `/health` returned 200 and the API container was healthy.
- Unauthenticated `POST /api/v1/admin/auth/change-password` and `GET /api/v1/admin/qa-otp/targets` returned 401.
- Before the API recreation, the existing development container had both admin bootstrap inputs empty. The QA owner binding and account configuration were preserved. No database migration or account password change was performed. Only API and Admin containers were recreated; the gateway and other services were left running.
- Rollback images remain available as `uokay-api-private-qa:89c23d3` and `uokay-local-admin:f1feb6f`.

The authenticated password change was not submitted against a real account. Synthetic API/service and guard tests passed; a real administrator must enter their current and new passwords through the Admin Settings page. Existing Admin tokens issued before this rollout require a fresh sign-in because they do not contain the new credential-version claim.

### Concurrent-attempt limiter hardening

- Source commit `c762bdd548f492f499217a541fa17569a3dbfc8f` pushed to `origin/develop`.
- API-only follow-up image `uokay-api-private-qa:c762bdd`, image ID `sha256:ea178bae0df7afb4dc0d3caa4996d5453cfe0694a80c5387338285326ae9edbf`; container started 2026-12-22 20:29:58.316 Phoenix. Admin remained on `uokay-local-admin:251d0f4`.
- The focused API suite passed 8 tests, including ten simultaneous requests: five attempts were processed and five were throttled before password verification. API typecheck and the pinned Prisma/Nest image build passed.
- After the API-only update, public Admin HTML, both linked assets, and `/health` returned 200; unauthenticated password-change and QA-target requests returned 401. The API container is healthy and both bootstrap inputs remain empty.
- No account password was changed and no database migration or other service restart occurred.
