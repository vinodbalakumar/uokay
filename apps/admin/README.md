# UOkay Admin Console

Responsive React/Vite operations console for authorized UOkay administrators.

## Local development

From the monorepo root:

```powershell
pnpm install
pnpm dev:admin
```

Open http://localhost:5173. The client uses `VITE_API_BASE_URL` (default `http://localhost:8080/api/v1`). No demo credential or client-side access bypass is provided. The API owns account provisioning and role authorization.

## API contract

- `POST /admin/auth/login` with `{ email, password }` returns `{ data: { accessToken, expiresIn, admin } }`.
- Authenticated overview, members, creators, reports, calls, rooms, and finance views use `/admin/overview`, `/admin/users`, `/admin/creators`, `/admin/reports`, `/admin/calls`, `/admin/rooms`, and `/admin/finance`.
- List endpoints request `page` and `limit` and expect `{ data: { items, page, pageSize, total } }`.
- Finance totals are ledger-derived; the UI does not display simulated credits as INR or imply that real payments are enabled.

The access token is held in React memory only. Reloading the page signs the operator out. Admin endpoints, role checks, and sensitive-data filtering must be enforced by the API.

## Status and limits

Until the backend endpoints exist and return authorized data, the portal shows explicit unavailable/empty states. No metrics or operational events are fabricated. Provider integrations and real-money operations remain disabled.
