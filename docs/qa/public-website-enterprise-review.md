# Public website enterprise review

Website source began at `95240625ffe035e4f80d820040ad4d6eea15d5e5`; the direct-route fix was replayed on `960988ea1acabf92fb521ff9a0d87582a0b7acfe`.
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
- Only the local website Compose service was replaced; no API, admin, gateway, Valkey, LiveKit, database, store, or production service was changed. Existing API integration was not changed or exercised.

## Deployment and rollback

The website refresh and nginx redirect fix are pushed to `develop` through `e57b5b0068fc51844b5ce12621f3d45bad775eaf`. The first website image was rolled back after a local direct-route regression; the corrected config was then deployed as a low-memory overlay on the previously validated static website image. Only the website service was replaced. Gateway, API, Admin, Valkey, LiveKit, database, stores, and production were untouched.


## Website development deployment attempt

- **Source:** `5236fea56227fcc06d1d7a253d0044e979717040`, pushed fast-forward to `develop` from `95240625ffe035e4f80d820040ad4d6eea15d5e5`.
- **Target:** existing Compose project `uokay-local`, service/container `website` / `uokay-local-website-1`. The rendered Compose service hash matched the running container hash before replacement. The exact Compose command targeted only `website` with `--no-deps --no-build`.
- **Candidate image:** `uokay-local-website:website-5236fea`, image ID `sha256:e8cb165a6853b4ae133c073272df6b82e62f3e2b05d732f09300f4d9e3833044`.
- **Attempt time:** `2026-12-23T06:14:26Z`.
- **Rollback:** `2026-12-23T06:17:39Z`. Restored `uokay-local-website:latest` from `uokay-local-website:rollback-20261223-pre5236fea`, old image ID `sha256:65e580543a48b652fa47e361a501d5cda57e62b3747ca3a09515e83ecfb0546b`. Current website container `39a96e8a48848aba792eec5a28f1900a89cbe1c1d9ced9c79a7c89f16bb5a1fb` is running that old image.
- **Reason for rollback:** candidate direct requests without a trailing slash, such as local `/about`, caused the SPA nginx container to issue `Location: http://127.0.0.1/about/`, dropping the gateway's port `8080`. Public HTTPS direct routes worked, but local SPA navigation would fail. The gateway was left unchanged. The direct-route fix is prepared in `docker/nginx-spa.conf` and has passed isolated Nginx and route smoke checks. It is not built or deployed yet; wait for coordinated integration and remote sync before redeployment.
- **Post-rollback checks:** local gateway and public HTTPS returned `200` for `/`, `/about`, `/contact`, `/help`, `/account-deletion`, `/download`, `/sitemap.xml`, `/robots.txt`, and both logo PNGs, plus `/health` and `/admin/`. Local and public health response hashes matched the pre-deployment baseline (`EA0520D1D6E7`). Gateway, API, Admin, Valkey, and LiveKit container IDs stayed unchanged during both the attempted replacement and rollback.
- No contact or account-deletion forms were submitted. No screenshot or visual browser QA was performed.


## Website nginx direct-route fix and final redeployment

- Added `absolute_redirect off;` to the website SPA nginx server config. Nginx now returns a relative directory redirect instead of an absolute `http://127.0.0.1/...` URL when an upstream gateway omits its local port from the forwarded `Host` header.
- `nginx -t` passed against the updated config.
- An isolated shadow gateway using the same `Host` and `X-Forwarded-Proto` forwarding behavior returned a relative `/about/` redirect for no-slash paths; following it returned `200`. Slash forms returned `200` directly for About, Contact, Help, Account Deletion, and App Availability. A simulated public HTTPS request using `Host: vinodbalakumar.com` and `X-Forwarded-Proto: https` also remained on a relative route and returned `200` after redirect.
- Temporary shadow-gateway smoke containers/config were removed. No form was submitted.
- The fix was rebased on `960988ea1acabf92fb521ff9a0d87582a0b7acfe` and fast-forward pushed to `develop` as `e57b5b0068fc51844b5ce12621f3d45bad775eaf`.


## Final website development redeployment

- **Source:** `e57b5b0068fc51844b5ce12621f3d45bad775eaf`, pushed fast-forward to `develop` from `960988ea1acabf92fb521ff9a0d87582a0b7acfe`.
- **Image:** `uokay-local-website:website-routefix-e57b5b0`, image ID `sha256:258e01f6f990c3855fc98f0b8847931cf96684da4d9afa33db65f1c91be00e02`. It is a one-stage overlay based on `uokay-local-website:website-5236fea` (`sha256:e8cb165a6853b4ae133c073272df6b82e62f3e2b05d732f09300f4d9e3833044`) and copies only the corrected nginx config. No Node or pnpm build ran. The overlay build context was 800 bytes; host free RAM remained above 3 GiB.
- **Deployment time:** `2026-12-23T06:39:02Z`.
- **Target:** Compose project `uokay-local`, service `website`; container `uokay-local-website-1` is `50519fc149f255b9a2ffa4622de21ef2ff8baf1ff227354ae7903815bdff1b12` and is running the overlay image. The live service config hash matched the rendered Compose hash before replacement; replacement used `--no-deps --no-build website`.
- **Rollback:** preserved tag `uokay-local-website:rollback-20261223-pre5236fea`, prior image ID `sha256:65e580543a48b652fa47e361a501d5cda57e62b3747ca3a09515e83ecfb0546b`.
- **Post-deploy checks:** local gateway and `https://vinodbalakumar.com` returned `200` for `/`, `/about`, `/contact`, `/help`, `/account-deletion`, `/download`, `/sitemap.xml`, `/robots.txt`, and both logo PNGs, as well as `/health` and `/admin/`. Direct `/about` produced the relative `Location: /about/` on both local and public origins. The homepage bundle contains the refreshed headline and sitemap uses the verified canonical origin. Health response hashes matched baseline `EA0520D1D6E7`.
- Gateway, API, Admin, Valkey, and LiveKit container IDs were unchanged. No contact/account-deletion form was submitted. No Chrome or screenshot was used. Visual viewport QA remains unverified.
