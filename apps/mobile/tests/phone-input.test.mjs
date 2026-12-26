import assert from "node:assert/strict";
import test from "node:test";
import { isSupportedPhoneVerificationRegion, parseMobileNumber, sanitizePhoneInput } from "../src/phone-input.ts";

test("phone verification policy allows India and actual US regions, not other +1 countries", () => {
  assert.equal(isSupportedPhoneVerificationRegion("IN"), true);
  assert.equal(isSupportedPhoneVerificationRegion("US"), true);
  assert.equal(isSupportedPhoneVerificationRegion("CA"), false);
  assert.equal(isSupportedPhoneVerificationRegion("PR"), false);
  assert.equal(isSupportedPhoneVerificationRegion("GB"), false);
  assert.equal(isSupportedPhoneVerificationRegion(undefined), false);
});

test("parses valid US and Indian national numbers into E.164", () => {
  assert.equal(parseMobileNumber("(202) 555-0123", "US")?.e164, "+12025550123");
  assert.equal(parseMobileNumber("9876543210", "IN")?.e164, "+919876543210");
});

test("a manually selected country remains the default for national-number parsing", () => {
  const parsed = parseMobileNumber("020 7946 0018", "GB");
  assert.equal(parsed?.regionCode, "GB");
  assert.equal(parsed?.countryCode, "+44");
  assert.equal(parsed?.e164, "+442079460018");
});

test("international pasted number is parsed once without duplicating the selected dial code", () => {
  const parsed = parseMobileNumber("+44 20 7946 0018", "US");
  assert.equal(parsed?.e164, "+442079460018");
  assert.equal(parsed?.countryCode, "+44");
});

test("pasted US and India international numbers keep their region and E.164 calling code aligned", () => {
  const us = parseMobileNumber("+1 202 555 0123", "IN");
  assert.equal(us?.regionCode, "US");
  assert.equal(us?.countryCode, "+1");
  assert.equal(us?.e164, "+12025550123");

  const india = parseMobileNumber("+91 98765 43210", "US");
  assert.equal(india?.regionCode, "IN");
  assert.equal(india?.countryCode, "+91");
  assert.equal(india?.e164, "+919876543210");
});

test("rejects incomplete and invalid numbers and limits phone input characters", () => {
  assert.equal(parseMobileNumber("123", "US"), null);
  assert.equal(parseMobileNumber("not a number", "IN"), null);
  assert.equal(sanitizePhoneInput("+1 (202) 555-0123abc+"), "+1 (202) 555-0123");
});
