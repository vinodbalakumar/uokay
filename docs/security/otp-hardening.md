# OTP hardening candidate

**Status:** Isolated local candidate based on `97cf79f6d89093cb6f7bdeb3c6e8008e0db5c321`. It has not been pushed or deployed. No live configuration or account was changed.

The fixed shared local code and API response field that exposed a development code have been removed. No SMS provider exists in this repository, so an unconfigured OTP request now fails with `OTP_DELIVERY_UNAVAILABLE`. The existing production startup guard is unchanged.

An owner may separately approve a QA-only credential file at `QA_OTP_CREDENTIALS_FILE`. Each entry must bind an existing QA user's E.164 phone and exact user ID to a distinct 32-byte random Base64URL credential. The database row must also be explicitly marked `qaTestAccount=true` (default false for every account). The API checks the binding and marker at request and again inside the login transaction; it updates that existing QA account and never creates an account from a QA credential. This requires one additive migration and no existing user-row updates. Each challenge expires after five minutes, is consumed once, and permits five guesses. Existing per-phone/network request throttling remains process-local.

The file itself is sensitive. Supply it only through a separately approved secret-handling process, outside the repository, with ACLs limited to the API service identity. Do not put credential values in environment variables, command arguments, logs, or chat. The API returns no code. The mobile app only enables the 43-character credential field when the API explicitly returns QA mode. Normal mobile sign-in stays unavailable until a real verified delivery provider is integrated.

The owner must separately approve changing the publicly reachable development backend's authentication behavior. Before that review, do not configure the QA file or deploy this candidate. The additive marker migration must be applied before enabling QA credentials; it defaults every existing account to non-QA and changes no user rows. Rollback would restore the previous API image, which re-enables the shared-code risk; the safer rollback is to leave the new API in place and keep the QA file absent. The historical iOS QA build and Windows-to-Mac source workflow are recorded in [private QA build log](../qa/private-build-log.md).

See [private QA build log](../qa/private-build-log.md) for the exact iOS build, integrity, simulator, and source-transfer record.
