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

### iOS protected download compatibility rollout

The exact integrated source `536c176ef106169b69589f7331c017aee6e1c025` adds an authenticated whole-video download for native clients. The guarded offline cached build passed Prisma validation/generation and Nest compilation; candidate `uokay-api-private-qa:536c176-ios-video`, image SHA256 `d95a05995bc2c99a368f6f782161ee3e6fb5e0a2786e54b2244eaf77ae46ee99`, archive SHA256 `9cd7722917b39aecf592f3026c435e0af6550102fa3bc6e80e0924d80cb078fa`. Prisma schema/migrations unchanged versus 167c41a; no migration, data reset, or database rollback was performed. Existing encrypted recovery artifact retained. Immediate pre- and post-rollout counts unchanged: zero engaged calls, seven active refresh sessions, 58 applied migrations, one old rolled-back migration and zero unfinished. Only the API was recreated with an image-only Compose overlay; all other running container IDs stayed unchanged. Local/public API health and website returned 200 after startup, protected video metadata/stream/new download and current-call endpoints returned 401 unauthenticated. Protected clip remains 10,824,888 bytes, SHA256 `1c2e317dcc7c6d4e54495377a8724773dbd74081a4e64dcccf5df4a8cd621323`. Previous verified API 167c41a is retained for rollback. All RTC gates remain OFF and the API retains its original network; native playback and real call media require separate device verification. No FCM/APNs credentials, live funds, billing or recording were enabled.

### Database clock correction rollout

Exact source `7eb1234fcbf94f294c529f492d865765246eeec3` cached offline build passed schema validation, Prisma generation and Nest compilation after the Android packaging job ended at its RAM guard. Candidate `uokay-api-private-qa:7eb1234-spin-clock`, image SHA256 `74a47d0ff5e8095b10a67e56ba7aa148dfe2910a98974caab02889832b5b314b`, archive SHA256 `a11416f66540f411cb2eca327b671a59bf01ba4003f0a46d2e41726df9503802`. No Prisma schema or migration changes. Only the API image was replaced; previous 536c176 image retained; other service identities unchanged. Local/public health and website returned 200, protected video metadata/stream/download and current calls returned 401 unauthenticated, clip digest unchanged. Before/after read-only aggregates: zero engaged calls, eight active refresh sessions (one legitimate additional QA login after prior rollout), 58 applied migrations, one historical rollback and zero unfinished. Internal RTC pair gate stays OFF, provider local, public media false. No manual reward, account data, session, migration or production provider change. Natural full playback and exactly-once reward remain to be verified on device.

### Alternate RTC-only owner binding rollout (OFF)

Exact source `b517f761b077fe2051503f9e40e434cf2e349daa` built successfully after native APK packaging completed and dedicated AVD gracefully stopped; cached offline Prisma validation/generation and Nest compilation passed. Candidate `uokay-api-private-qa:b517f76-rtc-owner-bindings`, image SHA256 `f8dbc5fc22e8c251a09cf156adf11b07125b21c274012fbe032b924c5ceef8be`, archive SHA256 `3aae65faa5f23cc84f303bb15b064617762831eb335ecd1d69125afb6fe26e71`. No schema or migration change. The API-only image replacement preserved eight active sessions, zero engaged calls, 58 applied migrations, one historical rollback and zero unfinished; other running service container identities unchanged. Health 200 local/public, website 200, unauthenticated protected video metadata/stream/download/current call 401; protected clip digest unchanged. New RTC dedicated owner-binding module exists in the compiled candidate. Prior 7eb1234 image and encrypted backup retained. Separate owner-approved alternate pair proof remains protected and **unmounted**; existing OTP credential data unchanged. Alternate pending overlay remains unapplied. RTC_PROVIDER remains local, pair/public/explicit-room flags OFF. No real media tokens, call, recording, push, phone networking or billing were enabled.
