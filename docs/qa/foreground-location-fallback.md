# Foreground approximate location fallback

## Implementation and deployment

- Existing Expo dependencies `expo-location ~58.0.24` and `expo-localization ~58.0.5`; no new vendor/account or runtime timezone download. Build new native Android and iOS binaries; existing permission configuration is foreground-only (Android coarse/fine, iOS when-in-use). Request low accuracy only. Native permission requires explicit OS choice, not silent grant.
- After opted-in login/onboarding/app entry or foreground transition (five-minute throttle), GPS/native reverse geocoding first, trusted server internet geolocation second, device region/timezone-derived country estimate last. Per-account in-flight dedupe, bounded phases, no blocking login. A denied permission is not repeatedly requested. Coordinates exist temporarily in native lookup only; only place labels and ISO country code cross the API. No background tracking/raw IP or coordinate fields are stored or logged by this implementation.
- Trusted internet geolocation remains disabled in the current deployment pending validated ingress; do not enable using untrusted forwarded headers. Country estimate is not physical-location proof. IANA zone1970 country associations are bundled; ambiguous timezone needs matching locale, or known valid locale if timezone unavailable. No invented city/state. Country-only fallback cannot downgrade stronger existing evidence.
- Existing opted-in accounts refresh without database batch updates; opting out stops requests and hides retained automatic location. Manual place remains independent and takes public display precedence. Public sharing remains a separate opt-in. Device-derived place labels are approximate, not verified physical location.

## Contract and storage

Authenticated `POST /api/v1/profile/me/location/detected` accepts `{source: "DEVICE_GPS"|"DEVICE_REGION", city?: string|null, state?: string|null, countryCode: string}`. Valid ISO alpha-2 country required; GPS labels bounded and validated; REGION may only carry a country. Reject unknown keys (including coordinates). Server normalizes country label and checks active account, explicit autodetect consent and current source/precision before applying compare-and-swap update. Returns authenticated profile. No sharing flag/manual field accepted. Existing `POST /api/v1/profile/me/location/refresh` remains trusted server IP lookup.

Apply additive migration `20261223080500_foreground_location_sources`, adding enum labels `DEVICE_GPS` and `DEVICE_REGION` to `LocationSource`. No added columns, no reset or bulk data rewrite. Reuse existing location place, provenance, approximate flag and timestamp fields. Generate Prisma client before API build. Deploy migrated API before fresh mobile build. API rollback must tolerate retained additive enum values; do not remove them by altering old migrations.

## QA

Focused pure/source tests: 25 passed, 0 failed (Node strip-types; location detection, fallback, profile settings, profile navigation, onboarding). Updated Nest profile/user test expectations and disposable integration script are not yet executed in this worktree; run after generated Prisma client in integrated candidate. Android/iOS permission prompt, native reverse geocode and actual device place refresh still need device verification. Offline cached history does not imply location success. Public label only when actual saved sharing consent allows it.
