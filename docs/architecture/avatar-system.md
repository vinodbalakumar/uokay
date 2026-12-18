# Avatar system

The mobile app resolves portraits in this order: uploaded profile photo, persisted `defaultAvatarId` catalog entry, gender-appropriate bundled fallback, then the legacy neutral artwork when applicable. Images are local, statically required JPEGs; the app does not fetch or generate avatar art at runtime.

## Persistence and assignment

`AvatarMaster` is the backend catalog, and `User.defaultAvatarId` is the stable persisted assignment. `ensureDefaultAvatarAssignment` assigns an active catalog entry once for the stored profile gender and uses a conditional update to avoid overwriting a concurrent profile change. The existing avatar catalog migration backfills active adult or age-unverified accounts without an avatar and preserves uploaded photos. `PATCH /me` validates that manually selected IDs are active. Manual selection may use any collection and does not update gender or discovery preferences.

Migration `20261216150000_premium_avatar_catalog_alignment` was superseded for the completed local catalog by additive migration `20261217100000_default_avatar_full_art`. The new migration restores the stable colon-delimited asset keys and activates the 50 bundled female/male entries, updates the neutral 01 key, and inserts neutral 02–05. It does not change existing user assignments or clear uploaded images. Applied to local system PostgreSQL on 2026-12-17; verified active counts are FEMALE 25, MALE 25, NEUTRAL 5. Production was not touched and no PostgreSQL Docker service was used.


## Local assets and UI

`apps/mobile/avatars/avatar-manifest.json` maps active app asset keys to local files. The portrait directory sits at the mobile project root so Metro's LAN asset URLs resolve to real files in a monorepo. `avatar-assets.ts` uses static `require()` entries so Metro includes and caches images in the app bundle. `ProfileAvatar` is shared by profile headers, Home cards, discovery, calls and other profile contexts. `AvatarSelectionScreen` provides collection tabs, a selected-image preview, virtualized grid, randomize, photo upload and explicit save. Switching collections only changes the selected avatar ID.

If a bundled portrait fails to decode on a device, `ProfileAvatar` renders the original catalog entry's matching vector portrait. It never substitutes a different member's photo. Changing the selected key or profile gender clears prior image-load failure state so a previous failure cannot blank the next selection.

## Inventory and limits

The bundle contains 28 female, 27 male and 6 neutral 512 x 512 JPEG portraits (61 total). Female and male 01–10 are crops from owner-supplied reference sheets; female and male 11–25 and neutral 01–05 are original fictional portraits generated for this product. Female 26–28, male 26–27 and neutral 06 add the requested cute, soft 3D South Asian portrait style as original fictional artwork. The generated images are not intended to depict identifiable users or celebrities. Files are optimized to approximately 30–73 KB each. `avatar-manifest.json` maps all 61 assets to local files; the additive catalog migration introduces only new IDs and preserves existing assignments.

The neutral artwork is a portrait collection intended for accounts that choose the neutral category; it is not a runtime gender inference. No stock portraits or external image URLs are used.

## Verification

Focused mobile asset/resolution tests pass 8/8; mobile TypeScript check passes. Asset inventory verifies 55 manifest records (25/25/5), all files present, with 512 x 512 JPEG output. Sample crops were visually inspected. API profile-service tests previously passed 6/6. Native screenshot verification remains pending: Android build/install previously failed in CMake because generated React Native Safe Area Context paths exceeded Windows' 260-character path limit; no APK was installed in that check. iOS device or simulator testing requires macOS/Xcode.
