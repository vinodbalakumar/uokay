# Admin enterprise UI/UX slice

This is an Admin-only presentation and API-client change. It adds a branded navigation shell, responsive layout, system/light/dark theme preference, live API health indicator, an honest operational overview, and an administrator-only release-note editor. It does not change API authorization, database schema, user records, mobile code, the public website, or deployment configuration.

## Design and accessibility

The Admin uses the UOkay palette: midnight `#10121F`, deep plum `#28172E`, pink `#F04491`, blue `#4776FF`, pearl `#F9F7FC`, and lavender `#EAE3F5`. Shared CSS variables are in `apps/admin/src/design-system.css`. The preference can follow the operating-system color scheme or be set to light or dark; only that non-sensitive preference is stored in local storage. Original UOkay wordmarks are copied into the Admin-owned `apps/admin/public/brand` directory. Their URLs use Vite's `BASE_URL`, so the configured `/admin/` base is respected.

Navigation and controls use labels, keyboard-operable native buttons/forms, visible focus states, and responsive layouts. The overview refresh and health state are exposed with status semantics. This slice has not yet had a browser/screen-reader or production-host visual review.

## Data and capability boundaries

The overview displays only values returned by the existing authenticated `GET /admin/overview` API: registered-user count, active-call count, open/reviewing report count, pending creator count, live-room count, and ledger-entry count. It does not calculate DAU/MAU, revenue, ad performance, retention, geography, or other unsupported analytics. If the API does not provide history rows, the screen says that trend/history charts are unavailable.

Existing operational sections continue to use their existing guarded API routes: members, creator applications, calls, rooms, trust/safety reports, deletion requests, contact inquiries, demo finance ledger, Spin & Win configuration/claims, audit log, QA code controls, and administrator settings. Existing role filtering remains in place. QA-code controls remain gated by the API-issued owner permission. Release notes are shown only to `ADMIN`; reads and writes go through the existing guarded release-note endpoints, and publishing is an explicit separate confirmation. New notes default to private QA in the UI.

No payment processor, refund/payout, advertising, push provider, recording, analytics/history, or catalog-management capability is represented as operational. The overview marks these as unavailable because a supporting API/provider is not present. Spin remains the existing demo UCoins simulation and is not presented as paid chance-based rewards.

The sidebar health indicator calls the existing public `GET /health` route without an admin token. It reports the API status and, when supplied, PostgreSQL status; it does not claim that unrelated providers such as Valkey, RTC, or push are ready.

## Validation and release boundary

Focused tests cover the administrator-only release-note navigation and the health/release-note API client request shape with synthetic responses. Run from the repository root:

```powershell
pnpm --filter @uokay/admin test
pnpm --filter @uokay/admin typecheck
```

No database migration is required. The frontend build, live service, release-note records, and deployment have not been changed by this slice. Do not describe this UI as deployed until a separately authorized Admin-only image rollout is completed and its `/admin/` HTML, JavaScript, CSS, and logo assets are verified under the configured base path.
