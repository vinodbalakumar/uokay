# Private QA API rollout — RTC pair gate OFF

- API source: `167c41a6849481486306437774f383b8b1644a27` (verified develop).
- Candidate image: `uokay-api-private-qa:167c41a-rtc-pair`.
- Image ID: `sha256:31501acc826d1331864b28badca5197cc412f70905767253ba06141ed90e50c4`.
- Source archive SHA-256: `28eddf5d18c2ac3ff60c3b1a2c3abab9e6ea17c8cd50f3186103dfc9cb984cd5`.
- Previous rollback image retained: `uokay-api-private-qa:3ceeefe-private-video`, image ID `sha256:c92ffebe48e1c5bd52d02f61626f553385e11be4edd23fc75044beee7c31b938`.
- Scope: private QA API development only, not production or mobile store release.

## Evidence

The cached build had Prisma schema validation and client generation, Nest compilation, expected artifact checks and exact source provenance verification. The first build was stopped by the existing memory guard before launching a build; after the dedicated Android QA emulator closed, normal preflight passed without lowering that guard. The compiled QA RTC gate was independently checked inside the candidate with no network.

Both approved QA accounts were verified eligible by a read-only DB check. No account IDs, phone numbers, tokens or session IDs are recorded here. The operator-approved two-account binding was staged in an ACL-restricted feature OFF overlay and environment comparison established no unrelated environment or existing bind-target changes.

A new ACL-restricted encrypted PostgreSQL recovery backup was made before migration: custom-format archive verified via `pg_restore --list`, encrypted with Windows DPAPI CurrentUser, decrypted bytes checked against the original archive digest, then only the generated plaintext scratch removed. Encrypted artifact size: 8,443,014 bytes; SHA-256: `9f484bb3ee27997d3bb6182d56b274f08495ba30acb3b2b906b294b3612c99af`. Restoration was not performed against any DB.

The immediate pre-rollout read-only check showed no engaged calls and seven active refresh sessions. The normal one-shot Prisma migration deployed the two pending additive migrations:

- `20261223170000_native_push_delivery_outbox`
- `20261223203000_qa_advertiser_analytics`

The migration ledger moved from 56 to 58 applied, with one existing historical rollback and zero unfinished migrations. All five expected new tables exist. These are additive migrations; no data reset, rewrite, manual migration-history action or rollback was performed. The SQL migration files do not contain an explicit transaction covering both migrations.

Only the API container was recreated with the candidate; all other service container identities remained unchanged. New API health was healthy; local/public health and website returned HTTP 200. Unauthenticated QA video metadata, video stream and current-call endpoints continued to return 401. The owner-provided protected QA video retained the expected size and digest. Seven active refresh sessions remained, and zero engaged calls were reported after deployment.

The staged runtime retains `NODE_ENV=development`, `RTC_PROVIDER=local`, `LIVEKIT_QA_PAIR_ENABLED=false`, `LIVEKIT_CALL_ROOMS_EXPLICIT_ONLY=false`, and `LIVEKIT_PUBLIC_MEDIA_READY=false`. No provider push credentials were added. No real payment, cash-out, SMS, production notifications or recording was enabled. The two native devices had previously verified signaling directions only, not actual WSS/RTP media.

## Next controlled gate

A separate protected ON overlay remains unapplied. It references existing owner-only QA RTC credentials without copying or printing values, retains the exact same two QA UUIDs and unrelated settings, and adds only a dedicated private internal network alongside the API's existing default network. The API container must securely resolve the exact TLS hostname against the private internal proxy alias and validate the trusted certificate; the two device clients likewise require verified local routes. No public router or DNS exposure, certificate validation bypass, or broad firewall change is implied.

Enable only after the local-route proof and explicit rollout authorization, then verify both native QA account call directions, scoped mic/camera, room membership rejection, expiry/cleanup, and actual two-way media. Until delivered media is proven, billing and recording remain disabled. On failure return to the verified OFF configuration and previous image if necessary; preserve additive DB migrations and encrypted recovery artifact, avoiding database reset.

### Internal network proof

An ephemeral container from the exact candidate image joined the dedicated internal-only Docker network. The existing TLS proxy alias resolved using ordinary Docker DNS; a Node HTTPS GET to the exact RTC hostname returned HTTP 200 with `authorized=true`, without any trust bypass. A second ephemeral container used the bundled `RoomServiceClient` and existing restricted isolated QA credentials for a fresh diagnostic room: create, read, delete and post-delete absence all passed. No actual account or participant token was issued; the live API was not attached to the network, recreated or changed. Both temporary containers exited and were removed. Live API health remained healthy, provider remained `local`, and the pair gate remained OFF. This verifies the proposed internal server control-plane path, not native device ingress or actual account calls.
