import { createHmac, randomBytes, scrypt as nodeScrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { configuration } from "./config.js";

const scrypt = promisify(nodeScrypt);

export async function hashPassword(password: string): Promise<{ hash: string; salt: string }> {
  const salt = randomBytes(16).toString("hex");
  const key = (await scrypt(password, salt, 64)) as Buffer;
  return { hash: key.toString("hex"), salt };
}

export async function verifyPassword(password: string, hash: string, salt: string): Promise<boolean> {
  const expected = Buffer.from(hash, "hex");
  const actual = (await scrypt(password, salt, expected.length)) as Buffer;
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

export async function hashOtp(code: string, salt: string): Promise<string> {
  const key = (await scrypt(code, salt, 32)) as Buffer;
  return key.toString("hex");
}

export function hashOpaqueToken(token: string): string {
  return createHmac("sha256", configuration.accessSecret)
    .update(token)
    .digest("hex");
}

export function equalHex(left: string, right: string): boolean {
  const leftBuffer = Buffer.from(left, "hex");
  const rightBuffer = Buffer.from(right, "hex");
  return leftBuffer.length === rightBuffer.length && timingSafeEqual(leftBuffer, rightBuffer);
}

export function maskPhone(phoneE164: string): string {
  const visible = phoneE164.slice(-2);
  const prefix = phoneE164.slice(0, Math.min(phoneE164.length - visible.length, 3));
  return `${prefix}${"•".repeat(Math.max(4, phoneE164.length - prefix.length - visible.length))}${visible}`;
}
