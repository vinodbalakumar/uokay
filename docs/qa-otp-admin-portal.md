# Development QA code portal

The admin portal can issue a temporary sign-in code only when the API is running in `development`, the signed-in account is the exact UUID configured as `QA_OTP_OWNER_ADMIN_ID`, and the account is an active QA user whose identity matches the protected `QA_OTP_CREDENTIALS_FILE`. If the owner setting or protected file is missing, the feature fails closed. The normal admin login, role checks, bearer-token guard, CORS rules, and admin bootstrap behavior remain in place.

The portal offers only the approved account suffixes `1680`, `1681`, and `1682`. It never accepts a phone number from the browser. The first two suffixes require a protected credential entry bound to an existing active QA account with recorded terms acceptance. Suffix `1682` may instead use an explicit pending-enrollment credential from the protected store; issuing its challenge does not create or update a user. The existing mobile verification path still requires age confirmation and explicit Terms and Privacy acceptance before account creation. Ordinary accounts, changed bindings, and non-`ADMIN` roles are denied.

Issuance creates a cryptographically random six-digit challenge with a five-minute expiry. The existing verification path enforces five attempts and one-time consumption. A transaction-scoped advisory lock prevents concurrent active codes for the same account. Challenge creation and the `QA_OTP_CODE_ISSUED` administrator audit event commit together. The audit records only the account suffix and expiry; the raw code is never written to the database, audit metadata, URL, or application logs.

The owner-only API returns codes over the existing authenticated bearer-token admin API with `Cache-Control: no-store` and no cookie credentials. The admin session is held in React memory and requests attach it as an `Authorization` header; the API uses `credentials: false`, so these routes do not rely on ambient cookies. The React portal keeps the displayed code in component memory only and clears it on expiry or when the section unmounts. The web UI hides the section for other roles and for admin sessions that the API does not explicitly identify as the configured owner. The API repeats this authorization for every request.

## Development rollout requirements

1. Confirm the exact existing owner admin UUID through the approved local owner process, then set `QA_OTP_OWNER_ADMIN_ID` only in the development API runtime configuration. Do not put the UUID or any credential in source control.
2. Keep the QA credential store on its existing protected mount. Verify the first two approved bindings against existing QA accounts and, if suffix `1682` is pending, verify only its explicit enrollment entry. Do not create accounts or accept terms on anyone's behalf.
3. Before restarting the API, verify the deployment will skip startup admin provisioning so `ADMIN_EMAIL` and `ADMIN_PASSWORD` cannot reset or reactivate an account. Preserve all current admin state.
4. Deploy the API and admin portal together only to development. Do not enable a fixed shared code, SMS fallback, production access, or any public authentication bypass.
5. Verify that an owner admin can list the three suffixes and issue once; ordinary admins and non-admin roles receive 403; the response is non-cacheable; the audit excludes the code; and the challenge expires, counts failed attempts, and is consumed once through the normal OTP flow.

No schema migration is required. The implementation only uses the existing `otp_challenges` and `admin_audit_logs` tables. No live configuration, account, or session changes were made while preparing this source change.
