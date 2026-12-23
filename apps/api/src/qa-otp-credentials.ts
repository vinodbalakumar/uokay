import { readFile } from "node:fs/promises";
import { isAbsolute } from "node:path";
import type { QaOtpCredential } from "./qa-otp-types.js";

const MAX_CREDENTIAL_FILE_BYTES = 64 * 1024;
const MAX_QA_ACCOUNTS = 20;
const E164_PATTERN = /^\+[1-9]\d{6,14}$/;
const USER_ID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;
const SECRET_PATTERN = /^[A-Za-z0-9_-]{43}$/;

function invalidConfiguration(): Error {
  return new Error("QA OTP credentials are unavailable or invalid.");
}

export function parseQaOtpCredentials(text: string): QaOtpCredential[] {
  if (Buffer.byteLength(text, "utf8") > MAX_CREDENTIAL_FILE_BYTES) throw invalidConfiguration();
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw invalidConfiguration();
  }
  if (!parsed || typeof parsed !== "object" || !Array.isArray((parsed as { accounts?: unknown }).accounts)) {
    throw invalidConfiguration();
  }
  const accounts = (parsed as { accounts: unknown[] }).accounts;
  if (accounts.length < 1 || accounts.length > MAX_QA_ACCOUNTS) throw invalidConfiguration();

  const phones = new Set<string>();
  const users = new Set<string>();
  const secrets = new Set<string>();
  const result: QaOtpCredential[] = [];
  for (const value of accounts) {
    if (!value || typeof value !== "object") throw invalidConfiguration();
    const record = value as Record<string, unknown>;
    const { phoneE164, userId, code, enrollment } = record;
    const isEnrollment = enrollment === true && userId === null;
    if ((isEnrollment
      ? Object.keys(record).sort().join(",") !== "code,enrollment,phoneE164,userId"
      : Object.keys(record).sort().join(",") !== "code,phoneE164,userId" || typeof userId !== "string" || !USER_ID_PATTERN.test(userId)) ||
        typeof phoneE164 !== "string" || !E164_PATTERN.test(phoneE164) ||
        typeof code !== "string" || !SECRET_PATTERN.test(code) ||
        Buffer.from(code, "base64url").length !== 32 || Buffer.from(code, "base64url").toString("base64url") !== code ||
        phones.has(phoneE164) || (typeof userId === "string" && users.has(userId)) || secrets.has(code) ||
        (enrollment !== undefined && enrollment !== true)) {
      throw invalidConfiguration();
    }
    phones.add(phoneE164);
    if (typeof userId === "string") users.add(userId);
    secrets.add(code);
    result.push({ phoneE164, userId: typeof userId === "string" ? userId : null, code, ...(isEnrollment ? { enrollment: true as const } : {}) });
  }
  return result;
}

export async function readQaOtpCredential(
  filePath: string | null,
  phoneE164: string,
): Promise<QaOtpCredential | null> {
  if (!filePath) return null;
  return (await readQaOtpCredentials(filePath)).find((account) => account.phoneE164 === phoneE164) ?? null;
}

export async function readQaOtpCredentials(filePath: string | null): Promise<QaOtpCredential[]> {
  if (!filePath) return [];
  if (!isAbsolute(filePath)) throw invalidConfiguration();
  try {
    const text = await readFile(filePath, { encoding: "utf8" });
    return parseQaOtpCredentials(text);
  } catch {
    throw invalidConfiguration();
  }
}

export async function isQaOtpAccountAllowlisted(filePath: string | null, userId: string): Promise<boolean> {
  if (!userId) return false;
  try {
    return (await readQaOtpCredentials(filePath)).some((account) => account.userId === userId && account.enrollment !== true);
  } catch {
    return false;
  }
}
