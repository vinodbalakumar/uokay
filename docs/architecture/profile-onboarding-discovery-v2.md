# UOkay onboarding, profile, and discovery V2

**Status:** partial implementation on `develop`  
**Design reference:** approved UOkay Welcome design system. The V2 mockup itself was not available in the current workspace, so this change follows the existing Welcome palette and shared logo components.  
**Scope:** onboarding flow, profile preferences, catalog APIs, server discovery filters, and independent call availability.

> V2.2 profile route separation, partial profile saves, avatar selector availability, root cause, and verification status are documented in [profile-navigation-v2.2.md](./profile-navigation-v2.2.md).

## Design and navigation

The existing Welcome, Splash, Login, and OTP screens remain in the current app-state navigation. After OTP verification, incomplete accounts enter the six-step onboarding flow.

1. Gender
2. Discovery preference
3. Spoken languages
4. Interests
5. Profile details
6. Call preferences
7. Profile ready, then Home

The progress indicator uses the six input steps. Each step persists before navigation. `GET /api/v1/onboarding/status` derives the earliest missing required step from saved values, so an incomplete account resumes at the missing step without erasing completed values. An incomplete record stored at the legacy step-7 sentinel is clamped to the real final step (Calls), rather than restarting at Gender. Completed accounts remain on Home after sign-out/sign-in; the mobile fallback honors the persisted `onboardingCompleted` flag even if status lookup is temporarily unavailable. Date of birth is collected on Profile details, not Login, and completion verifies adult eligibility, gender, discovery preference, profile basics, at least one language, and at least three interests.

The flow reuses the centralized theme in `apps/mobile/src/theme.ts`, including the approved light background, scripted logo, pink and blue accents, and existing typography. Audio and video preferences are independent switches. Audio uses blue emphasis and video uses pink emphasis. No page-specific theme file or new navigation library was introduced.

## Shared components and mobile behavior

- `OnboardingFlow` implements the six steps, numeric progress, catalogue search and selection, retry states, field preservation, and backend persistence.
- `OnboardingHeader` and the existing `UOkayLogo` preserve the approved branding.
- `ProfileAvatar` resolves uploaded images and falls back to accessible initials/person glyphs for missing or invalid sources.
- `ProfilePhotoManager` supports camera/gallery actions and removal using the existing profile-photo API. It does not offer avatar selection while the catalogue has no actual assets.
- The profile call-availability controls now update audio and video separately.
- Language and interest choices in onboarding are loaded from backend catalogues. UI-language preferences remain separate.
- The onboarding Continue action is pinned in a fixed footer outside the catalogue scroll area, so it remains visible while language or interest results scroll.

## API contracts

All endpoints use the existing `/api/v1` prefix and `{ data: ... }` wrapper.

| Method and path | Purpose |
|---|---|
| `GET /master-data/languages` | Active language entries with code, English/native names, region, direction, popularity, and aliases |
| `GET /master-data/interests` | Active interest categories and nested interests |
| `GET /master-data/avatars` | Active avatar catalogue. Currently empty until assets are added |
| `GET /onboarding/status` | Persisted completion state and derived earliest missing step |
| `PUT /onboarding/progress` | Save `{ step }` for resume |
| `PUT /onboarding/date-of-birth` | Save an owner-only date-only DOB and enforce adult eligibility |
| `POST /onboarding/complete` | Validate required fields and complete onboarding |
| `GET/PATCH /profile/me` | Read or update the authenticated profile |
| `PATCH /profile/me/preferences` | Update gender, discovery preference, and independent call preferences |
| `PUT /profile/me/languages` | Save selected `{ ids }` |
| `PUT /profile/me/interests` | Save selected `{ ids }` |

Legacy `/api/v1/me` profile routes and `callAvailability` remain for compatibility. The user profile contract keeps full name, phone, DOB, discovery preference, and onboarding state out of public discovery responses. Public profiles include only the approved discovery fields and call flags.

## Database and migration

Migration `20261215190000_optional_date_of_birth` makes `users.dateOfBirth` nullable for newly authenticated accounts until they provide an eligible DOB on Profile details. It preserves all existing DOB values and is applied to the local `uokay` database.

Migration `20261215150000_onboarding_master_data_v2` was applied to the verified local PostgreSQL database `uokay` on `localhost:5432`. It is additive and preserves existing profile values.

The migration adds gender, discovery preference, onboarding step/completion, independent audio/video flags, and `defaultAvatarId` to `users`. Existing single call availability is mapped to corresponding booleans. Existing accounts missing V2 requirements resume onboarding; already-complete accounts remain complete.

New master data tables are `language_master`, `language_aliases`, `interest_categories`, `interest_master`, and `avatar_master`. They include primary keys, unique codes, active/order indexes, and foreign-key behavior. User language and interest selections continue using the existing human-readable string arrays for compatibility rather than introducing duplicate join tables in this migration. Mobile resolves existing labels or aliases to catalogue IDs for selection, then the API stores the catalogue's display labels back into the existing arrays. The avatar table has no seeded rows.

The added user fields are nullable `gender`, nullable `discoveryPreference`, integer `onboardingStep`, boolean `onboardingCompleted`, boolean `audioCallsEnabled`, boolean `videoCallsEnabled`, and nullable FK `defaultAvatarId`. `language_master` stores `id`, unique `code`, English/native names, optional region, text direction, sort order, popularity, active state, and timestamps. `language_aliases` uses `(languageId, alias)` as its composite primary key. `interest_categories` stores unique code, label, order, and active state. `interest_master` stores category FK, unique code, label, optional icon key, order, active state, and timestamps. `avatar_master` stores unique avatar code, gender category, asset key, display name, order, active state, and timestamps. Catalog tables have indexes for active/order and category/gender lookups. Interest categories use restrict deletion; removing an avatar referenced by a user clears that avatar reference.

Seeded catalogue counts verified through the running API are 71 languages, 18 interest categories, and 44 interests. This includes the requested Indian, Philippine, and international sets. Catalogues are migration-seeded, so runtime admin CRUD is not yet available.

To inspect migration state, run `pnpm --filter @uokay/api exec prisma migrate status`. The additive migration has no destructive rollback script. If rollback is required after user data is written, prefer a forward corrective migration. Do not drop referenced master rows or user values.

## Discovery, calls, and privacy

Discovery applies selected gender preference in PostgreSQL query filtering. Women maps to female candidates, Men to male candidates, and Everyone leaves the gender filter open. Other-gender accounts without an explicit preference return no matches. Existing self, inactive-account, and block filters remain in place.

Direct and matched calls query the recipient's appropriate audio/video flag, and acceptance checks availability again. A user can enable both, either, or neither. Existing RTC/provider limitations remain unchanged.

Public profile mapping excludes full name, phone number, date of birth, discovery preference, onboarding progress, and the member's raw presence preference. It includes calculated age when available; accounts without DOB are excluded from discovery. Members can optionally share a manually entered or reverse-geocoded city/region label; the client saves the label only and never transmits or stores coordinates. This label is descriptive, unverified and not used for proximity matching. Effective presence is `AVAILABLE`, `BUSY`, `DO_NOT_DISTURB`, `AWAY`, `OFFLINE`, or `UNKNOWN`. Availability requires a fresh heartbeat and confirmed absence of engaged calls; unknown presence is not presented as online. Foreground heartbeat refreshes every 30 seconds and Home/Connect refresh discovery while visible every 15 seconds. A background disconnect stores the actual offline transition time without rewriting the last heartbeat; abrupt process termination falls back to the five-minute heartbeat expiry. Public offline profiles include `offlineSinceAt` where known, and the UI shows a compact elapsed duration. An authenticated foreground return refreshes the heartbeat and clears the previous offline transition immediately. Members can choose Online, Appear offline, Do not disturb, or Away from Profile. Away supports a two-day preset and custom local-time start/end timestamps; a future schedule does not affect current call availability, active Away is excluded from instant-call discovery and cannot receive new calls, and it expires at its configured end. Presence changes cancel queued/ringing requests; call acceptance and pairing recheck the preference while holding participant locks. Gender is included as a profile field. DOB eligibility is checked against the actual birth date on the backend. Self-reported DOB remains age eligibility input, not identity verification.

## Testing and evidence

Executed during this change:

- API Jest suite: 16 suites, 76 tests passed.
- Mobile test suite: 63 tests passed, including a TSX whitespace-child regression check for React Native text-node errors.
- API TypeScript typecheck passed.
- Mobile TypeScript typecheck passed.
- Prisma schema validation and client generation passed.
- Local PostgreSQL migration deployed successfully.
- Running API returned 71 language entries, 18 interest categories/44 entries, and zero avatar entries.
- `git diff --check` passed.

Native device screenshots and native application builds were not verified. `adb` is unavailable in this environment, and no iOS Simulator is available on this Windows host. Android and iOS JavaScript bundle exports passed. A web export was attempted but Expo skipped it because `web` is not enabled in the app's configured platform list. The approved V2 mockup was not attached to this turn, so pixel-level comparison is pending.

## Remaining work and limitations

- Create and license 25 distinct male and 25 distinct female avatar illustrations plus the neutral collection. Until then, no random avatar assignment is performed, and the avatar catalogue is empty.
- Add admin role-protected CRUD and audit logging for languages, aliases, interests, categories, avatars, and onboarding configuration.
- Add focused dedicated edit screens for gender, discovery preference, language, and interest management. The current profile preference rows reopen the prefilled six-step onboarding flow, and the separate edit form covers name, nickname, bio, and photo.
- Add unsaved-changes confirmation and a sticky save action to the edit form.
- Make the minimum-interest threshold a server-managed configuration value; the mobile and completion checks currently use the requested minimum of three.
- Add a normalized user-language/user-interest relation model if catalogue-driven querying outgrows the existing compatibility arrays.
- Add coordinated dark-theme token support; this implementation remains on the already-approved light design.
- Add backend pagination and online/language/interest discovery filters requested in V2. The existing discovery endpoint retains its current response contract.
- Add broader end-to-end tests for onboarding, discovery, call restrictions, and actual profile response privacy against a migrated local database.
- Add an authenticated local end-to-end registration/onboarding run. The live checks in this change exercised health and public catalogue endpoints, while onboarding service behavior is covered by tests.
- Verify actual responsive rendering on supported phones and tablets when native device tooling is available.
- AI-DLC configuration, phase artifacts, and hooks were not present in the repository when inspected. The task was coordinated with parallel implementation agents and documented here rather than inventing project-specific AI-DLC steps.
