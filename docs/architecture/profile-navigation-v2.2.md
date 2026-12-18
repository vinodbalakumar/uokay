# UOkay profile navigation and settings V2.2

**Branch:** `develop`  
**Status:** Profile route separation implemented, device visual QA pending  
**Visual reference:** The V2.2 profile mockup was not present in the repository or this workspace, so this implementation follows the approved Welcome theme and existing scripted `UOkayLogo` asset/component.

## Previous navigation defect

The profile dashboard sent Gender, Languages, and Interests to the shared `onboarding` screen. A `manageProfileSettings` flag changed the completion callback so the six-step onboarding component acted as a profile editor. This let a profile preference action open unrelated steps and made onboarding progress behavior part of an ordinary settings save. Restored sessions also scheduled a second `setScreen` after an asynchronous onboarding-status request, which could override navigation after the app had become visible.

The profile settings now use dedicated typed screen keys. Onboarding remains reachable from successful authentication or session restoration only when the backend says onboarding is incomplete. Session restoration waits for onboarding status with a short timeout and falls back to the authenticated profile state, removing the late route override.

## Profile route mapping

| Profile action | Screen key | Save/back behavior |
|---|---|---|
| Edit Profile | `edit-profile` | Saves changed name, nickname, and bio fields only. Unsaved edits prompt before leaving. |
| Profile photograph | `photo` | Camera/gallery updates only `avatarUrl`; return target is retained. |
| Choose Avatar | `avatar-selection` | Loads active catalogue entries and persists `defaultAvatarId` with uploaded-photo precedence. |
| Demo Wallet | `wallet` | Opens existing demo wallet experience. Credits remain disclosed as simulated and non-cash. |
| Creator & Host | `host` | Opens existing application workflow and actual status. Withdrawal requires confirmation. |
| Gender | `gender-settings` | Updates only gender through profile-preferences API. |
| Show Me | `discovery-settings` | Updates only discovery preference. |
| Languages | `language-settings` | Loads language catalogue and updates selected language IDs only. |
| Interests | `interest-settings` | Loads interest catalogue and updates selected interest IDs only. |
| Call Availability | `call-settings` | Saves audio and video booleans independently. |
| Privacy & Safety | `privacy` | Opens account data export/deletion and blocked-account entry points. |
| Settings icon | `settings` | Opens account settings. |

The route map is centralized in `apps/mobile/src/profile-navigation.ts`. Dedicated preference screens reuse the catalogue and partial-update APIs, maintain local selections on errors, and never render onboarding progress. After a successful save, the API-returned profile updates the in-memory session and the app returns to Profile. Android hardware back and a left-edge swipe on iOS return through the profile flow. Edit and preference pages confirm when leaving with unsaved changes.

## Dashboard and profile editing

The Profile dashboard is compact and uses the shared scripted logo, a circular back button, a small settings control, account avatar/status, dedicated Edit Profile action, demo wallet and host status cards, and six separate preference/safety rows. The back button returns to the route that opened Profile, with Home as the normal entry point. Android hardware back and the edge-swipe path use the same return route. Long preference summaries are clipped to one line with a remaining-count suffix. Wallet history and the host application form are no longer embedded in the dashboard.

Edit Profile contains profile image management, private full name, public nickname, About me, character count, and Save Changes. Updates are partial and do not send languages, interests, gender, discovery preferences, call preferences, or wallet information.

## Avatar availability and behavior

The new avatar selector consumes the existing `GET /api/v1/master-data/avatars` catalogue, supports responsive columns, selection, randomization, and `defaultAvatarId` save. Shared avatar rendering prefers a valid uploaded profile image and then a secure remote default-avatar asset, with the existing initials/person fallback for missing or invalid image sources.

The local API returned **0 active avatar catalogue entries** during this work. The selector therefore displays a factual empty state. No fictional portrait assets, broken URLs, or generated catalogue rows were added. The promised catalogue of 25 male and 25 female illustrations, neutral options, persistent automatic assignment, and approved asset licensing remain unimplemented until the artwork and catalogue are populated. Removing an uploaded photo exposes a saved default avatar when one exists.

## API and database changes

No database migration or API endpoint was added for V2.2 navigation. The mobile client reuses existing endpoints:

- `GET /api/v1/profile/me`
- `PATCH /api/v1/profile/me`
- `PATCH /api/v1/profile/me/preferences`
- `PUT /api/v1/profile/me/languages`
- `PUT /api/v1/profile/me/interests`
- `GET /api/v1/master-data/languages`
- `GET /api/v1/master-data/interests`
- `GET /api/v1/master-data/avatars`

`ProfileUpdate` now includes the already-supported `defaultAvatarId` field so an approved avatar can be selected without another API contract. This continues to validate and persist through existing profile-service logic. No credentials or database configuration were added.

## Verification

- Mobile TypeScript typecheck: pass.
- Mobile lint command: pass. In this project, `lint` runs the TypeScript check.
- Mobile unit tests: **68/68 pass**, including route mapping, onboarding guard, catalogue selections, and JSX text-child regression checks.
- API typecheck: pass.
- API tests: **76/76 pass** across 16 suites.
- Expo Android JavaScript export: pass.
- Expo iOS JavaScript export: pass.
- Local API health check: pass, PostgreSQL reports healthy.
- Avatar catalogue check: returned 0 entries.
- Native visual verification: not completed. No Android `adb`/device is available on the host, no iOS Simulator/Xcode environment is available, and the V2.2 mockup was not supplied in the workspace. The exports confirm JS bundling only, not a native launch or screenshot comparison.

No V2.2 inception or construction artifacts / AI-DLC workflow files were present in the repository. The requested parallel review was used for mobile and backend audits, then implementation was integrated into the existing `App.tsx` screen-state architecture specified by `apps/mobile/AGENTS.md`. No speculative AI-DLC framework was introduced.
