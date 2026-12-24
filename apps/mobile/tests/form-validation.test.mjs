import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  canRequestOtp,
  createFieldInteractionState,
  getVisibleFieldError,
  markFieldDirty,
  markFieldTouched,
} from "../src/form-validation.ts";

test("initial incomplete fields keep their own errors hidden", () => {
  const errors = {
    phone: getVisibleFieldError("Enter your mobile number.", createFieldInteractionState("")),
    date: getVisibleFieldError("Select your date of birth.", createFieldInteractionState("")),
    age: getVisibleFieldError("Confirm you are an adult.", createFieldInteractionState(false)),
    consent: getVisibleFieldError("Agree to the terms.", createFieldInteractionState(false)),
  };
  assert.deepEqual(errors, { phone: null, date: null, age: null, consent: null });
});

test("dirty or focused fields do not show errors until their own blur", () => {
  const partialPhone = markFieldDirty(createFieldInteractionState(""), "123");
  assert.equal(getVisibleFieldError("Enter a valid mobile number.", partialPhone), null);
  const blurredPhone = markFieldTouched(partialPhone);
  assert.equal(getVisibleFieldError("Enter a valid mobile number.", blurredPhone), "Enter a valid mobile number.");

  const untouchedAge = createFieldInteractionState(false);
  assert.equal(getVisibleFieldError("Confirm you are an adult.", untouchedAge), null);
  assert.equal(getVisibleFieldError("Agree to the terms.", createFieldInteractionState(false)), null);
});

test("visible phone errors clear immediately when its value becomes valid", () => {
  const touched = markFieldTouched(markFieldDirty(createFieldInteractionState(""), "12"));
  assert.equal(getVisibleFieldError("Enter a valid mobile number.", touched), "Enter a valid mobile number.");
  assert.equal(getVisibleFieldError(null, touched), null);
});

test("dirty tracks a changed value and returns to false when the initial value is restored", () => {
  const initial = createFieldInteractionState(false);
  const changed = markFieldDirty(initial, true);
  assert.equal(changed.dirty, true);
  const restored = markFieldDirty(changed, false);
  assert.equal(restored.dirty, false);
});

test("opening or cancelling a date picker leaves date validation untouched", () => {
  const dateField = createFieldInteractionState("");
  assert.equal(getVisibleFieldError("Select your date of birth.", dateField), null);
  assert.equal(getVisibleFieldError("Enter a valid mobile number.", createFieldInteractionState("")), null);
});

test("date validation is field-specific after a confirmed selection", () => {
  const selectedDate = markFieldTouched(markFieldDirty(createFieldInteractionState(""), "2000-01-01"));
  assert.equal(getVisibleFieldError("You must be at least 18.", selectedDate), "You must be at least 18.");
  assert.equal(getVisibleFieldError(null, selectedDate), null);
  assert.equal(getVisibleFieldError("Agree to the terms.", createFieldInteractionState(false)), null);
});

test("unchecked age and legal controls remain neutral until interacted with", () => {
  assert.equal(getVisibleFieldError("Confirm you are an adult.", createFieldInteractionState(false)), null);
  assert.equal(getVisibleFieldError("Agree to the terms.", createFieldInteractionState(false)), null);

  const ageAfterToggle = markFieldTouched(markFieldDirty(createFieldInteractionState(false), true));
  assert.equal(getVisibleFieldError("Confirm you are an adult.", ageAfterToggle), "Confirm you are an adult.");
});

test("OTP validity is independent from field error visibility", () => {
  const valid = {
    countryValid: true,
    phoneValid: true,
    ageConfirmed: true,
    legalConsentValid: true,
    submitting: false,
  };
  assert.equal(canRequestOtp(valid), true);
  for (const key of Object.keys(valid)) {
    const incomplete = { ...valid, [key]: key === "submitting" };
    assert.equal(canRequestOtp(incomplete), false, `${key} must gate the OTP action`);
  }
});

test("a genuine form submission can reveal any still-invalid field", () => {
  const phoneField = createFieldInteractionState("");
  assert.equal(getVisibleFieldError("Enter your mobile number.", phoneField, true), "Enter your mobile number.");
  assert.equal(getVisibleFieldError(null, phoneField, true), null);
});

test("Login validates phone interaction and collects DOB only during profile onboarding", () => {
  const source = readFileSync(new URL("../src/LoginScreen.tsx", import.meta.url), "utf8");
  const onboarding = readFileSync(new URL("../src/OnboardingFlow.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(source, /formInteracted/);
  assert.doesNotMatch(source, /onFocus=/);
  assert.match(source, /onBlur=\{\(\) => setPhoneField\(\(state\) => markFieldTouched\(state\)\)\}/);
  assert.doesNotMatch(source, /DateOfBirthField/);
  assert.match(onboarding, /<DateOfBirthField value=\{dateOfBirth\}/);
});

test("country picker uses native flags and keeps login fields inline at larger text sizes", () => {
  const source = readFileSync(new URL("../src/LoginScreen.tsx", import.meta.url), "utf8");
  const picker = readFileSync(new URL("../src/CountryCodePicker.tsx", import.meta.url), "utf8");
  assert.match(source, /getLoginPhoneLayout\(formCardWidth \?\? estimatedCardWidth, fontScale, spacing\.large, spacing\.small\)/);
  assert.doesNotMatch(source, /phoneRowStacked|sideBySide/);
  assert.match(picker, /<NativeText[^>]*>\{selected\.flag\}<\/NativeText>/);
  assert.match(picker, /selected\.callingCode/);
  assert.match(picker, /accessibilityLabel=.*selected\.callingCode/);
});
