import { randomBytes, randomInt, randomUUID } from "node:crypto";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";
import { applyQaMaintenance, hashQaMaintenanceSummary, inspectQaMaintenance, type QaMaintenanceTarget } from "../src/qa-account-maintenance.js";

const databaseUrl = process.env.QA_MAINTENANCE_TEST_DATABASE_URL;
if (!databaseUrl) throw new Error("QA_MAINTENANCE_TEST_DATABASE_URL is required for this disposable integration test.");
const parsed = new URL(databaseUrl);
const databaseName = parsed.pathname.slice(1).split("?")[0] ?? "";
if (!/(?:_test|_qa_maintenance_test)$/i.test(databaseName)) throw new Error("Refusing to run maintenance integration against a non-test database.");

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: databaseUrl }) });
const suffixes = ["1", "2", "3"].map((digit) => `${randomInt(10_000_000_000, 99_999_999_999)}${digit}`);
const targets: QaMaintenanceTarget[] = suffixes.map((value) => ({ phoneE164: `+${value}`, suffix: value.slice(-4) }));
const fixtureIds: string[] = [];
const operatorSid = `S-1-5-21-${randomInt(100_000, 999_999)}`;

try {
  const first = await prisma.user.create({ data: { phoneE164: targets[0]!.phoneE164, countryCode: "+1", acceptedTermsAt: new Date("2026-01-01T00:00:00.000Z"), qaTestAccount: false }, select: { id: true } });
  const second = await prisma.user.create({ data: { phoneE164: targets[1]!.phoneE164, countryCode: "+1", acceptedTermsAt: new Date("2026-01-01T00:00:00.000Z"), qaTestAccount: true }, select: { id: true } });
  fixtureIds.push(first.id, second.id);
  await prisma.refreshSession.createMany({ data: [
    { userId: first.id, tokenHash: randomBytes(32).toString("hex"), expiresAt: null },
    { userId: first.id, tokenHash: randomBytes(32).toString("hex"), expiresAt: new Date(Date.now() + 60_000) },
    { userId: first.id, tokenHash: randomBytes(32).toString("hex"), expiresAt: new Date(Date.now() - 60_000) },
    { userId: second.id, tokenHash: randomBytes(32).toString("hex"), expiresAt: new Date(Date.now() + 60_000) },
  ] });
  const expectedUserIds = new Map([[targets[0]!.phoneE164, first.id], [targets[1]!.phoneE164, second.id]]);
  const stalePlan = await inspectQaMaintenance(prisma, targets);
  await prisma.refreshSession.create({ data: { userId: first.id, tokenHash: randomBytes(32).toString("hex"), expiresAt: new Date(Date.now() + 120_000) } });
  try {
    await applyQaMaintenance(prisma, targets, operatorSid, expectedUserIds, hashQaMaintenanceSummary(stalePlan));
    throw new Error("A stale QA plan was unexpectedly accepted.");
  } catch (error) {
    if (!(error instanceof Error) || !error.message.includes("plan changed")) throw error;
  }
  const freshPlan = await inspectQaMaintenance(prisma, targets);
  const result = await applyQaMaintenance(prisma, targets, operatorSid, expectedUserIds, hashQaMaintenanceSummary(freshPlan));
  const firstAfter = await prisma.user.findUniqueOrThrow({ where: { id: first.id }, select: { qaTestAccount: true } });
  const sessions = await prisma.refreshSession.findMany({ where: { userId: first.id }, select: { expiresAt: true, revokedAt: true, revokedReason: true } });
  const secondActive = await prisma.refreshSession.count({ where: { userId: second.id, revokedAt: null, OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }] } });
  if (!firstAfter.qaTestAccount || result.missingSuffixes.length !== 1 || result.sessionsRevoked !== 4 || secondActive !== 0) {
    throw new Error("Synthetic QA maintenance assertions failed.");
  }
  const revokedCount = sessions.filter((session) => session.revokedAt !== null).length;
  const expiredPreserved = sessions.some((session) => session.expiresAt !== null && session.expiresAt < new Date() && session.revokedAt === null);
  if (revokedCount !== 3 || !expiredPreserved || sessions.some((session) => session.revokedReason !== null && session.revokedReason !== "QA_MAINTENANCE")) {
    throw new Error("Session revocation scope assertions failed.");
  }
  process.stdout.write("Disposable PostgreSQL maintenance integration passed: stale plan rejected without changes; fresh plan updated exact two existing QA fixtures, skipped one absent fixture, revoked persistent/future sessions without deleting rows, preserved expired row, and enabled the QA marker.\n");
} finally {
  if (fixtureIds.length) await prisma.user.deleteMany({ where: { id: { in: fixtureIds } } });
  await prisma.$disconnect();
}
