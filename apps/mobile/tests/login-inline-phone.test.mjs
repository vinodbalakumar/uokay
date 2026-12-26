import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { getLoginPhoneLayout } from "../src/login-phone-layout.ts";
import { spacing, sizes } from "../src/theme.ts";
const read = path => readFileSync(new URL(path, import.meta.url), "utf8");
const login = read("../src/LoginScreen.tsx");
const picker = read("../src/CountryCodePicker.tsx");
const controls = read("../src/LoginControls.tsx");

test("physical-phone login fields remain on one row at narrow phone widths and large text", () => {
  for (const width of [320, 360, 390, 430, 768, 1024]) {
    for (const fontScale of [1, 1.3, 1.5, 2, 3]) {
      const cardWidth = Math.min(width - 2 * spacing.large, width >= 768 ? 540 : 500);
      const m = getLoginPhoneLayout(cardWidth, fontScale, spacing.large, spacing.small);
      assert.equal(m.horizontalScroll, false, `inline ${width}/${fontScale}`);
      assert.ok(m.countryWidth >= 104 && m.countryWidth <= 115);
      assert.ok(m.phoneWidth >= 120);
      assert.equal(m.countryWidth + m.gap + m.phoneWidth, cardWidth - 2 * (spacing.large + 1));
    }
  }
  assert.match(login, /getLoginPhoneLayout\(formCardWidth \?\? estimatedCardWidth, fontScale, spacing\.large, spacing\.small\)/);
  assert.match(login, /testID="login-phone-controls" style=\{styles\.phoneRow\}/);
  assert.match(login, /phoneRow: \{ width: "100%", flexDirection: "row", alignItems: "flex-start", gap: spacing.small/);
  assert.match(login, /countryField: \{ flexShrink: 0, minWidth: 104/);
  assert.match(login, /phoneField: \{ flex: 1, minWidth: 120/);
  assert.doesNotMatch(login, /phoneRowStacked|countryFieldStacked|sideBySide/);
});

test("only an exceptionally narrow measured card uses horizontal scroll, not stacked or clipped fields", () => {
  const m = getLoginPhoneLayout(200, 3, spacing.large, spacing.small);
  assert.equal(m.horizontalScroll, true);
  assert.equal(m.countryWidth + m.gap + m.phoneWidth, m.rowWidth);
  assert.ok(m.phoneWidth >= 120);
  assert.match(login, /phoneLayout\.horizontalScroll \? <ScrollView horizontal[^>]+keyboardShouldPersistTaps="handled"[^>]*>\{phoneFields\}<\/ScrollView> : phoneFields/);
});

test("country flag/code selector and phone input align below an independently wrapping label row", () => {
  assert.match(login, /<Text style=\{\[styles\.phoneLabel, \{ width: phoneLayout\.countryWidth \}\]\}>Country code<\/Text>[\s\S]*?Phone number<\/Text>[\s\S]*?login-phone-controls/);
  assert.match(login, /label="Phone number"[\s\S]*?showLabel=\{false\}[\s\S]*?testID="login-phone-number"/);
  assert.match(controls, /showLabel = true/);
  assert.match(controls, /accessibilityLabel=\{label\}/);
  assert.match(controls, /formInput: \{ minHeight: 52, width: "100%"/);
  assert.match(picker, /trigger: \{ minHeight: Math\.max\(52, sizes\.touchTarget\), minWidth: 0, width: "100%"/);
  assert.match(picker, /<NativeText[^>]*>\{selected\.flag\}<\/NativeText>/);
  assert.match(picker, /numberOfLines=\{1\} adjustsFontSizeToFit[^>]*>\{selected\?\.callingCode/);
  assert.match(picker, /triggerChevron: \{ width: 15, flexShrink: 0/);
  assert.ok(sizes.touchTarget >= 48);
});

test("layout-only change keeps country selection, validation and consent fail-closed", () => {
  assert.match(login, /keyboardType="phone-pad"/);
  assert.match(login, /sanitizePhoneInput\(value\)/);
  assert.match(login, /parseMobileNumber\(sanitized, regionCode\)/);
  assert.match(login, /onSelectCountry\(country\)/);
  assert.match(login, /getVisibleFieldError\(ageConfirmed \? null : "Confirm that you are at least 18 years old\.", ageField, submitAttempted\)/);
  assert.match(login, /if \(canSubmit\) onRequestOtp\(\)/);
  assert.match(login, /disabled=\{!canSubmit\}/);
  assert.match(picker, /resolveDeviceRegionCode\(/);
  assert.match(login, /SMS delivery and Google sign-in are not configured in this build/);
  assert.match(login, /phoneValid: phoneRegionMatchesSelection/);
  assert.doesNotMatch(login, /Continue with Google|Sign in with Google/);
});
