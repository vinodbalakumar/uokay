# Recents and Favourites implementation notes

This is an internal implementation note for the isolated `codex/recents-favourites` branch based on `origin/develop` at `3fb5255`. It does not describe a deployed or public release.

## Included

- Replaced the simple Recents view with a Sessions header and Recents/Favourites tabs while retaining the existing UOkay logo, backend UCoin balance and bottom navigation.
- Added date-grouped, paginated call history with separate call records, incoming/outgoing and persisted call states, and duration computed only from connected/start and end timestamps.
- Added private, unique favourite relationships with authenticated list/add/remove routes and a default-off online-alert preference.
- Reused existing report, block, profile, call, wallet and navigation flows. Blocking removes favourite relationships in both directions.
- Added receiver-only call decline and missed state for expired incoming calls. `FAILED` is in the status contract but has no provider event wired to persist it.
- Added internal API and QA verification documentation.

## Not verified or not available

- No database migration was applied. The additive migration requires validation and application against an isolated PostgreSQL QA database.
- Favourite online push delivery, native notification permission handling and notification deep links are not implemented because no provider is configured.
- Favourites presence is server-derived and refreshed every 30 seconds while the Favourites tab is visible and the app is foregrounded. No WebSocket presence subscription was available in this slice. Call start still revalidates on the backend.
- Call history is retained in screen memory during transient fetch errors, but there is no persistent offline cache across app restarts.
- Android/iOS builds, physical-device calls, tablet/iPad layouts, and real screenshots were not produced in this Windows environment; no Android SDK/ADB or Apple build toolchain is installed.
- Full mobile and API test suites have unrelated failures in unchanged baseline areas; see `docs/qa/recents-favourites-verification.md` and the parent report.
