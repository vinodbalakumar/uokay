import { randomBytes, randomInt, randomUUID } from "node:crypto";
import { rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";
import { hashOtp } from "../src/security.js";

process.env.NODE_ENV = "test";
const databaseUrl = process.env.QA_PENDING_ENROLLMENT_TEST_DATABASE_URL;
if (!databaseUrl) throw new Error("QA_PENDING_ENROLLMENT_TEST_DATABASE_URL is required.");
const databaseName = new URL(databaseUrl).pathname.slice(1).split("?")[0] ?? "";
if (!/(?:_test|_qa_pending_test)$/i.test(databaseName)) throw new Error("Refusing to run pending-enrollment integration against a non-test database.");

const phone = `+1202550${randomInt(1000, 9999)}`;
const phoneNumber = phone.slice(2);
const enrollmentCredential = randomBytes(32).toString("base64url");
const credentialFile = join(tmpdir(), `uokay-pending-qa-${randomUUID()}.json`);
writeFileSync(credentialFile, JSON.stringify({ accounts: [{ phoneE164: phone, userId: null, enrollment: true, code: enrollmentCredential }] }), { encoding: "utf8", mode: 0o600 });
process.env.QA_OTP_CREDENTIALS_FILE = credentialFile;

const [{ AuthService }, prismaModule] = await Promise.all([
  import("../src/auth.service.js"),
  import("@prisma/client"),
]);
const prisma = new prismaModule.PrismaClient({ adapter: new PrismaPg({ connectionString: databaseUrl }) });
const jwt = { signAsync: async () => "synthetic-access-token" };
const serviceA = new AuthService(prisma as never, jwt as never);
const serviceB = new AuthService(prisma as never, jwt as never);
const serviceC = new AuthService(prisma as never, jwt as never);
const serviceD = new AuthService(prisma as never, jwt as never);
const serviceE = new AuthService(prisma as never, jwt as never);
const serviceF = new AuthService(prisma as never, jwt as never);
const verifyInput = (code: string) => ({ countryCode: "+1", phoneNumber, code, ageConfirmed: true, termsAccepted: true, privacyAccepted: true } as const);
async function issueTemporaryChallenge(): Promise<string> {
  const code = randomInt(100_000, 1_000_000).toString();
  const salt = randomBytes(16).toString("hex");
  await prisma.otpChallenge.updateMany({ where: { phoneE164: phone, consumedAt: null }, data: { expiresAt: new Date(Date.now() - 1_000) } });
  await prisma.otpChallenge.create({ data: {
    id: randomUUID(), phoneE164: phone, salt, codeHash: await hashOtp(code, salt),
    expiresAt: new Date(Date.now() + 300_000),
  } });
  return code;
}
let userId: string | null = null;

try {
  if (await prisma.user.findUnique({ where: { phoneE164: phone }, select: { id: true } })) throw new Error("Synthetic enrollment phone unexpectedly exists.");
  const firstCode = await issueTemporaryChallenge();
  await serviceA.requestOtp({ countryCode: "+1", phoneNumber }, "127.0.0.1");
  const wrongCode = firstCode === "100000" ? "100001" : "100000";
  const invalidAttempt = await Promise.allSettled([serviceA.verifyOtp(verifyInput(wrongCode), true)]);
  if (invalidAttempt[0]?.status !== "rejected" || await prisma.user.findUnique({ where: { phoneE164: phone }, select: { id: true } })) {
    throw new Error("An invalid QA credential created a user.");
  }
  const consentAttempt = await Promise.allSettled([serviceA.verifyOtp({ ...verifyInput(firstCode), termsAccepted: false } as never, true)]);
  if (consentAttempt[0]?.status !== "rejected" || await prisma.user.findUnique({ where: { phoneE164: phone }, select: { id: true } })) {
    throw new Error("An enrollment without accepted Terms created a user.");
  }
  const privacyAttempt = await Promise.allSettled([serviceA.verifyOtp({ ...verifyInput(firstCode), privacyAccepted: false } as never, true)]);
  const ageAttempt = await Promise.allSettled([serviceA.verifyOtp({ ...verifyInput(firstCode), ageConfirmed: false } as never, true)]);
  if (privacyAttempt[0]?.status !== "rejected" || ageAttempt[0]?.status !== "rejected" ||
      await prisma.user.findUnique({ where: { phoneE164: phone }, select: { id: true } })) {
    throw new Error("An enrollment without all required age and privacy confirmations created a user.");
  }
  if (await prisma.otpChallenge.count({ where: { phoneE164: phone, consumedAt: null } }) !== 1) throw new Error("A consent failure consumed the challenge.");
  const throttledCode = await issueTemporaryChallenge();
  await serviceF.requestOtp({ countryCode: "+1", phoneNumber }, "127.0.0.6");
  const wrongThrottledCode = throttledCode === "100000" ? "100001" : "100000";
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const invalid = await Promise.allSettled([serviceA.verifyOtp(verifyInput(wrongThrottledCode), true)]);
    if (invalid[0]?.status !== "rejected") throw new Error("An incorrect temporary code was accepted.");
  }
  if (await prisma.otpChallenge.count({ where: { phoneE164: phone, attempts: { gte: 5 } } }) !== 1) throw new Error("Temporary challenge attempt limit was not recorded.");
  const lockedOut = await Promise.allSettled([serviceA.verifyOtp(verifyInput(throttledCode), true)]);
  if (lockedOut[0]?.status !== "rejected" || await prisma.user.findUnique({ where: { phoneE164: phone }, select: { id: true } })) {
    throw new Error("A correct code bypassed the five-attempt limit or created an account.");
  }
  const raceCode = await issueTemporaryChallenge();
  await Promise.all([
    serviceB.requestOtp({ countryCode: "+1", phoneNumber }, "127.0.0.2"),
    serviceC.requestOtp({ countryCode: "+1", phoneNumber }, "127.0.0.3"),
  ]);
  const outcomes = await Promise.allSettled([
    serviceB.verifyOtp(verifyInput(raceCode), true),
    serviceB.verifyOtp(verifyInput(raceCode), true),
  ]);
  const fulfilled = outcomes.filter((outcome) => outcome.status === "fulfilled");
  if (fulfilled.length !== 1) throw new Error("Concurrent enrollment did not produce exactly one successful session.");
  const created = await prisma.user.findUniqueOrThrow({ where: { phoneE164: phone } });
  userId = created.id;
  if (!created.qaTestAccount || !created.acceptedTermsAt || !created.acceptedPrivacyAt || !created.ageSelfConfirmedAt) {
    throw new Error("New QA user was not created with QA marker and submitted consent timestamps.");
  }
  const consumed = await prisma.otpChallenge.count({ where: { phoneE164: phone, consumedAt: { not: null } } });
  if (consumed !== 1) throw new Error("The successful enrollment challenge was not consumed exactly once.");
  await prisma.otpChallenge.updateMany({ where: { phoneE164: phone, consumedAt: null }, data: { expiresAt: new Date(Date.now() - 1_000) } });
  const replay = await Promise.allSettled([serviceA.verifyOtp(verifyInput(raceCode), true)]);
  if (replay[0]?.status !== "rejected") throw new Error("The enrollment credential challenge replay was accepted.");

  const secondCode = await issueTemporaryChallenge();
  await serviceD.requestOtp({ countryCode: "+1", phoneNumber }, "127.0.0.4");
  const secondLogin = await serviceD.verifyOtp(verifyInput(secondCode), true);
  if (!("switchRequired" in secondLogin)) throw new Error("Subsequent QA sign-in did not use the existing session-switch flow.");
  const switched = await serviceA.confirmSessionSwitch(secondLogin.confirmationToken);
  if (switched.user.id !== created.id) throw new Error("Subsequent sign-in changed the enrolled account identity.");
  const expiredCode = await issueTemporaryChallenge();
  await serviceE.requestOtp({ countryCode: "+1", phoneNumber }, "127.0.0.5");
  await prisma.otpChallenge.updateMany({ where: { phoneE164: phone, consumedAt: null }, data: { expiresAt: new Date(Date.now() - 1_000) } });
  const expired = await Promise.allSettled([serviceE.verifyOtp(verifyInput(expiredCode), true)]);
  if (expired[0]?.status !== "rejected") throw new Error("An expired enrollment challenge was accepted.");
  process.stdout.write("Disposable pending-enrollment integration passed: consent gate, unique concurrent create, replay/expiry rejection, QA marker, and subsequent session-switch sign-in.\n");
} finally {
  const found = await prisma.user.findUnique({ where: { phoneE164: phone }, select: { id: true } });
  if (found) userId = found.id;
  if (userId) {
    await prisma.refreshSession.deleteMany({ where: { userId } });
    await prisma.sessionSwitchChallenge.deleteMany({ where: { userId } });
    await prisma.user.delete({ where: { id: userId } });
  }
  await prisma.otpChallenge.deleteMany({ where: { phoneE164: phone } });
  await prisma.$disconnect();
  rmSync(credentialFile, { force: true });
}
