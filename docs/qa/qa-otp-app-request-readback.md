# App-requested QA OTP owner readback

## Development behavior

- The app's normal OTP request creates a cryptographically random six-digit QA challenge only for an exact protected QA account binding in development/test mode. It returns delivery status and expiry only; it never returns an OTP.
- A random per-challenge salt is used for the verification hash. A separate AES-256-GCM ciphertext is stored for the owner-only development readback. The readback key is a protected runtime secret, not a source value or credential-file field.
- The authenticated Admin endpoint reports `NONE`, `ACTIVE`, `UNAVAILABLE`, `EXPIRED`, `USED`, or `LOCKED`. It does not create a challenge. `UNAVAILABLE` identifies an older active challenge that predates encrypted readback; the UI tells the owner to wait for expiry instead of creating a competing code. The owner-only `POST /api/v1/admin/qa-otp/:suffix/read` returns a current app-created OTP with `Cache-Control: no-store`, `Pragma: no-cache`, `Expires: 0`, and `Vary: Authorization`. It rechecks the exact allowlisted active QA account and locks the challenge while recording a metadata-only `QA_OTP_CODE_READBACK` audit event.
- Verification is single-use. Challenges expire after five minutes and lock after five incorrect attempts. Successful consumption and reaching the attempt limit clear the encrypted readback fields. The next request for that account clears expired/consumed encrypted fields before creating a new challenge. The encrypted value is never placed in audit metadata or the ordinary app response.
- An account with no active app request has no code to reveal. Expired, used, locked, legacy unencrypted, or unavailable challenges must be requested again in the app. Legacy static `code` values in the protected allowlist file are accepted for compatibility but are ignored by OTP issuance and verification.

## Required deployment configuration

`QA_OTP_READBACK_KEY` must be a base64url encoding of 32 random bytes, kept only in the protected development API runtime configuration. Do not put it in Git, an image, command arguments, logs, chat, or the per-account allowlist file. If it is absent or invalid, QA OTP requests fail closed before creating a challenge. The existing exact owner ID, QA account allowlist, `NODE_ENV=development`, and consent/account checks remain required.

The additive migration `20261223120000_qa_otp_owner_readback` adds three nullable ciphertext/nonce/tag columns to `otp_challenges`; it does not rewrite existing challenge rows or ledger history. Apply it through the approved normal development migration workflow after the protected runtime key is supplied. No live deployment or migration was performed as part of this source change.

## Production boundary

Production delivery and support resend are not implemented by this QA-only path. The development API explicitly disables local OTP authentication in production; no production customer OTP can be read from Admin. A future real delivery provider should expose delivery status and provider-backed resend while keeping customer OTP plaintext out of Admin and all logs.

## Platform country suggestion

The mobile country picker initializes from Expo `getLocales()[0]?.regionCode`, then falls back to India (`IN`). The observed iOS `+91` and Android `+1` defaults therefore reflect the simulator/device locale values, not a platform-specific code path. Users can still select another country in the picker.
