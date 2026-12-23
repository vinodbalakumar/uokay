# Public website enterprise review

Base: `origin/develop` at `95240625ffe035e4f80d820040ad4d6eea15d5e5`.
Scope: `apps/website` and this website documentation only. No API, admin, or mobile files are changed.

## Implemented

- Reworked the public homepage into a responsive editorial introduction with an abstract CSS illustration, clear About and Contact routes, an adults-only note, and factual app-in-development availability.
- Simplified header and footer links to About, Help, Contact, app availability, and the existing account-deletion request. Unapproved privacy, terms, refunds, and community drafts remain directly reviewable with draft labeling; they are omitted from the public navigation and sitemap.
- Preserved the original UOkay logo assets and existing contact and deletion form endpoints. The deletion page explains that submission creates a request and does not automatically delete or disable an account.
- Applied a website-only Pearl/off-white, navy, pink, electric-blue, and plum palette with focus treatment and reduced-motion support. No dependency was added.

## Verification and limits

- Installed the lockfile-matched website dependency subset with `corepack pnpm install --filter @uokay/website... --frozen-lockfile --offline --ignore-scripts`; all 160 packages were reused from the local pnpm cache with no downloads. `corepack pnpm --filter @uokay/website typecheck` passed. `corepack pnpm --filter @uokay/website build` passed; for the sitemap check, the build was repeated with the verified canonical origin `https://vinodbalakumar.com`. The build emitted route HTML for `/`, `/about`, `/contact`, `/help`, `/account-deletion`, and `/download`; the sitemap includes those routes and excludes draft policy paths. Both original PNG logos were present in `dist`. Output sizes: 33.06 kB CSS (8.24 kB gzip) and 252.74 kB JS (77.53 kB gzip).
- A temporary Vite preview bound to `127.0.0.1` returned HTTP 200 for all six routes, `sitemap.xml`, `robots.txt`, and both logo files. The preview was stopped afterward. Source checks also confirmed both existing form endpoints, no store URLs or badge component, and retained focus, reduced-motion, and responsive breakpoint rules. `git diff --check` passed.
- Screenshot inventory: none captured. No browser rendering or viewport interaction was performed, so visual QA at 320–1920 px remains unverified. No browser calls were authorized for this task. Live form submission was not performed.
- No deployment, service restart, or push was performed. Existing API integration was not changed or exercised.

## Deployment and rollback

This branch is a local review candidate only. Coordinate a separate website-only development deployment against the existing host and gateway route before publishing. Keep the current website image/release available as rollback, and replace only the website service after route and API checks pass. Do not alter the gateway, API, admin, store listings, or production services as part of this slice.
