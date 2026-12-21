import test from "node:test";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { defaultDiscoveryPreference, isCatalogSelectionComplete, onboardingProgressPercent, resolveCatalogSelection } from "../src/onboarding-v2.ts";

test("gender and discovery are independent with only the specified defaults", () => {
  assert.equal(defaultDiscoveryPreference("MALE"), "WOMEN");
  assert.equal(defaultDiscoveryPreference("FEMALE"), "MEN");
  assert.equal(defaultDiscoveryPreference("OTHER"), null);
});

test("catalogue selection requirements are enforced without fake catalogue values", () => {
  assert.equal(isCatalogSelectionComplete([], 1), false);
  assert.equal(isCatalogSelectionComplete(["lang-en"], 1), true);
  assert.equal(isCatalogSelectionComplete(["a", "b"], 3), false);
  assert.equal(isCatalogSelectionComplete(["a", "b", "c"], 3), true);
});

test("onboarding progress stays within actual step bounds", () => {
  assert.equal(onboardingProgressPercent(1, 6), 17);
  assert.equal(onboardingProgressPercent(6, 6), 100);
  assert.equal(onboardingProgressPercent(7, 6), 100);
  assert.equal(onboardingProgressPercent(0, 6), 0);
});

test("legacy language and interest labels resolve to backend catalogue IDs", () => {
  const languages = [
    { id: "en", code: "en", englishName: "English", nativeName: "English", aliases: ["American English"] },
    { id: "hi", code: "hi", englishName: "Hindi", nativeName: "हिन्दी" },
  ];
  assert.deepEqual(resolveCatalogSelection(["English", "hi", "अज्ञात"], languages), ["en", "hi"]);
  assert.deepEqual(resolveCatalogSelection(["Music & Entertainment"], [{ id: "music", code: "music", displayName: "Music & Entertainment" }]), ["music"]);
});

test("continuing registration shows blockers at the sticky button, once to assistive tech", () => {
  const detailsSource = readFileSync(new URL("../src/OnboardingFlow.tsx", import.meta.url), "utf8");
  assert.match(detailsSource, /setDateOfBirthSubmitAttempted\] = useState\(false\)/);
  assert.match(detailsSource, /setDateOfBirthTouched\(true\);\s*setDateOfBirthSubmitAttempted\(true\);\s*return;/);
  assert.match(detailsSource, /const stickyError = \(step === 5 && dateOfBirthSubmitAttempted && dateOfBirthError\) \|\| error;/);
  assert.match(detailsSource, /error=\{showStickyDateError \? null : dateOfBirthError\}/);
  assert.match(detailsSource, /<Text accessibilityElementsHidden importantForAccessibility="no" style=\{styles\.error\}>\{dateOfBirthError\}/);
  assert.match(detailsSource, /<\/ScrollView>[\s\S]*?styles\.stickyAction[\s\S]*?\{stickyError \? <Text accessibilityRole="alert"[\s\S]*?\{stickyError\}[\s\S]*?saveCurrentStep\(\)/);
  assert.match(detailsSource, /const continueDisabled = loading \|\| \(\(step === 3 \|\| step === 4\) && catalogueLoading\);/);
  assert.match(detailsSource, /disabled=\{continueDisabled\}/);
});
