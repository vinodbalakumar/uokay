# Mobile login and account creation

**Status:** Implemented locally. API tests and Expo bundles have automated verification. Native visual verification still requires an attached iOS or Android device.

## Design and shared components

The login route reuses the approved light mobile theme in `apps/mobile/src/theme.ts`. Brand colors are centralized in `colors`, with the login action using `primaryButton` (`#C60076`), `primaryDisabled` (`#E895C0`), and `primaryPressed` (`#AD0068`). Type styles for the heading, section label, field labels, inputs, body text, and buttons are shared through `typography`.

Use `UOkayLogo` for the original scripted UOkay asset. Do not substitute text, a square app icon, or a screen-sized wordmark. `OnboardingHeader` composes the logo with the 48-point back-button target and adult indicator. `LoginScreen` keeps the illustration in vector paths and uses a responsive scroll container so the keyboard can reveal all fields and the action. The same palette is the shared mobile standard for every screen. See the [mobile design system](mobile-design-system.md) before changing styles elsewhere.

Shared controls live in `LoginControls.tsx`, `CountryCodePicker.tsx`, `DateOfBirthField.tsx`, and `OnboardingHeader.tsx`. DOB belongs to onboarding Profile details, not Login. Keep color values in the theme rather than screen styles.

## Fields and validation

- Country is suggested from `expo-localization` region metadata. India is the documented fallback when the region is absent or unsupported. No location permission is requested. The searchable sheet matches country names, region codes, and calling codes, and selection remains user-controlled.
- Phone input uses `libphonenumber-js` metadata for international validation. A leading-plus number is parsed as an international number exactly once. Valid submissions are normalized to E.164 before the API request. Input permits international punctuation while limiting length.
- Date of birth is collected on onboarding Profile details and kept as an ISO date-only string (`YYYY-MM-DD`). The latest eligible birth date is computed at runtime and leap-day cutoffs are clamped to the last valid February date. Eligibility uses the full date, not a year subtraction. The date picker blocks future dates; the backend revalidates adult eligibility when saving and completing onboarding.
- Age confirmation and combined Terms/Privacy consent begin unchecked. Opening a legal sheet does not toggle consent. Validation appears after interaction, and values are owned by `App.tsx` so the legal sheet and Welcome back navigation preserve form input.
- OTP request is disabled until country, phone, age confirmation, and legal acceptance are valid. DOB validation happens on the onboarding profile details step. An in-flight ref prevents duplicate requests. The route advances only after the API accepts the request. Customer-facing errors are mapped to generic, actionable messages.

Self-entered date and checkbox confirmation establish an eligibility assertion only. They do not independently verify a person's identity or age. Public profile projections omit phone numbers and full dates of birth. The owner-only account export includes stored account data under the existing export contract.

## API contract and authentication

`POST /api/v1/auth/otp/request` accepts `{ "countryCode": "+1", "phoneNumber": "+14155552671" }`. E.164 is used by the mobile app. The API continues to accept legacy national digits paired with the country code. Invalid numbers and mismatched calling codes are rejected by the shared `libphonenumber-js` parser.

The current candidate has no SMS provider and defaults to `OTP_DELIVERY_UNAVAILABLE`. When an owner separately configures a protected QA credentials file, a request for an exact pre-existing QA account returns `{ "delivery": "QA_SIMULATION", "expiresIn": 300 }`; the API never returns the credential. Each entry binds E.164 phone, user ID, and one distinct 32-byte random Base64URL credential. The request and verification both check the same exact account binding. The mobile screen labels this as a private QA credential and accepts it only when the API identifies QA mode; normal OTP remains six digits.

`POST /api/v1/auth/otp/verify` accepts either a provider's six-digit code or, in QA mode only, the 43-character credential, plus the age and legal acceptance booleans. This candidate implements only the QA path; it rejects all six-digit inputs because no real SMS provider is configured. The server consumes the challenge once in a transaction, rejects attempts after five failures, and requires an existing exact QA user binding before updating that account. It cannot create an account from a QA credential.

The challenge persists a salted OTP hash, expiry, attempt count, creation time, and consumed time in `otp_challenges`. User identity and the unique E.164 phone, country code, nullable date of birth (`DATE` until onboarding completes), and accepted Terms/Privacy versions and timestamps remain on the existing `users` row. Migration `20261215190000_optional_date_of_birth` applied successfully to the local `uokay` database and preserves every existing DOB. Legal version values come from `TERMS_VERSION` and `PRIVACY_VERSION`, defaulting to `local-draft` for local development.

The local API applies rolling OTP request limits of four per phone per 15 minutes with a 30-second cooldown and 20 per network address per 15 minutes. The network key is hashed in memory and is not logged or persisted. Challenge verification permits five guesses. These limits are process-local and suitable only for the development adapter. A production SMS provider must use a distributed rate limiter and trusted proxy/IP configuration before production authentication can be considered. Production mode remains disabled by the repository's development-only configuration guard.

## Libraries

- `libphonenumber-js` supplies mobile and API number parsing.
- `expo-localization` supplies a device region without GPS.
- `@react-native-community/datetimepicker` supplies native date selection.
- `react-native-svg` draws the login phone illustration.
- `@expo/vector-icons` supplies accessible vector icons.

## Verification and limitations

Mobile unit tests cover phone normalization, US/India numbers, international pasted numbers, invalid input, exact age cutoff, invalid and future date rejection, and leap-year cutoff behavior. API tests cover E.164 normalization and local phone/network throttling. The additive API schema migration has been applied to the local native PostgreSQL database, and Prisma reports the schema up to date.

Android and iOS Expo JavaScript bundles export successfully. This verifies bundling only. The blue floating settings control does not appear in the Login component. The only app settings button is in the authenticated Home header. The root `dev:mobile` command sets `EXPO_NO_DEV_MENU=1` to suppress the Expo development menu. The current environment has no connected Android/iOS device, emulator, or `adb`, so actual native screenshots, keyboard behavior, VoiceOver/TalkBack checks, native picker interaction, and Android/iOS builds have not been verified. Tablet and accessibility font-scale layouts are implemented responsively but still need native visual review. No Login mockup image file was available in the current request context, so implementation follows the supplied written visual specification and existing Welcome design reference.

Real SMS delivery, provider failure behavior, distributed rate limits, and production identity/age checks are not implemented. No OTP verification screen redesign is included.
