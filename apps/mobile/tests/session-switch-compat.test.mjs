import assert from "node:assert/strict";
import test from "node:test";
import { afterSessionSwitchProtocol } from "../src/session-switch-compat.ts";

test("allows OTP verification only when the API declares switch protocol v1", async () => {
  let otpSubmissions = 0;
  await afterSessionSwitchProtocol(async () => ({ sessionSwitchProtocol: 1 }), async () => { otpSubmissions += 1; });
  assert.equal(otpSubmissions, 1);
});

test("old API 404 fails closed before OTP verification", async () => {
  let otpSubmissions = 0;
  await assert.rejects(
    afterSessionSwitchProtocol(async () => { throw { statusCode: 404 }; }, async () => { otpSubmissions += 1; }),
    /does not support safe sign-in switching/,
  );
  assert.equal(otpSubmissions, 0);
});

test("unknown or incompatible protocol fails closed", async () => {
  await assert.rejects(
    afterSessionSwitchProtocol(async () => ({ sessionSwitchProtocol: 2 }), async () => { throw new Error("OTP submitted"); }),
    /does not support safe sign-in switching/,
  );
});
