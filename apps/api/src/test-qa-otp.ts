import { randomBytes, randomUUID } from "node:crypto";
import { rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

export const syntheticQaPhone = "+12025550123";
export const syntheticQaUserId = "synthetic-qa-user";
export const syntheticQaCode = randomBytes(32).toString("base64url");
export const syntheticQaEnrollmentPhone = "+12025550124";
export const syntheticQaEnrollmentCode = randomBytes(32).toString("base64url");
export const syntheticQaFile = join(tmpdir(), `uokay-qa-credentials-${randomUUID()}.json`);

writeFileSync(syntheticQaFile, JSON.stringify({ accounts: [
  { phoneE164: syntheticQaPhone, userId: syntheticQaUserId },
  { phoneE164: syntheticQaEnrollmentPhone, userId: null, enrollment: true },
] }), { encoding: "utf8", mode: 0o600 });
process.env.QA_OTP_CREDENTIALS_FILE = syntheticQaFile;
process.env.QA_OTP_READBACK_KEY = randomBytes(32).toString("base64url");

export function removeSyntheticQaCredentials(): void {
  rmSync(syntheticQaFile, { force: true });
}
