# Temporary QA creator access

This development-only capability lets one explicitly selected QA account appear in creator discovery and use the existing creator and Radio host flows during a short QA window. It does not write `CreatorApplication` approval, alter identity verification, set presence, start a room, or create listeners. Profile discovery uses the account's saved profile and the real presence/call eligibility fields.

The API accepts an assignment only when all conditions are true:

- the configured account ID exactly matches the authenticated account;
- the account is active, adult by its saved date of birth, and has `qaTestAccount=true`;
- the exact account ID is also present as an existing QA account in the protected `QA_OTP_CREDENTIALS_FILE` allowlist (an enrollment-only entry is not sufficient);
- `NODE_ENV` is not `production`;
- the current time is at or after the configured start and before expiry;
- the window is valid and no longer than seven days.

## Apply after integration

1. In the protected QA database, use the approved account audit procedure to resolve the exact user ID from suffix `1681`; verify `qaTestAccount=true`. Do not select an account by display name, and do not use the other same-name account.
2. In the isolated QA API environment only, set `QA_TEMP_CREATOR_USER_ID` to that verified ID, `QA_TEMP_CREATOR_STARTS_AT` to the approved UTC start, and `QA_TEMP_CREATOR_EXPIRES_AT` to an approved UTC time no more than seven days later. Prefer a 24-hour window for this one-off QA assignment. Do not add these values to a shared `.env.example`, production secrets, or app client configuration.
3. Restart the QA API and verify the account appears with a temporary QA label in Spotlight and creator discovery. This assignment permits the existing creator/Radio host eligibility flow only while its guards pass; it does not grant a persisted creator role or start a live room. Real audio requires verified RTC readiness and explicit user action. Connect Rooms remain on the normal authenticated, manual create/join flow; this assignment does not add a member or fabricate hosting.
4. Revoke early by removing all three variables and restarting the QA API. Otherwise access stops automatically at the expiry timestamp. Confirm that Spotlight no longer returns the account and that host endpoints reject it. Any already-issued LiveKit host token can remain valid until its existing five-minute TTL ends; the user cannot renew it after revocation or expiry.

Do not create or approve a persisted creator application for this temporary assignment. The normal admin-approved creator path remains unchanged for other accounts.
