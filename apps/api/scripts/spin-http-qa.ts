import { randomBytes, randomUUID } from "node:crypto";
import { ValidationPipe } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { JwtService } from "@nestjs/jwt";
import { AppModule } from "../src/app.module.js";
import { AuthService } from "../src/auth.service.js";
import { configuration } from "../src/config.js";
import { ApiExceptionFilter } from "../src/http.js";
import { PrismaService } from "../src/prisma.service.js";
import { hashOtp } from "../src/security.js";
import { SpinController } from "../src/spin.controller.js";
import { SpinService } from "../src/spin.service.js";
import { UserAuthGuard } from "../src/user-auth.guard.js";

if (process.env.UOKAY_SPIN_HTTP_QA_TEST !== "1" || process.env.NODE_ENV !== "test") {
  throw new Error("This script only runs with the explicit disposable QA test environment.");
}
const database = new URL(process.env.DATABASE_URL ?? "");
if (!new Set(["127.0.0.1", "localhost", "::1"]).has(database.hostname) || database.pathname !== "/uokay_spin_qa") {
  throw new Error("Refusing to run outside the loopback disposable uokay_spin_qa database.");
}

const app = await NestFactory.create(AppModule, { logger: false });
app.setGlobalPrefix("api/v1");
app.useGlobalPipes(new ValidationPipe({ transform: true, whitelist: true, forbidNonWhitelisted: true }));
app.useGlobalFilters(new ApiExceptionFilter());
await app.init();
// tsx/esbuild does not emit Nest constructor metadata. Wire only the two
// providers exercised by this harness explicitly; production source is untouched.
const prisma = app.get(PrismaService);
const jwt = app.get(JwtService);
const spin = app.get(SpinService);
Object.assign(app.get(UserAuthGuard), { jwt, prisma });
Object.assign(spin, { prisma });
Object.assign(app.get(SpinController), { spin });
await app.listen(0, "127.0.0.1");

try {
  const origin = await app.getUrl();
  const phoneE164 = `+1202555${String(randomBytes(2).readUInt16BE(0) % 10_000).padStart(4, "0")}`;
  if (!await prisma.spinRewardConfig.findUnique({ where: { id: "default" }, select: { id: true } })) {
    await prisma.spinRewardConfig.create({ data: {
      id: "default", enabled: true, cooldownHours: 24, configVersion: 1,
      rewards: { create: [
        { credits: 0, weightBasisPoints: 5000, displayName: "Better Luck", color: "#334455", sortOrder: 0 },
        { credits: 10, weightBasisPoints: 5000, displayName: "10 UCoins", color: "#445566", sortOrder: 1 },
      ] },
    } });
  }
  const user = await prisma.user.create({
    data: { phoneE164, countryCode: "+1", dateOfBirth: new Date("1990-01-01T00:00:00.000Z"), acceptedTermsAt: new Date() },
    select: { id: true },
  });

  const salt = randomBytes(16).toString("hex");
  await prisma.otpChallenge.create({
    data: {
      phoneE164,
      codeHash: await hashOtp(configuration.localOtpCode, salt),
      salt,
      expiresAt: new Date(Date.now() + 5 * 60 * 1000),
    },
  });
  const signIn = await new AuthService(prisma, app.get(JwtService)).verifyOtp({
    countryCode: "+1", phoneNumber: phoneE164, code: configuration.localOtpCode,
    ageConfirmed: true, termsAccepted: true, privacyAccepted: true,
  }, true);
  if ("switchRequired" in signIn) throw new Error("Synthetic account unexpectedly had an existing active session.");
  if (signIn.user.id !== user.id) throw new Error("Synthetic sign-in returned an unexpected account.");
  const accessToken = signIn.accessToken;
  const request = (path: string, method: string, body?: unknown) => fetch(`${origin}${path}`, {
    method,
    headers: {
      ...(body ? { "content-type": "application/json" } : {}),
      ...(path.startsWith("/api/v1/spin") ? { authorization: `Bearer ${accessToken}` } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });

  const statusResponse = await request("/api/v1/spin", "GET");
  if (!statusResponse.ok) {
    const failure = await statusResponse.json().catch(() => null);
    const code = typeof failure?.error?.code === "string" ? failure.error.code : "unknown";
    throw new Error(`Authenticated Spin status failed with HTTP ${statusResponse.status} (${code}).`);
  }
  assertNoStore(statusResponse);
  const status = (await statusResponse.json()).data;
  if (!status.eligible || status.unit !== "DEMO_UCOINS" || !status.isSimulation || !status.rewards?.length) {
    throw new Error("Synthetic Spin status did not return the migrated demo reward configuration.");
  }

  const idempotencyKey = randomUUID();
  const claimResponse = await request("/api/v1/spin/claim", "POST", { idempotencyKey });
  if (!claimResponse.ok) throw new Error(`Synthetic Spin claim failed with HTTP ${claimResponse.status}.`);
  assertNoStore(claimResponse);
  const claim = (await claimResponse.json()).data.claim;
  if (claim.replayed || claim.status !== "COMPLETED" || claim.source !== "DAILY_FREE") throw new Error("Spin claim did not complete as a first free-spin claim.");

  const replayResponse = await request("/api/v1/spin/claim", "POST", { idempotencyKey });
  if (!replayResponse.ok) throw new Error(`Idempotent Spin replay failed with HTTP ${replayResponse.status}.`);
  assertNoStore(replayResponse);
  const replay = (await replayResponse.json()).data.claim;
  if (!replay.replayed || replay.id !== claim.id) throw new Error("Spin claim replay did not return the original claim.");

  const historyResponse = await request("/api/v1/spin/history", "GET");
  if (!historyResponse.ok) throw new Error(`Authenticated Spin history failed with HTTP ${historyResponse.status}.`);
  assertNoStore(historyResponse);
  const history = (await historyResponse.json()).data.items;
  if (!history.some((item: { id: string }) => item.id === claim.id)) throw new Error("Spin history did not return the synthetic claim.");
  process.stdout.write("PASS: synthetic Prisma user.create, OTP sign-in, authenticated Spin status, claim, idempotent replay, and history over loopback HTTP.\n");
} finally {
  await app.close();
}

function assertNoStore(response: Response) {
  const cacheControl = response.headers.get("cache-control") ?? "";
  if (!cacheControl.includes("no-store") || response.headers.get("pragma")?.toLowerCase() !== "no-cache") {
    throw new Error("Authenticated Spin response is missing no-store cache headers.");
  }
}
