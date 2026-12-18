# Security test results

**Evidence date:** 2026-12-12. Results below are scoped to the local repository/environment and should not be read as production security certification.

| Test ID | Command / evidence | Result | What it supports | Limits |
|---|---|---|---|---|
| SEC-TEST-001 | `pnpm test` | PASS — 53 tests (API 34, admin 13, mobile 6) | Includes credential hashing/masking, age boundaries, authorization policy, domain validation and client checks. | Full test inventory includes functional coverage; it is not a security audit. |
| SEC-TEST-002 | `pnpm test:integration`, `API-012` | PASS | Account export excludes credential hashes; deletion cascades owned records, redacts creator audit target and invalidates access/refresh sessions. | Local DB and configured local admin; no backup purge, production environment or legal retention check. |
| SEC-TEST-003 | `pnpm test:integration`, `API-017` | PASS | Server rejects a self-declared 17-year-old DOB with `AGE_RESTRICTED`. | DOB is self-declared; no independent age/identity verification. |
| SEC-TEST-004 | `pnpm test:integration`, `API-018` | PASS | Block list is owner-scoped; block remains effective until own unblock; cross-owner list/delete isolation is checked. | Not abuse, enumeration, concurrency, or multi-device testing. |
| SEC-TEST-005 | `pnpm test:integration`, `API-019` | PASS | SUPPORT can read overview/masked member list and receives 403 for finance/reports; test restores role in `finally`. | Local configured admin and DB only; no organization-wide access review. |
| SEC-TEST-006 | `admin-authorization.spec.ts` and admin role-visibility tests | PASS | Unit-level read/write allow-deny decisions for ADMIN, MODERATOR and SUPPORT. | Does not replace live denial checks for every endpoint and object. |
| SEC-TEST-007 | `pnpm audit --prod --json` | PASS — 0 advisories across 731 runtime/optional dependencies after dependency updates | No production/runtime advisory was reported by that audit invocation. | Development dependencies excluded; no claim about source-code defects, future advisories, or complete supply-chain integrity. |
| SEC-TEST-008 | `SECURITY-001` in `TEST-RESULTS.md` | PARTIAL | Auth/session/safety/admin route paths and scoped smoke have been exercised. | Broader threat review, concurrency tests, RTC/payment/provider controls remain unverified. |

## Not performed or not evidenced

- No independent penetration test, full OWASP/API test, threat-model workshop, fuzzing, load/concurrency security test, or external review is recorded.
- No native-device permission, screen-capture, background lifecycle, or video-face-safety security test is complete.
- No signed webhook or real payment/payout tests exist because those integrations are not configured and remain disabled.
- The production dependency audit did not include development dependencies; no separate complete dependency/SBOM/signing evidence is recorded here.
- No production TLS, deployment, secrets-rotation, incident-response, or recovery control test has been performed.

See [vulnerability register](VULNERABILITY-REGISTER.md) for open gaps and [security controls](SECURITY-CONTROLS.md) for implementation scope.
