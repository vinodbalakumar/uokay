import { randomBytes } from "node:crypto";
import { parseQaOtpCredentials } from "./qa-otp-credentials.js";

it("accepts only independently provisioned high-entropy QA credentials bound to exact accounts", () => {
  const code = randomBytes(32).toString("base64url");
  const result = parseQaOtpCredentials(JSON.stringify({ accounts: [{
    phoneE164: "+12025550123", userId: "synthetic-qa-user", code,
  }] }));
  expect(result).toHaveLength(1);
  expect(result[0]?.userId).toBe("synthetic-qa-user");
});

it("rejects weak codes, duplicate bindings, and extra credential fields", () => {
  const invalid = [
    { accounts: [{ phoneE164: "+12025550123", userId: "synthetic-qa-user", code: "000000" }] },
    { accounts: [
      { phoneE164: "+12025550123", userId: "synthetic-qa-user", code: randomBytes(32).toString("base64url") },
      { phoneE164: "+12025550123", userId: "synthetic-qa-user-2", code: randomBytes(32).toString("base64url") },
    ] },
    { accounts: [{ phoneE164: "+12025550123", userId: "synthetic-qa-user", code: randomBytes(32).toString("base64url"), label: "secret" }] },
  ];
  for (const value of invalid) expect(() => parseQaOtpCredentials(JSON.stringify(value))).toThrow("QA OTP credentials are unavailable or invalid.");
});
