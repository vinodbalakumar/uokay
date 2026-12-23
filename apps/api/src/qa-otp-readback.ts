import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

const NONCE_BYTES = 12;
const KEY_BYTES = 32;
const KEY_PATTERN = /^[A-Za-z0-9_-]{43}$/;

export type EncryptedQaOtp = { ciphertext: string; nonce: string; tag: string };

function readKey(value: string | null): Buffer {
  if (!value || !KEY_PATTERN.test(value)) throw new Error("Protected QA OTP readback is unavailable.");
  const key = Buffer.from(value, "base64url");
  if (key.length !== KEY_BYTES || key.toString("base64url") !== value) throw new Error("Protected QA OTP readback is unavailable.");
  return key;
}

export function encryptQaOtp(code: string, keyValue: string | null, challengeId: string, phoneE164: string): EncryptedQaOtp {
  const nonce = randomBytes(NONCE_BYTES);
  const cipher = createCipheriv("aes-256-gcm", readKey(keyValue), nonce);
  cipher.setAAD(Buffer.from(`${challengeId}\0${phoneE164}`, "utf8"));
  const ciphertext = Buffer.concat([cipher.update(code, "utf8"), cipher.final()]);
  return { ciphertext: ciphertext.toString("base64url"), nonce: nonce.toString("base64url"), tag: cipher.getAuthTag().toString("base64url") };
}

export function decryptQaOtp(value: EncryptedQaOtp, keyValue: string | null, challengeId: string, phoneE164: string): string {
  const nonce = Buffer.from(value.nonce, "base64url");
  const tag = Buffer.from(value.tag, "base64url");
  const ciphertext = Buffer.from(value.ciphertext, "base64url");
  if (nonce.length !== NONCE_BYTES || tag.length !== 16 || ciphertext.length !== 6) throw new Error("Protected QA OTP readback is unavailable.");
  const decipher = createDecipheriv("aes-256-gcm", readKey(keyValue), nonce);
  decipher.setAAD(Buffer.from(`${challengeId}\0${phoneE164}`, "utf8"));
  decipher.setAuthTag(tag);
  const code = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString("utf8");
  if (!/^\d{6}$/.test(code)) throw new Error("Protected QA OTP readback is unavailable.");
  return code;
}
