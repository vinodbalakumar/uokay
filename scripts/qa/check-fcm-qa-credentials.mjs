import { createPrivateKey } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";

export const qaFcmProject = "uokay-qa";
export const qaFcmSender = "uokay-qa-fcm-sender@uokay-qa.iam.gserviceaccount.com";

export function validateQaFcmCredentials(serviceAccount, tokenEncryptionKey) {
  if (
    serviceAccount?.type !== "service_account" ||
    serviceAccount.project_id !== qaFcmProject ||
    serviceAccount.client_email !== qaFcmSender ||
    serviceAccount.token_uri !== "https://oauth2.googleapis.com/token"
  ) throw new Error("Unexpected service credential identity; use the dedicated QA FCM sender.");
  let key;
  try {
    key = createPrivateKey(serviceAccount.private_key);
  } catch {
    throw new Error("QA FCM private key is invalid.");
  }
  if (key.asymmetricKeyType !== "rsa" || (key.asymmetricKeyDetails?.modulusLength ?? 0) < 2048) {
    throw new Error("QA FCM sender must use an RSA key of at least 2048 bits.");
  }
  const encoded = tokenEncryptionKey.trim();
  const decoded = Buffer.from(encoded, "base64");
  if (decoded.length !== 32 || decoded.toString("base64") !== encoded) {
    throw new Error("Push token encryption key must be canonical base64 for 32 bytes.");
  }
  return true;
}

// Offline preflight only. No environment mutation, provider call or key disclosure.
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv.length !== 4) {
    console.error("Usage: node scripts/qa/check-fcm-qa-credentials.mjs <service-account-json-file> <token-encryption-key-file>");
    process.exitCode = 1;
  } else {
    try {
      let credential;
      let encryptionKey;
      try {
        credential = JSON.parse(readFileSync(process.argv[2], "utf8"));
        encryptionKey = readFileSync(process.argv[3], "utf8");
      } catch {
        throw new Error("QA credential files could not be read.");
      }
      validateQaFcmCredentials(credential, encryptionKey);
      console.log("QA FCM credential identity, private key type and token encryption key validation passed. No push sent.");
    } catch (error) {
      console.error(error.message);
      process.exitCode = 1;
    }
  }
}
