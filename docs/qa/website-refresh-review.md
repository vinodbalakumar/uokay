# Public website refresh review

**Website source commit:** `952a086` (`Refresh UOkay public website experience`)
**Base:** `b9de54a` (`origin/develop` as fetched on 2026-12-22)
**Review worktree:** `C:\Users\HP\projects\uokay-website-latest`
**Status:** local review complete; no push or deployment

## Checks completed

- `corepack pnpm --filter @uokay/website build` — passed, including the TypeScript build step.
- `git diff --check` — passed for the website implementation.
- Local Vite HTTP checks returned `200` for `/`, `/about`, `/contact`, `/community-guidelines`, `/privacy`, `/terms`, `/help`, `/refunds`, `/account-deletion`, `/download`, both existing logo assets, `/robots.txt`, and `/sitemap.xml`.
- Source review confirmed internal nav destinations, labelled contact fields, native required-field validation, `aria-live` status feedback, and retained contact/account-deletion endpoints. No form was submitted and no user data was entered.
- Responsive breakpoints at 900px and 700px, small-width layout rules, visible focus styles, and reduced-motion rules are present in `apps/website/src/styles.css`.

## Visual review status

No rendered desktop/mobile screenshot or screenshot artifact is available. The computer exposed Chrome only; the in-app browser launch returned `Browser is not available: iab`. Chrome was not used, as required. The page was served locally and routes/assets were checked over HTTP, but visual layout, mobile-menu interaction, and browser console behavior remain pending a permitted Edge or in-app browser session.

## Remaining release gates

- Recheck desktop and mobile rendering and capture screenshots in Edge or the in-app browser.
- Resolve the approved website development host and values listed in [the website development deployment plan](../operations/website-dev-deployment-plan.md).
- Keep this change unpushed until coordinated integration approval.

## Development website deployment verification

- **Website source:** `952a086`, present unchanged in `origin/develop` `fd63c976d47ef5daeb94d0d6a5fc6a11e952ec7f`.
- **Replacement time:** `2026-12-22T08:25:46.620288052Z` (container creation time).
- **Target:** existing Compose service `uokay-local-website-1` in project `uokay-local`. Candidate image was built from the `fd63c97` worktree with the existing Vite Dockerfile and Compose-resolved public settings.
- **New image:** `sha256:65e580543a48b652fa47e361a501d5cda57e62b3747ca3a09515e83ecfb0546b`.
- **Rollback image tag:** `uokay-local-website:rollback-20261222-952a086` (old image ID `sha256:c769b17e0d2c2de93172217e41855cd098c5ded80b8ba7284cb77dbc80dae6e5`).
- **Routing/config:** running Compose website config hash matched before replacement. The existing gateway configuration was not changed; only the `website` service was recreated. Gateway and API container IDs remained unchanged. No admin, Valkey, LiveKit, or database service was changed.
- **HTTP checks after replacement:** local gateway and `https://vinodbalakumar.com` each returned `200` for `/`, `/about`, `/contact`, and `/download`. The public homepage now points to `/assets/index-FSOcM63E.js`, matching the local candidate bundle; that bundle contains the refreshed copy. The existing UOkay logo endpoint remains a PNG.
- **API:** local and public `/health` returned `200` with matching response bodies; the local API container reports `healthy`. The website retains the existing `/api/v1` base. Existing Compose settings had no configured `VITE_SUPPORT_EMAIL`; no support address was added or changed.
- **Forms:** no contact or account-deletion form was submitted and no user data was entered.
- **Visual QA:** no screenshot captured. Edge and the in-app browser were unavailable; Chrome was not used. Verification used static source review and HTTP checks.
- **Publication:** no Git push, production deployment, store action, or live database change was performed.
