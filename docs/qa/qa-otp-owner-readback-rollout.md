# Owner-only QA OTP readback rollout

## Scope and deployment

- Environment: existing UOkay development/QA stack at `vinodbalakumar.com`; no production or store release.
- Source: `8cd0316418df47c83d5bdb40e11557ac5a155035` (`origin/develop` at rollout).
- API image: `uokay-api-private-qa:8cd0316-cached`, image `sha256:8f1d68abea44b6c8a95574e6c088b626c368fe478aea528cedf26caf2079d621`; source archive SHA-256 `f89375f9730a4ddade8c0916b2c691d3276ccac2dc828a2f0c53dfc579da4385`.
- Admin image: `uokay-admin-private-qa:8cd0316`, image `sha256:28f96cdd513943519993091e8e5bc8e494838671c512c20a4e4ec8fb051e5c55`; Vite base `/admin/`.
- Migration: `20261223120000_qa_otp_owner_readback`, checksum `a81f6c2ddd6c4c371829907c8340441125265df0e7584e848a4b4791592763e8`. It adds three nullable columns to `otp_challenges`; no existing records were rewritten or removed.
- Migration completion: 2026-12-23 20:32:53.747 UTC (13:32:53.747 Phoenix, UTC-07:00). API container started 13:33:24.553 Phoenix; Admin container started 13:34:16.378 Phoenix.
- Prior verified encrypted recovery snapshot was retained. No new backup or restore was created in this rollout.

## Verification

- API image was built from the pushed commit with pinned cached dependencies; Prisma 7.10.1 validation and generation and Nest build passed.
- Admin TypeScript/Vite build passed with `/admin/` asset paths.
- Focused API OTP suites: 4 suites, 14 tests passed. Coverage includes app-request creation, one-use consumption, expired/used/locked/tampered challenge denial, exact owner binding, non-owner/production/unapproved-target denial, and cache-control/auth guards. Earlier isolated HTTP coverage verified the app-created challenge and owner readback path end to end with synthetic data.
- Public `/health` returned 200 with PostgreSQL ready. `/admin/` and all five static files returned 200.
- Unauthenticated QA target-list and owner-read endpoints returned 401.
- Migration ledger after rollout: 53 applied, one historical rolled-back, zero unfinished; the target migration is applied.
- Active refresh sessions were 7 before and 7 after. No OTP was issued, and no session was revoked or altered.
- Runtime protections: QA AdMob override remains enabled only for its existing development QA scope; `RTC_PROVIDER=local`; GeoIP remains unset/off; no SMS provider or public shared OTP was enabled.
- `QA_OTP_READBACK_KEY` is stored only in the protected local QA environment file `C:\Users\HP\AppData\Local\UOkayQA\Otp\qa-otp-readback.env`, with access limited to the Windows owner, SYSTEM, and Administrators. It is not in Git, logs, or this document. Compose must continue loading that file for API recreation.

## Rollback

The previous API image (`uokay-api-private-qa:b4c2d66-cached`) and Admin image (`uokay-local-admin:2628dfc`) remain available locally. Recreate only the affected API/Admin service with its previous image override; do not roll back or rewrite migration history. The new columns are nullable and the previous API is compatible with the additive schema. Keep the protected QA key file in place unless the owner separately authorizes its removal.

## Release-note draft (not published)

**Backend development update:** Development sign-in requests now create short-lived, one-use QA codes that can be retrieved only by the configured owner through the authenticated Admin workflow. This does not enable SMS or alter production sign-in. The Admin interface was updated; no new mobile build is represented by this note.

Public release-note feeds and records were not changed. Admin authenticated code readback and a real QA sign-in were not exercised in this rollout; no code was generated.
