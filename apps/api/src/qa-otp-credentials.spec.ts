import { randomBytes } from "node:crypto";
import { parseQaOtpCredentials } from "./qa-otp-credentials.js";

it("accepts exact QA account bindings without any static OTP secret", () => {
  const code = randomBytes(32).toString("base64url");
  const result = parseQaOtpCredentials(JSON.stringify({ accounts: [{
    phoneE164: "+12025550123", userId: "synthetic-qa-user", code,
  }] }));
  expect(result).toHaveLength(1);
  expect(result).toEqual([{ phoneE164: "+12025550123", userId: "synthetic-qa-user" }]);
});

it("accepts an explicit pending-enrollment credential with no user id", () => {
  const code = randomBytes(32).toString("base64url");
  const result = parseQaOtpCredentials(JSON.stringify({ accounts: [{
    phoneE164: "+12025550124", userId: null, enrollment: true, code,
  }] }));
  expect(result).toEqual([{ phoneE164: "+12025550124", userId: null, enrollment: true }]);
});

it("accepts the legacy protected file shape during migration without using its static code", () => {
  const code = randomBytes(32).toString("base64url");
  const result = parseQaOtpCredentials(JSON.stringify({ accounts: [{ phoneE164: "+12025550123", userId: "synthetic-qa-user", code }] }));
  expect(result).toEqual([{ phoneE164: "+12025550123", userId: "synthetic-qa-user" }]);
});

it("rejects weak codes, duplicate bindings, and extra credential fields", () => {
  const invalid = [
    { accounts: [{ phoneE164: "+12025550123", userId: "synthetic-qa-user", code: "000000" }] },
    { accounts: [
      { phoneE164: "+12025550123", userId: "synthetic-qa-user", code: randomBytes(32).toString("base64url") },
      { phoneE164: "+12025550123", userId: "synthetic-qa-user-2", code: randomBytes(32).toString("base64url") },
    ] },
    { accounts: [{ phoneE164: "+12025550123", userId: "synthetic-qa-user", code: randomBytes(32).toString("base64url"), label: "secret" }] },
    { accounts: [{ phoneE164: "+12025550123", userId: null, code: randomBytes(32).toString("base64url") }] },
    { accounts: [{ phoneE164: "+12025550123", userId: "synthetic-qa-user", enrollment: true, code: randomBytes(32).toString("base64url") }] },
    { accounts: [{ phoneE164: "+12025550123", userId: null, enrollment: false, code: randomBytes(32).toString("base64url") }] },
  ];
  for (const value of invalid) expect(() => parseQaOtpCredentials(JSON.stringify(value))).toThrow("QA OTP credentials are unavailable or invalid.");
});
