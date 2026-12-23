# Development API deployment: b4c2d66

This is a private QA record for the development API deployment. It does not represent an iOS or Android app release. No public Release Notes entry was created by this deployment.

## Deployment record

- API source: `b4c2d663330e64c8c1e4161a67bdccf58ab5234c` (`origin/develop` at deployment).
- API image: `uokay-api-private-qa:b4c2d66-cached`, image ID `sha256:093f4ad157985ea8190b09d2517dd02afcd250dd0b007e0f621f649f354dfb50`.
- Build source archive SHA-256: `93325bcb2104041993c25e73bdc96636c7bd32cb0227726b0852e9b9ba10c123`.
- Deployment time: `2026-12-23T07:56:29.999Z` (`2026-12-23 00:56:29.999 -07:00`, Phoenix).
- Previous API rollback image retained: `uokay-api-private-qa:960988e-cached`, image ID `sha256:fb9a9178a47b9e753e7ada85c50b824e17faf82c4410c10960976598717fc5b4`.
- Only the API service was recreated. No account, session, admin credential, or other service was changed.

## Build and migration evidence

The cached Linux build used the pinned base image above, no network, and a 768 MB Node heap. Prisma 7.10.1 validation and generation, Nest compilation, and expected output-file checks passed. The cached wrapper validates that the API and contracts lockfile importers are unchanged and rejects any lockfile removals or rewrites. The additional mobile AdMob dependency is confined to the mobile importer and additive lockfile records.

Prisma's normal `migrate deploy` applied exactly these two pending migrations:

- `20261223100000_call_media_provider_presence`
- `20261223110000_qa_spin_simulation`

The live migration ledger afterward contained 52 applied migrations, one historical rolled-back migration, and zero unfinished migrations. Both target migrations were recorded as applied. The four nullable provider-presence columns and the `qa_spin_operations` table were present. The same two migrations passed on disposable PostgreSQL 18 with synthetic data; historic synthetic users, calls, ledger entries, and grants remained unchanged, and 40 QA service assertions passed.

The first one-shot migration command failed with `P1001` because it bypassed the API entrypoint's `localhost` to `host.docker.internal` mapping. A read-only ledger check showed neither target migration had run. The retry used that mapping in the one-shot process and succeeded; it did not change application credentials or global configuration.

## Post-deployment checks

- Local and public HTTPS health: `200`.
- Anonymous QA Spin, QA coin-purchase, and QA OTP admin-target endpoints: `401`.
- Public iOS and Android release-note feeds: `200`, four existing entries each; no note data was changed.
- QA simulation operations and QA test-coin ledger entries after deployment: both `0`.
- `RTC_PROVIDER` remains `local`; real audio/video media was not enabled or verified.
- IP geolocation remains disabled. Trusted ingress and provider configuration are still required before enabling it.
- No AdMob real-ad completion or real purchase was enabled or verified. QA Spin and coin flows are simulations, with no redeemable funds.
- The current mobile binaries were not rebuilt. New mobile UI and device-side flows require a separate build from the pushed source.

## Mobile compatibility evidence

- iOS private Simulator build source: `b4c2d66`. The official sample SDK was verified. Signed-out Welcome screenshots were captured on iPhone with iOS 17.5, iPad with iOS 17.5, and iPhone with iOS 26.3.
- No authenticated iOS screens or signed-in user flows were tested. The screenshots prove the signed-out Welcome entry only.
- Android staging for source `b4c2d66` was prepared, but its build was blocked by the available RAM limit. No successful Android binary install, launch, or runtime test is claimed.

## QA-only configuration

The protected credential file was valid and contained only entries for the approved exact QA target set. Two existing accounts were bound to exact user IDs; other entries remained pending enrollment. QA Spin and demo-coin simulations require `NODE_ENV=development`, the explicit per-feature flag, the exact approved target, an active QA-marked account, and recorded terms and privacy consent. They are not real purchases, verified ad rewards, or redeemable credits.

Temporary creator discovery/host eligibility was configured only for an exact account ID bound to the protected QA credential file, after active/adult/QA/consent checks. The 24-hour window is `2026-12-23T08:00:00Z` through `2026-12-24T08:00:00Z`. No persisted creator role, application, room, listener, or presence was created. The assignment does not enable real audio or alter normal Connect Room membership. Remove its three `QA_TEMP_CREATOR_*` environment entries and recreate only the API to revoke early. Any already-issued LiveKit host token can remain valid until its existing five-minute TTL expires.

## Rollback

If API health or access boundaries fail, recreate only the API with the retained `960988e-cached` image using the existing protected Compose overlay chain, and verify local and public health plus the protected-route `401` checks. The two migrations are additive; keep them in place during an image rollback. Do not reset or restore the database to roll back these additions. Preserve the encrypted recovery artifact and unrelated services.

## Private QA release-note draft (not saved or published)

Prepare one private QA entry per platform with the same content and identity below. This draft is not a public mobile release and is not stored in the database.

```yaml
platform: IOS # second entry: ANDROID
channel: PRIVATE_QA
appVersion: Backend
buildId: API-b4c2d66
releasedAt: "2026-12-23T07:56:29.999Z"
fixes:
  - "Added backend support for creator discovery and Room navigation with guarded RTC presence checks; this does not imply live media."
improvements:
  - "Location-source fallback support is in place; IP-based GeoIP remains disabled pending trusted-ingress and provider setup."
  - "Allowlisted QA Spin and demo-coin flows are simulation-only, not purchases, verified ad rewards, or redeemable credits."
  - "Backend-only update; no new iOS or Android binary is included. Real audio/video media remains disabled."
```

## Guarded publication workflow

`ReleaseNotesSection` is available only in the Admin UI. Its API is protected by `AdminAuthGuard` and permits release-note management to the `ADMIN` role. The UI defaults the channel to `PRIVATE_QA`; private QA notes cannot be published. To prepare this draft, select `PRIVATE_QA`, save each platform entry, then review it in Admin. It remains absent from public feeds. If an owner later requests public publication, create a separate `PUBLIC` entry for each platform and use the separate **Publish** action with its explicit confirmation. The API writes `RELEASE_NOTE_CREATED` and `RELEASE_NOTE_PUBLISHED` audit events. Public feeds expose only `PUBLIC` entries whose release and publication timestamps are not in the future.

Public feed verification paths are `GET /api/v1/release-notes?platform=IOS` and `GET /api/v1/release-notes?platform=ANDROID`. No publication call or database write was made for this draft.
