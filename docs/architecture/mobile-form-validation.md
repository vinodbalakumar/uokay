# Mobile form validation standard

**Status:** Required for all new and maintained UOkay mobile forms  
**Shared behavior:** [`apps/mobile/src/form-validation.ts`](../../apps/mobile/src/form-validation.ts)  
**Current example:** [`apps/mobile/src/LoginScreen.tsx`](../../apps/mobile/src/LoginScreen.tsx)

## Core rule

Validation and error visibility are separate decisions. Calculate validity whenever values change so actions can be enabled or disabled without displaying an error. Show a field's error only after that same field is touched, or after a genuine form submission attempt. Focus alone is not touch. A form-wide “interacted” flag must never be used to expose every field's error.

Every controlled field has a value owned by its screen or form, independent `touched` and `dirty` interaction metadata, a field-specific validator, and a submission-attempt state when the flow can submit an incomplete form. `form-validation.ts` supplies the shared interaction and button-gating helpers. It intentionally adds no form library dependency. If a future form introduces React Hook Form, use field-level `touchedFields` and an `onTouched` or `onBlur` validation mode, with on-change revalidation after an error is visible.

## Interaction rules

- Initial render is neutral. Do not show required-field messages, red borders, or error icons on an untouched form.
- Text input focus applies the normal focused border only. Do not mark the field invalid while the user is entering a value for the first time.
- On blur, validate that field. Once its error is visible, revalidate its own value on change and clear the error immediately when valid.
- For pickers, opening, dismissing, or cancelling does not touch the field. Mark it touched and validate only after a value is confirmed.
- Checkboxes begin unchecked and visually neutral. Their own interaction may expose their own error. Opening Terms or Privacy pages is not checkbox interaction and does not accept consent.
- Use the shared `FormInput` error prop for field-specific errors. Keep server/network errors separate from field validation messages.
- A disabled action may depend on form validity, but calculating that state must not mutate touched, dirty, submitted, or error-visibility state.
- Guard asynchronous submit actions against duplicate requests. Client validation is for UX and never replaces API validation.
- Keep error messages in the field's layout flow below the control to avoid overlap. Preserve scroll and keyboard access to the current field and primary action.
- Use `colors.inputFocused` (`#EC008C`) for focus and `colors.error` (`#DC2626`) only for visible validation failures.

## Login implementation

Login tracks independent interaction metadata for country, phone, date of birth, age confirmation, and legal consent. Phone errors appear on that phone field's blur and clear as the number becomes valid. Date-of-birth errors appear only after selection is confirmed, not when the date sheet opens. Age and legal errors are gated by their own state. The Get OTP enabled state uses `canRequestOtp` as a pure validity gate. It still requires a supported country, a valid international number, an adult date of birth, both confirmations, both legal consents, and no active request.

The API request path retains its independent country/phone parsing, age eligibility, age confirmation, and terms/privacy checks. Backend age eligibility remains authoritative. The screen's client errors do not replace those checks.

## Other mobile forms audit

The current OTP screen displays a validation/server message after the Verify action. Profile creation and profile editing use API responses for save errors and do not render required-field errors from a shared interaction flag. Language preferences use selection state and do not validate unrelated fields. Wallet and room-gift actions use selection/balance gates and submit/API feedback rather than form-wide field errors. Creator applications disable submission until the existing length rules are met and display server errors on submit. Keep these business rules and designs unchanged while applying the field-level visibility rule to any future inline validation.

## Regression checks

Run `pnpm --filter @uokay/mobile test`, `pnpm --filter @uokay/mobile typecheck`, and `pnpm --filter @uokay/mobile lint`. The form-validation tests cover neutral initial state, independent field blur, correction after an error, date-picker dismissal, checkbox neutrality, OTP gating, and submission-attempt visibility. Retain the existing phone-number, date-only, and age-eligibility tests. Verify keyboard-open layout and back/reopen behavior on a running device before reporting native visual QA as complete.
