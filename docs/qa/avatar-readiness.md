# Avatar system acceptance status

Updated 2026-12-17. This is an implementation/readiness record, not a claim of complete visual acceptance.

| Requirement | Implementation / evidence | Status |
|---|---|---|
| Premium image inventory | 25 female + 25 male + 5 neutral portraits, 512 x 512 optimized JPEG; 55 local files referenced by the manifest. 20 are owner-sheet crops; 35 are original fictional generated art. | Implemented; asset inventory passes and sample crops visually inspected. |
| Stable automatic assignment | `AvatarMaster`, `User.defaultAvatarId`, existing assignment helper/migration; only changes when no matching active assignment exists. | Implemented in code; migration applicability is checked separately by `prisma migrate status`. |
| Legacy accounts | Additive catalog assignment plus `20261217100000_default_avatar_full_art`, which activates bundled female/male entries and adds neutral 02–05 without changing existing assignments. | Migration applied to local system PostgreSQL; verified 25/25/5 active catalog counts. Production was not touched. |
| Manual selection | `AvatarSelectionScreen`: collection tabs, current/selected preview, virtualized grid, randomize, upload photo and save. Cross-collection avatar choice does not change gender/discovery preference. | Code and focused tests pass. |
| Upload priority and fallback | Uploaded URL/data image first; persisted catalog image next; local category fallback. Failed remote images recover to local artwork. | Implemented; actual native crop/failure visual checks pending. |
| Catalog API | `GET /api/v1/master-data/avatars` returns active records; `PATCH /api/v1/me` rejects inactive/unknown IDs. | API profile tests pass 6/6; API typecheck passes. |
| Bundle impact | 55 JPEG assets together are under 2.3 MB; statically required and 512px, no runtime fetch. | Source measured. Full release bundle/memory benchmark not measured. |
| Screenshots and devices | Android SDK and a Pixel 7 API 36 emulator are installed and online. No device screenshots were captured. | BLOCKED: Android native CMake build exceeds Windows' 260-character path limit in generated React Native code; iOS native verification requires macOS/Xcode. |

The asset manifest and details are in `apps/mobile/avatars/README.md` and `docs/architecture/avatar-system.md`. The male source artwork has circular masks embedded, which may be visible in the Home's wide portrait presentation.
