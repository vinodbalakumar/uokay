# Admin member lookup

## List and filters

`GET /api/v1/admin/users` supports pagination plus optional `q`, `status`, and `developmentSeed` query values. `q` is trimmed and searched case-insensitively against nickname; a UUID-shaped term also matches the account ID. Status is one of ACTIVE, SUSPENDED, or DELETION_PENDING. `developmentSeed` is `true` or `false`. The response retains the existing safe member fields and masked phone number. Results use server-side filters and a bounded page size.

ADMIN, MODERATOR, and SUPPORT may read the filtered list. SUPPORT still receives masked member rows only and cannot read member detail, reports, calls, rooms, creator records, audit events, or finance data.

## Detail

`GET /api/v1/admin/users/:id` is available only to ADMIN and MODERATOR. The response contains a masked phone number, nickname, account status, local-seed marker, creation/last-seen timestamps, counts for reports/calls/received blocks, and up to ten latest audit events where the member was the target. It does not include full phone, DOB, bio, messages, report contents, OTPs, or token values.

The admin Members section provides filter controls and an expandable detail panel. It does not expose credentials or private profile fields. All authorization is checked by the API; hiding a control is not an access boundary.

## Verification

- `apps/api/src/admin-authorization.spec.ts` covers that SUPPORT cannot access details while ADMIN/MODERATOR can.
- `pnpm test:integration` verifies filtered member lookup, masked detail fields, access history, and SUPPORT denial.
- `apps/admin/src/api.test.ts` verifies query encoding and details response parsing; `apps/admin/src/access.test.ts` verifies navigation scope.
