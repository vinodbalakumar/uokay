# Website development deployment plan

**Status:** prepared; no deployment performed
**Source:** `codex/website-refresh-latest` at `952a086` on top of `origin/develop` `b9de54a`
**Scope:** public informational website in `apps/website` only

## Current boundary

The monorepo does not identify a website hosting provider, development hostname, or deployment credentials. Choose and document an approved development target before publishing. This plan does not assume a provider or use the live website domain. It does not deploy the API, admin portal, mobile clients, or database.

## Proposed development release

1. Start from the reviewed website branch after it is integrated into the coordinated development branch. Do not deploy a stale checkout or the original dirty primary worktree.
2. Build the static website package with `pnpm --filter @uokay/website build`. The deployable output is `apps/website/dist`.
3. Configure build-time values only when verified for the development environment:
   - `VITE_PUBLIC_SITE_URL`: the development website origin, if approved; otherwise leave unset so no guessed canonical URL is emitted.
   - `VITE_PUBLIC_API_URL`: the approved development API base including `/api/v1`, if the contact and account-deletion forms should reach that API. If unset, forms post to the website origin.
   - `VITE_SUPPORT_EMAIL`: only a verified support email intended for public display; otherwise leave unset.
   These `VITE_` values are public bundle data. Never place credentials or secrets in them.
4. Serve only `apps/website/dist` on the selected development host. Configure direct requests to generated route documents or a safe SPA fallback for `/about`, `/contact`, `/help`, `/community-guidelines`, `/privacy`, `/terms`, `/refunds`, `/account-deletion`, and `/download`. Do not proxy admin or API paths through the website deployment.
5. Keep the site private or otherwise limited to its intended development audience. Do not point DNS at the live site and do not enable production customer onboarding.

## Validation before a development release

- Confirm the built artifact contains the expected site pages, logo assets, `robots.txt`, and `sitemap.xml`; verify sitemap URLs use only the approved development origin or are empty when no origin is configured.
- Check direct navigation and refresh for each public route on desktop and mobile widths. Confirm the mobile menu, visible keyboard focus, skip link, field labels, native required-field validation, and live form status feedback.
- Verify the API and support address are the intended development values. Do not submit contact or account-deletion forms with real user data. Use a separately approved test environment and synthetic data for any endpoint submission check.
- Check browser console/network errors, missing assets, horizontal overflow, and the generated site title/description. Record screenshots and the exact deployed commit in the release note.

## Rollback

Disable or revert the development website release to the previous website artifact. Keep API, admin, mobile, and production releases untouched. Retain the failed artifact and logs for diagnosis under the normal development process.

## Pending inputs

- Approved development host, hostname, access boundary, and static-file publish mechanism.
- Verified development API origin and CORS allowlist for the development website, if forms are to be connected.
- Verified public support email, if one should appear.
