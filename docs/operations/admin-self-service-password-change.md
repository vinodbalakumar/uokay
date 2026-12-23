# Admin self-service password change

## Behavior and safety

The authenticated administrator can change only their own password at `POST /api/v1/admin/auth/change-password`. The request body contains current, new, and confirmation fields; it contains no administrator identifier. The API verifies the current password with the existing scrypt verifier, requires a distinct 16–256 character replacement, applies an in-process five-failure/15-minute throttle, and uses a transaction with a compare-and-update condition on the prior active account hash and salt. The same transaction writes `ADMIN_PASSWORD_CHANGED` with `method: self_service`; neither the audit event nor the response contains a password, salt, hash, JWT, or other account identifier supplied by the caller.

Admin JWTs now carry an HMAC credential-version claim derived from the current password hash. The authenticated guard compares that claim to the active account on every request. A successful change therefore invalidates every previously issued Admin JWT immediately; the user must sign in again. Existing Admin JWTs issued before this change do not carry the version claim and require a fresh sign-in after the API rollout. Regular member tokens and their authentication flow are unchanged. No database schema migration is required.

The Admin Settings form uses browser password-autofill hints, accessible show/hide controls, and keeps values only in component memory. It clears all fields after a success or failure and returns the administrator to sign-in after a successful change. The browser never persists the password values.

## Tests

- API service tests cover current-password verification, minimum length, confirmation, distinctness, throttling, atomic compare-and-update, stale/racing updates, and secret-free audit metadata.
- API guard tests cover matching credential versions and rejection of missing or stale versions.
- Admin API client and navigation tests cover the authenticated endpoint contract and Settings visibility.
- No real account password was changed by these tests.

## Development rollout gates

Deploy only the API and Admin images for the reviewed source commit. Before recreating the API, verify the existing protected development runtime still has admin bootstrap inputs disabled; `AdminAuthService` intentionally provisions or resets an account when both bootstrap values are configured at startup. Keep the existing QA account allowlist, owner binding, and credential file unchanged. Preserve the previous API and Admin images for rollback. After deployment, verify API health, public Admin HTML/JS/CSS, and that the password-change route returns 401 without a bearer token. Do not verify by changing a real account password.

Record the exact source commit, image IDs, deploy time, HTTP checks, and rollback tags in this file after rollout. Do not publish a release note until the change is actually deployed and verified.
