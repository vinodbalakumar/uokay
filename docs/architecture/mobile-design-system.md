# UOkay mobile design system

**Status:** Approved shared visual system for UOkay mobile and public website  
**Source of truth:** [`apps/mobile/src/theme.ts`](../../apps/mobile/src/theme.ts), mirrored as CSS custom properties in [`apps/website/src/styles.css`](../../apps/website/src/styles.css)

## Brand direction

Every mobile screen uses the approved premium light treatment established by Welcome and Get to Know UOkay. Use warm off-white page backgrounds, white cards, navy text, UOkay pink actions, electric-blue secondary actions, and restrained lavender accents. Audio and video can have distinct pink and blue emphasis while keeping the same typography, spacing, borders, control shapes, and light surfaces.

Use the original scripted mark through the shared `UOkayLogo` component. Its image must use `contain` scaling and the asset's original aspect ratio. Do not substitute typed brand text, the square app icon, a large background wordmark, or an independently resized copy.

The public website uses the exact same approved transparent logo artwork from `apps/mobile/assets/uokay-logo-light.png` on light surfaces and `uokay-logo-dark.png` on the dark footer. Preserve its aspect ratio with `object-fit: contain`. Do not recreate the logo with text or CSS shapes. The website mirrors the mobile palette through named CSS custom properties in its existing stylesheet. Reuse those properties across website pages rather than adding page-specific brand colors.

## Canonical color tokens

| Role | Token | Value |
|---|---|---|
| Brand pink | `primary` | `#EC008C` |
| Primary button | `primaryButton` | `#C60076` |
| Primary pressed | `primaryPressed` | `#AD0068` |
| Primary disabled | `primaryDisabled` | `#E895C0` |
| Secondary blue | `secondary` | `#1683FF` |
| Secondary pressed | `secondaryPressed` | `#0065D6` |
| Accent purple | `accent` | `#A855F7` |
| Page background | `background` | `#FFFCFA` |
| Card surface | `surface` | `#FFFFFF` |
| Primary text | `textPrimary` | `#111B35` |
| Secondary text | `textSecondary` | `#64748B` |
| Muted text | `textMuted` | `#64748B` |
| Pink surface | `pinkSurface` | `#FCE5F1` |
| Blue surface | `blueSurface` | `#E6F0FF` |
| Lavender surface | `lavenderSurface` | `#F1EBFC` |
| Border | `border` | `#EEEAF3` |
| Input border | `inputBorder` | `#E2E8F0` |
| Focused input | `inputFocused` | `#EC008C` |
| Error | `error` | `#DC2626` |
| Error surface | `errorSurface` | `#FEF2F2` |
| Error border | `errorBorder` | `#FECACA` |
| Success | `success` | `#16A34A` |
| Success surface | `successSurface` | `#F0FDF4` |
| Warning | `warning` | `#F59E0B` |
| Reward coins | `coins` | `#F5B82E` |
| Busy surface | `busySurface` | `#FEF3C7` |
| Offline status | `offlineStatus` | `#94A3B8` |

The divider, modal scrim, and five-second dark splash are also defined in `theme.ts`. These are semantic exceptions and must remain centralized there.

## Usage rules

- Import `colors`, `typography`, `spacing`, `radius`, and `sizes` from the shared theme. Do not put raw hex, RGB, or RGBA values in screens, components, or `App.tsx`.
- Prefer canonical semantic names such as `textPrimary`, `primaryButton`, `accent`, and `surface` in every component.
- Primary calls to action use `primaryButton`, `primaryPressed`, and `primaryDisabled`. Secondary actions use `secondary` and `secondaryPressed`.
- Keep status feedback semantic. Use success and warning colors for their status meaning and the error, error surface, and error border tokens for errors. Do not use status colors for brand decoration.
- Keep cards and sheets light with white surfaces and subtle borders. Use pink, blue, or lavender surfaces for selected and decorative states. Avoid adding a new dark page theme.
- Keep existing component layout and behavior intact when applying palette changes. Product state such as online, success, warning, error, and demo coin balance retains its semantic meaning.
- The public website and mobile app share the same pink, blue, purple, navy, light surfaces, and logo. The website can use its responsive web layouts, while retaining these same brand roles and semantic colors.
- Extend the shared theme when a genuinely new semantic color is needed, add a theme assertion, and document its role here. Do not create another theme file.

## Shared components

Use `UOkayLogo`, `OnboardingHeader`, `BackButton`, `AgeIndicator`, `LoginControls` (`PrimaryButton`, `FormInput`, `AppCheckbox`, `PrivacyInformation`, and inline validation), `CountryCodePicker`, `DateOfBirthField`, and `LegalDocumentSheet`. Check for an existing component before creating another version.

`App.tsx` keeps the current screen flow. Its shared `Button`, cards, inputs, notices, navigation, and chat surfaces use the same theme tokens as the focused screen components. Do not introduce another navigation or styling framework for an individual screen.

## Home discovery carousel

Home keeps one vertical scroll container and an independent horizontal `Animated.FlatList` for profiles. Profile card width is derived from available content width, capped for tablets, and centered using symmetric side insets so the first and last cards can snap to center. Item size does not change during scrolling. Scroll offset interpolates scale, opacity, border color, and subtle shadow for the centered card; pagination follows the same list offset. Animations run only during scroll interaction.

Discovery results remain server ordered: available profiles, then busy profiles, then eligible offline profiles. Only `AVAILABLE` users receive call actions, with audio and video rendered from each profile's current capabilities. Offline and busy cards offer profile viewing instead. Unknown presence stays neutral. These client states are not a substitute for backend call eligibility checks.

## Verification guidance

When changing the palette, run `pnpm --filter @uokay/mobile test`, mobile typecheck, and mobile lint. The theme tests should protect the required token values, semantic aliases, surface roles, and text contrast. Review Welcome, Get to Know UOkay, Login, Home, Connect, Settings, chat, and any touched feature screens on an actual device before claiming visual parity. Bundle exports and type checks do not count as visual verification.
