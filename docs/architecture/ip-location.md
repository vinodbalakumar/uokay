# Optional IP-based location

**Status:** Local implementation; MaxMind GeoLite2 City remains the default. Private QA may select the pinned DB-IP City Lite MMDB, stored locally and excluded from Git.

## Data and consent

IP location is approximate and can identify a network exit point rather than a person's current city, especially with VPNs, mobile carriers, corporate gateways, and proxies. Detection and public sharing are independent preferences. Both default to off for new accounts. A migration preserves visibility for existing manually entered public labels because those members had already chosen to publish them.

The API stores city, state, country, two-letter country code, source, approximate flag, detection time, and update time. It never persists a raw IP address or coordinates. A keyed per-process digest is used only in memory to deduplicate same-IP checks and recognize an IP change. A manual city remains available separately to the signed-in member. When automatic detection is enabled, the approximate detected city takes display precedence once it is available; otherwise the manual city remains a fallback. Public `locationName` is computed from the selected manual or IP fields only when `showLocation=true`; public responses never expose private location components.

Location is descriptive only. Public IP-derived cards show only `Approx. City, Country` (omitting either part when unavailable); state is not exposed. A public card hides the location row when sharing is off or no label is known. Turning off automatic detection excludes retained detected output; only a manual label may remain visible. It does not filter or imply nearby discovery. Missing/corrupt database, private/reserved IPs, unsupported proxy chains, unavailable records, or database errors leave the last saved location unchanged and never block profile/presence or call flows.

## Lookup and proxy trust

After a successful OTP login or confirmed device switch, the API schedules a best-effort lookup only for a member who enabled automatic detection. It checks that consent before handing the address to the local reader. Login is not delayed by lookup or storage. `GET /api/v1/profile/me` is also the existing authenticated online heartbeat; when both the global `IP_GEOLOCATION_ENABLED=true` and the member's `autoLocationEnabled=true`, it schedules lookup without waiting for GeoLite or database writes. The same per-user/same-IP heartbeat lookup is suppressed for 15 minutes; login checks the local cache and records a new detection time. IP changes are recognized immediately within the current API process. Lookup results are cached in memory by a process-keyed digest for up to 24 hours, with concurrent lookups deduplicated.

`POST /api/v1/profile/me/location/refresh` performs a best-effort synchronous refresh for the signed-in member, only when their automatic detection preference is enabled. It shares the same 15-minute per-user/same-IP attempt cooldown as heartbeat lookup. It returns the latest authenticated profile. If the database or location is unavailable, the endpoint still returns the current saved profile. Pending device-switch confirmations and failed OTP attempts do not trigger login detection.

The API does not enable Express's trust-all-proxy mode. `GEOIP_TRUSTED_PROXY_CIDRS` explicitly lists proxy peer ranges. Without a match, the API ignores `X-Forwarded-For` and uses the socket peer. With a configured trusted peer, the API parses and walks the forwarded chain from the trusted edge toward the first untrusted hop. IPv4/IPv6 parsing, malformed headers, and private/reserved address rejection are handled in `trusted-client-ip.ts`. Set this variable only to actual proxy CIDRs controlled by the deployment; never add all networks (`0.0.0.0/0` or `::/0`).

## Local setup and database updates

1. Keep `IP_GEOLOCATION_ENABLED=false` until the local runtime has a verified trusted-ingress configuration. The Windows API runtime uses a private QA GeoIP database only; no production activation is supported.
2. Create a MaxMind account, accept the GeoLite2 terms, and generate a license key. Do not commit it.
3. For MaxMind, set `IP_GEOLOCATION_PROVIDER=maxmind`, `GEOLITE2_CITY_DB_PATH=data/GeoLite2-City.mmdb`, `MAXMIND_ACCOUNT_ID`, and `MAXMIND_LICENSE_KEY` in the repository-root `.env`. Do not enable lookup yet.
4. From the repository root, run `pnpm --filter @uokay/api geoip:update`. The script downloads the licensed archive over HTTPS, validates the MMDB, and replaces the local ignored database. The database file is excluded by `apps/api/.gitignore`.
5. Determine the actual API TCP peer used by the local gateway and configure only that controlled proxy CIDR in `GEOIP_TRUSTED_PROXY_CIDRS`. The current Compose gateway does not pass this setting to the API and its dynamically assigned peer range is not pinned, so the exact trusted CIDR must be established and Compose wired before safe enablement. Never trust all networks.
6. After verifying ingress and the database locally, set `IP_GEOLOCATION_ENABLED=true`. Enable `autoLocationEnabled` and `showLocation` separately in authenticated profile preferences. The API will not infer consent from login or network traffic.
7. Keep the database current using the current MaxMind update schedule, and restart the local API after replacing it so the reader reopens the file.

### Private QA with DB-IP City Lite

DB-IP City Lite is available for private QA under CC BY 4.0. Its monthly release has reduced coverage and accuracy. The December 2026 MMDB is pinned by `apps/api/scripts/update-dbip-city-lite.mjs` and checked against the provider-published SHA-1 before validation and installation. From the repository root, run `pnpm --filter @uokay/api geoip:update:dbip`, then set `IP_GEOLOCATION_PROVIDER=dbip` and `IP_GEOLOCATION_DB_PATH=data/dbip-city-lite-2026-12.mmdb`. `dbip` selection is ignored in production. Keep the global feature disabled until the local trusted gateway peer range is verified. The mobile profile settings link to the required DB-IP attribution. Do not commit or ship the MMDB. Refresh monthly from DB-IP's download page and update the pinned release and checksum deliberately.

The API starts normally without a MaxMind key or database. If the global feature is enabled while the file is missing or invalid, it logs one sanitized warning and skips geolocation. Do not put the database or license key into mobile or website environment variables.

## API fields

- Public/discovery profile: `showLocation`, `locationName` (null while hidden or unavailable). When visible, `locationName` is a manual override or `Approx. City, Country`; state and private location components are not serialized publicly.
- Authenticated profile: `manualLocationName`, `autoLocationEnabled`, `showLocation`, `locationCity`, `locationState`, `locationCountry`, `locationCountryCode`, `locationSource`, `locationIsApproximate`, `locationDetectedAt`, `locationUpdatedAt`.
- Preference update: `PATCH /api/v1/profile/me/preferences` with `autoLocationEnabled` and/or `showLocation`.
- Manual override: `PATCH /api/v1/profile/me` with `manualLocationName` (or legacy `locationName` for compatible clients). Empty/null clears the manual override but does not delete retained automatic location fields.
- Explicit refresh: authenticated `POST /api/v1/profile/me/location/refresh`.

## Validation

Unit coverage exercises IPv4/IPv6, trusted and untrusted proxy chains, forwarded-header spoofing, private/reserved address rejection, invalid records, country-only results, and sanitized MaxMind field mapping. Real city matching cannot be validated without the licensed MMDB; the repository does not include that database.


See [private QA results and exact enablement prerequisites](../qa/ip-location-verification.md). Turning off automatic detection immediately excludes retained IP-derived output from public profiles, while the separate manual label remains available. Owner-only settings retain private detected city/country when sharing is disabled. Location timestamp writes and CAS are transaction-local UTC; authenticated serialization uses exact epoch milliseconds. No database migration or global timezone change.

## Private development tunnel hardening and mobile choice

The optional strict mode, GEOIP_INGRESS_MODE=single-trusted-proxy, requires an exact controlled gateway peer and a protected runtime-only gateway authentication token as well as a sanitized single public IP. It is fail-closed on missing/malformed headers, broad peer ranges or token mismatch. Location settings now have their own Profile entry and onboarding offers the independent opt-in and sharing choices, neither enabled silently. See [private tunnel deployment and verification](../qa/private-tunnel-location-enable.md) for rollout gates, source tests and rollback. Real device location has not been verified by the synthetic checks.
