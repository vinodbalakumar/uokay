import test from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync } from "node:crypto";
import { qaFcmProject, qaFcmSender, validateQaFcmCredentials } from "./check-fcm-qa-credentials.mjs";

test("credential preflight accepts only QA FCM sender, RSA and canonical encryption key", () => {
  const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048, privateKeyEncoding: { type: "pkcs8", format: "pem" }, publicKeyEncoding: { type: "spki", format: "pem" } });
  const synthetic = { type: "service_account", project_id: qaFcmProject, client_email: qaFcmSender, token_uri: "https://oauth2.googleapis.com/token", private_key: privateKey };
  const encryption = Buffer.alloc(32).toString("base64");
  assert.equal(validateQaFcmCredentials(synthetic, encryption), true);
  assert.throws(() => validateQaFcmCredentials({ ...synthetic, project_id: "production" }, encryption), /identity/);
  assert.throws(() => validateQaFcmCredentials({ ...synthetic, client_email: "firebase-adminsdk-fbsvc@uokay-qa.iam.gserviceaccount.com" }, encryption), /identity/);
  assert.throws(() => validateQaFcmCredentials({ ...synthetic, token_uri: "https://example.invalid" }, encryption), /identity/);
  assert.throws(() => validateQaFcmCredentials({ ...synthetic, private_key: "invalid" }, encryption), /private key/);
  assert.throws(() => validateQaFcmCredentials(synthetic, Buffer.alloc(31).toString("base64")), /32 bytes/);
});
