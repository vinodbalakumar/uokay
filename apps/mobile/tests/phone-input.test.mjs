import assert from "node:assert/strict";
import test from "node:test";
import { parseMobileNumber, sanitizePhoneInput } from "../src/phone-input.ts";

test("parses valid US and Indian national numbers into E.164", () => {
  assert.equal(parseMobileNumber("(202) 555-0123", "US")?.e164, "+12025550123");
  assert.equal(parseMobileNumber("9876543210", "IN")?.e164, "+919876543210");
});

test("international pasted number is parsed once without duplicating the selected dial code", () => {
  const parsed = parseMobileNumber("+44 20 7946 0018", "US");
  assert.equal(parsed?.e164, "+442079460018");
  assert.equal(parsed?.countryCode, "+44");
});

test("rejects incomplete and invalid numbers and limits phone input characters", () => {
  assert.equal(parseMobileNumber("123", "US"), null);
  assert.equal(parseMobileNumber("not a number", "IN"), null);
  assert.equal(sanitizePhoneInput("+1 (202) 555-0123abc+"), "+1 (202) 555-0123");
});
