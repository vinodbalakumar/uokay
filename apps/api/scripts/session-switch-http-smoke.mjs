import assert from "node:assert/strict";
import { NestFactory } from "@nestjs/core";
import { RequestMethod, ValidationPipe } from "@nestjs/common";
import { AppModule } from "../dist/src/app.module.js";
import { ApiExceptionFilter } from "../dist/src/http.js";

const databaseUrl = new URL(process.env.DATABASE_URL ?? "");
const databaseName = decodeURIComponent(databaseUrl.pathname.slice(1));
if (!new Set(["localhost", "127.0.0.1", "::1", "[::1]"]).has(databaseUrl.hostname) || databaseName !== "uokay_session_switch_test") {
  throw new Error("Refusing the session-switch HTTP test outside the dedicated loopback synthetic database.");
}
if (process.env.NODE_ENV !== "development" || process.env.LOCAL_OTP_EXPOSE_CODE !== "true") {
  throw new Error("The HTTP test requires the explicit local-only OTP simulation.");
}

async function startApi() {
  const app = await NestFactory.create(AppModule, { logger: false });
  app.setGlobalPrefix("api/v1", { exclude: [{ path: "health", method: RequestMethod.GET }] });
  app.useGlobalPipes(new ValidationPipe({ transform: true, whitelist: true, forbidNonWhitelisted: true, transformOptions: { enableImplicitConversion: true } }));
  app.useGlobalFilters(new ApiExceptionFilter());
  await app.listen(0, "127.0.0.1");
  const address = app.getHttpServer().address();
  if (!address || typeof address === "string") throw new Error("Could not resolve the loopback API test port.");
  return { app, base: `http://127.0.0.1:${address.port}/api/v1` };
}

async function call(base, path, { method = "GET", body, token, headers = {}, expected = 200, code } = {}) {
  const response = await fetch(`${base}${path}`, {
    method,
    headers: {
      ...(body === undefined ? {} : { "content-type": "application/json" }),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const json = await response.json().catch(() => ({}));
  assert.equal(response.status, expected, `${method} ${path} returned ${response.status}`);
  if (code) assert.equal(json?.error?.code, code, `${method} ${path} error code`);
  return json?.data ?? json?.error;
}

async function startOldSession(phoneNumber) {
  const server = await startApi();
  try {
    const health = await fetch(`${server.base.replace(/\/api\/v1$/, "")}/health`);
    assert.equal(health.status, 200, "local API health should remain ready");
    const requested = await call(server.base, "/auth/otp/request", {
      method: "POST",
      body: { countryCode: "+1", phoneNumber },
    });
    assert.equal(requested.delivery, "LOCAL_SIMULATION");
    const session = await call(server.base, "/auth/otp/verify", {
      method: "POST",
      body: { countryCode: "+1", phoneNumber, code: requested.developmentCode, dateOfBirth: "1990-01-01", ageConfirmed: true, termsAccepted: true, privacyAccepted: true },
    });
    assert.ok(session.accessToken && session.refreshToken, "first sign-in should create a session");
    return session;
  } finally {
    await server.app.close();
  }
}

async function requestSecondOtp(server, phoneNumber) {
  const requested = await call(server.base, "/auth/otp/request", {
    method: "POST",
    body: { countryCode: "+1", phoneNumber },
  });
  return requested.developmentCode;
}

const syntheticSuffix = `${Date.now().toString().slice(-7)}${Math.floor(Math.random() * 1000).toString().padStart(3, "0")}`;
const phone = (tail) => `202555${syntheticSuffix.slice(-2)}${tail}`;

// Successful Switch, old access/refresh rejection, and one-use replay guard.
const switchedOld = await startOldSession(phone("10"));
const switchServer = await startApi();
try {
  const switchCode = await requestSecondOtp(switchServer, phone("10"));
  const challenge = await call(switchServer.base, "/auth/otp/verify", {
    method: "POST",
    headers: { "x-uokay-session-switch": "v1" },
    body: { countryCode: "+1", phoneNumber: phone("10"), code: switchCode, dateOfBirth: "1990-01-01", ageConfirmed: true, termsAccepted: true, privacyAccepted: true },
  });
  assert.equal(challenge.switchRequired, true);
  assert.equal(challenge.deviceLabel, "another device");
  await call(switchServer.base, "/me", { token: switchedOld.accessToken });
  const replacement = await call(switchServer.base, "/auth/session/switch", { method: "POST", body: { confirmationToken: challenge.confirmationToken } });
  assert.ok(replacement.accessToken && replacement.refreshToken);
  await call(switchServer.base, "/me", { token: replacement.accessToken });
  await call(switchServer.base, "/me", { token: switchedOld.accessToken, expected: 401, code: "SESSION_REPLACED" });
  await call(switchServer.base, "/auth/refresh", { method: "POST", body: { refreshToken: switchedOld.refreshToken }, expected: 401, code: "SESSION_REPLACED" });
  await call(switchServer.base, "/auth/session/switch", { method: "POST", body: { confirmationToken: challenge.confirmationToken }, expected: 401, code: "SESSION_SWITCH_INVALID" });
  console.log("PASS confirmed switch, old access and refresh rejection, replay rejection");
} finally {
  await switchServer.app.close();
}

// Cancel and wrong OTP do not revoke the original session.
const preservedOld = await startOldSession(phone("20"));
const preserveServer = await startApi();
try {
  const code = await requestSecondOtp(preserveServer, phone("20"));
  const challenge = await call(preserveServer.base, "/auth/otp/verify", {
    method: "POST",
    headers: { "x-uokay-session-switch": "v1" },
    body: { countryCode: "+1", phoneNumber: phone("20"), code, dateOfBirth: "1990-01-01", ageConfirmed: true, termsAccepted: true, privacyAccepted: true },
  });
  assert.equal(challenge.switchRequired, true);
  // Leaving the one-use challenge unused is the API equivalent of choosing Cancel.
  await call(preserveServer.base, "/me", { token: preservedOld.accessToken });
  await call(preserveServer.base, "/auth/refresh", { method: "POST", body: { refreshToken: preservedOld.refreshToken } });
  console.log("PASS cancel leaves the old session active");
} finally {
  await preserveServer.app.close();
}

const wrongOtpOld = await startOldSession(phone("30"));
const wrongOtpServer = await startApi();
try {
  await requestSecondOtp(wrongOtpServer, phone("30"));
  await call(wrongOtpServer.base, "/auth/otp/verify", {
    method: "POST",
    body: { countryCode: "+1", phoneNumber: phone("30"), code: "000000", dateOfBirth: "1990-01-01", ageConfirmed: true, termsAccepted: true, privacyAccepted: true },
    expected: 401,
    code: "OTP_INVALID",
  });
  await call(wrongOtpServer.base, "/me", { token: wrongOtpOld.accessToken });
  console.log("PASS wrong OTP leaves the old session active");
} finally {
  await wrongOtpServer.app.close();
}

// Concurrent HTTP confirmations against another synthetic account.
const racedOld = await startOldSession(phone("40"));
const raceServer = await startApi();
try {
  const code = await requestSecondOtp(raceServer, phone("40"));
  const challenge = await call(raceServer.base, "/auth/otp/verify", {
    method: "POST",
    headers: { "x-uokay-session-switch": "v1" },
    body: { countryCode: "+1", phoneNumber: phone("40"), code, dateOfBirth: "1990-01-01", ageConfirmed: true, termsAccepted: true, privacyAccepted: true },
  });
  assert.equal(challenge.switchRequired, true);
  const outcomes = await Promise.all([1, 2].map(async () => {
    const response = await fetch(`${raceServer.base}/auth/session/switch`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ confirmationToken: challenge.confirmationToken }),
    });
    return { status: response.status, json: await response.json() };
  }));
  assert.equal(outcomes.filter((value) => value.status === 200).length, 1);
  assert.equal(outcomes.filter((value) => value.status === 401).length, 1);
  await call(raceServer.base, "/me", { token: racedOld.accessToken, expected: 401, code: "SESSION_REPLACED" });
  console.log("PASS concurrent HTTP confirmation permits exactly one switch");
} finally {
  await raceServer.app.close();
}

// Already-installed clients do not advertise switch UI support. Fail closed
// with an update-required response instead of returning a response they cannot
// interpret or revoking the signed-in device.
const legacyOld = await startOldSession(phone("50"));
const legacyServer = await startApi();
try {
  const code = await requestSecondOtp(legacyServer, phone("50"));
  await call(legacyServer.base, "/auth/otp/verify", {
    method: "POST",
    body: { countryCode: "+1", phoneNumber: phone("50"), code, dateOfBirth: "1990-01-01", ageConfirmed: true, termsAccepted: true, privacyAccepted: true },
    expected: 409,
    code: "SESSION_SWITCH_UPDATE_REQUIRED",
  });
  await call(legacyServer.base, "/me", { token: legacyOld.accessToken });
  console.log("PASS legacy client gets a safe update-required response; old session remains active");
} finally {
  await legacyServer.app.close();
}

console.log("PASS synthetic session-switch HTTP integration");
