# Role-based access control matrix

The matrix reflects current API policies in `apps/api/src/admin-authorization.ts` and route guards in controllers. The admin UI hiding a section is not the security boundary; server-side authorization is authoritative.

| Principal | User data and profile | Safety reports | Creator applications | Calls / rooms | Demo finance | Admin audit | Admin writes |
|---|---|---|---|---|---|---|---|
| Anonymous | No member data | No | No | No | No | No | Public contact and account-deletion requests, local OTP request/verify, refresh-token exchange, admin login, and health/docs only; all remain development-only. |
| Authenticated member | Own profile, export, deletion, notifications, friends, conversations, wallet, and blocked-account list; peer profiles are limited DTOs. | Submit reports; block/unblock own relationship. | Read, submit, withdraw own application. | Access own call history and participant-authorized calls; active room members access room resources. | Own DEMO_UCOINS view/grant; gift endpoints require active room membership. | No | No admin writes. |
| `ADMIN` | Admin overview/users/creators/reports/calls/rooms | Read reports | Read queue | Read operational lists | Read ledger/aggregates | Read | Review creators/reports; suspend/reactivate members. |
| `MODERATOR` | Overview/users/creators/reports/calls/rooms | Read and review | Read and decide | Read operational lists | **Denied** | Read | Review creators/reports; suspend/reactivate members. |
| `SUPPORT` | Aggregate overview, masked member rows, contact inquiries, deletion requests | **Denied** | **Denied** | **Denied** | **Denied** | **Denied** | Update public support request status only |

## Admin route policy

| Route | ADMIN | MODERATOR | SUPPORT | Write/side effect |
|---|---:|---:|---:|---|
| `GET /admin/overview` | Allow | Allow | Allow | Aggregate counts only |
| `GET /admin/users` | Allow | Allow | Allow | Phone is masked in returned member records |
| `GET /admin/creators` | Allow | Allow | Deny | Read applications and applicant profile summary |
| `GET /admin/reports` | Allow | Allow | Deny | Read safety report records/details |
| `GET /admin/calls` | Allow | Allow | Deny | Read operational call metadata |
| `GET /admin/rooms` | Allow | Allow | Deny | Read operational room metadata |
| `GET /admin/finance` | Allow | Deny | Deny | Read-only demo ledger aggregates and entries; no cash value |
| `GET /admin/audit-logs` | Allow | Allow | Deny | Read audit events |
| `GET /admin/contact-inquiries` | Allow | Deny | Allow | Read public inquiries |
| `GET /admin/account-deletion-requests` | Allow | Deny | Allow | Read deletion intent; verify before account action |
| `PATCH /admin/contact-inquiries/:id/status` | Allow | Deny | Allow | Status change and audit record |
| `PATCH /admin/account-deletion-requests/:id/status` | Allow | Deny | Allow | Status change and audit record; does not delete account |
| `POST /admin/creators/:id/review` | Allow | Allow | Deny | Status change and audit record |
| `POST /admin/reports/:id/review` | Allow | Allow | Deny | Status change and audit record |
| `POST /admin/users/:id/access` | Allow | Allow | Deny | Suspend/reactivate; suspension revokes refresh sessions; audit record |

## Verification and limits

- `API-019` local integration smoke: SUPPORT overview/users return 200; finance/reports return 403; role restored after the check.
- `admin-authorization.spec.ts` unit tests cover all three roles for read resources and write policies.
- Admin authorization remains local-development evidence. MFA, production provisioning, periodic access review, appeal process, and audit retention are **Not specified / Review required**.
