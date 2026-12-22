# Windows QA account maintenance

This tool is a local maintenance command for the private development API. It does not add a public route and refuses to run unless the current Windows process is interactive, the local private-QA API container is running in development mode, shared six-digit OTP exposure is off, the connected database matches the container's database identity, and the approved target/credential files have restrictive Windows ACLs.

## Protected local files

Create `approved-targets.json` under `%LOCALAPPDATA%\UOkayQA\Maintenance` with exactly the three owner-approved E.164 targets. Keep the file ACL limited to the Windows owner, SYSTEM, and local Administrators. Do not commit or copy this file into project documentation, source, logs, or a public location.

The current API credential file is mounted read-only from `%LOCALAPPDATA%\UOkayQA\Otp\qa-credential.json`. The command preserves existing in-scope entries and creates a distinct cryptographically random credential for each existing approved QA account that lacks one. It updates the protected host file in place so the existing read-only bind mount sees the change; the file and parent folder ACLs are checked before and after. The API still checks both this per-account file and the user's `qaTestAccount` flag. The command never prints a credential. To place one approved account's credential on the Windows clipboard for the owner to paste into the QA sign-in form, run the wrapper with `-CopySuffix` and clear the clipboard after use.

## Operation

Run `apps/api/scripts/qa-account-maintenance.ps1` first. This is a dry run and reports only account suffixes, QA status, session counts, missing count, and planned changes. Inspect the result locally.

Run `apps/api/scripts/qa-account-maintenance.ps1 -Apply` only after reviewing the dry-run. It repeats the preflight, shows a fresh plan, and requires the operator to type `RESET QA SESSIONS`. The plan hash binds the exact existing user identities and session counts. The transaction locks each exact approved user's account row and a per-account advisory lock, verifies the account remains active and has recorded terms acceptance, enables QA only for existing approved rows, and revokes every persistent or unexpired refresh session without deleting rows. A session-count, identity, or QA-state race aborts the transaction. A restricted local JSONL audit records aggregate counts, plan hash, Windows operator SID, database name, and operation status; it stores no phone numbers, credentials, or profile data.

Missing accounts are reported and skipped. The tool never creates user rows, invents profile data, or records terms/age acceptance. In this schema `acceptedTermsAt` is required; a new QA identity must use normal onboarding or a separately reviewed schema change that supports incomplete, unaccepted onboarding.

## Verification

`qa-account-maintenance.spec.ts` covers exact target cardinality, synthetic account eligibility, missing-account behavior, and credential shape. `qa-account-maintenance.integration.ts` requires a disposable database name ending in `_test` or `_qa_maintenance_test`; it verifies persistent/future session revocation, expired-session preservation, QA flag updates, missing-account skip, and stale-plan rejection.
