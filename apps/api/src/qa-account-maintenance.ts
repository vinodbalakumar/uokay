import { createHash, randomBytes } from "node:crypto";
import type { Prisma, PrismaClient } from "@prisma/client";

export interface QaMaintenanceTarget {
  phoneE164: string;
  suffix: string;
}

interface LockedUser {
  id: string;
  phoneE164: string;
  status: string;
  qaTestAccount: boolean;
  acceptedTermsAt: Date | null;
}

interface ActiveCount {
  count: number;
}

export interface QaMaintenanceSummary {
  existing: Array<{ suffix: string; wasQa: boolean; activeSessions: number }>;
  missingSuffixes: string[];
  qaAccountsEnabled: number;
  sessionsRevoked: number;
  identityFingerprint: string;
}

const E164_PATTERN = /^\+[1-9]\d{6,14}$/;

export function validateQaMaintenanceTargets(targets: QaMaintenanceTarget[]): void {
  if (targets.length !== 3) throw new Error("The protected QA maintenance allowlist must contain exactly three accounts.");
  const phones = new Set<string>();
  for (const target of targets) {
    if (!E164_PATTERN.test(target.phoneE164) || target.suffix !== target.phoneE164.slice(-4) || phones.has(target.phoneE164)) {
      throw new Error("The protected QA maintenance allowlist is invalid.");
    }
    phones.add(target.phoneE164);
  }
}

export function summarizeQaMaintenance(
  targets: QaMaintenanceTarget[],
  users: LockedUser[],
  countsByUserId: Map<string, number>,
): QaMaintenanceSummary {
  const byPhone = new Map(users.map((user) => [user.phoneE164, user]));
  const existing: QaMaintenanceSummary["existing"] = [];
  const missingSuffixes: string[] = [];
  let qaAccountsEnabled = 0;
  let sessionsRevoked = 0;
  for (const target of targets) {
    const user = byPhone.get(target.phoneE164);
    if (!user) {
      missingSuffixes.push(target.suffix);
      continue;
    }
    if (user.status !== "ACTIVE" || !user.acceptedTermsAt) {
      throw new Error("A named QA account is not eligible for maintenance. No changes were made.");
    }
    const activeSessions = countsByUserId.get(user.id) ?? 0;
    existing.push({ suffix: target.suffix, wasQa: user.qaTestAccount, activeSessions });
    if (!user.qaTestAccount) qaAccountsEnabled += 1;
    sessionsRevoked += activeSessions;
  }
  const identityFingerprint = createHash("sha256")
    .update(users.map((user) => `${user.phoneE164}\0${user.id}`).sort().join("\n"))
    .digest("hex");
  return { existing, missingSuffixes, qaAccountsEnabled, sessionsRevoked, identityFingerprint };
}

export function hashQaMaintenanceSummary(summary: QaMaintenanceSummary): string {
  const canonical = JSON.stringify({
    existing: [...summary.existing].sort((a, b) => a.suffix.localeCompare(b.suffix)),
    missingSuffixes: [...summary.missingSuffixes].sort(),
    qaAccountsEnabled: summary.qaAccountsEnabled,
    sessionsRevoked: summary.sessionsRevoked,
    identityFingerprint: summary.identityFingerprint,
  });
  return createHash("sha256").update(canonical).digest("hex");
}

type MaintenanceTransaction = Prisma.TransactionClient;

async function lockAndReadTargets(tx: MaintenanceTransaction, targets: QaMaintenanceTarget[], now: Date) {
  const users: LockedUser[] = [];
  const countsByUserId = new Map<string, number>();
  for (const target of [...targets].sort((a, b) => a.phoneE164.localeCompare(b.phoneE164))) {
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${target.phoneE164}, 7102026)) IS NULL AS "locked"`;
    const rows = await tx.$queryRaw<LockedUser[]>`
      SELECT "id", "phoneE164", "status"::text AS "status", "qa_test_account" AS "qaTestAccount", "acceptedTermsAt"
      FROM "users" WHERE "phoneE164" = ${target.phoneE164} FOR UPDATE
    `;
    const user = rows[0];
    if (!user) continue;
    users.push(user);
    const countRows = await tx.$queryRaw<ActiveCount[]>`
      SELECT COUNT(*)::int AS "count" FROM "refresh_sessions"
      WHERE "userId" = ${user.id}::uuid AND "revokedAt" IS NULL
        AND ("expiresAt" IS NULL OR "expiresAt" > ${now})
    `;
    countsByUserId.set(user.id, countRows[0]?.count ?? 0);
  }
  return { users, countsByUserId };
}

export async function inspectQaMaintenance(
  prisma: PrismaClient,
  targets: QaMaintenanceTarget[],
): Promise<QaMaintenanceSummary> {
  validateQaMaintenanceTargets(targets);
  return prisma.$transaction(async (tx) => {
    const { users, countsByUserId } = await lockAndReadTargets(tx, targets, new Date());
    return summarizeQaMaintenance(targets, users, countsByUserId);
  }, { isolationLevel: "Serializable", timeout: 15_000 });
}

export async function applyQaMaintenance(
  prisma: PrismaClient,
  targets: QaMaintenanceTarget[],
  operatorSid: string,
  expectedUserIds: Map<string, string>,
  expectedPlanHash: string,
): Promise<QaMaintenanceSummary> {
  validateQaMaintenanceTargets(targets);
  if (!/^S-1-(?:\d+-){1,14}\d+$/.test(operatorSid)) throw new Error("A verified Windows operator SID is required.");
  return prisma.$transaction(async (tx) => {
    const now = new Date();
    const { users, countsByUserId } = await lockAndReadTargets(tx, targets, now);
    for (const user of users) {
      if (expectedUserIds.get(user.phoneE164) !== user.id) {
        throw new Error("A named QA account changed after preflight. No changes were made.");
      }
    }
    const summary = summarizeQaMaintenance(targets, users, countsByUserId);
    if (hashQaMaintenanceSummary(summary) !== expectedPlanHash) {
      throw new Error("The approved QA plan changed before execution. No changes were committed.");
    }
    for (const user of users) {
      const revoked = await tx.refreshSession.updateMany({
        where: {
          userId: user.id,
          revokedAt: null,
          OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
        },
        data: { revokedAt: now, revokedReason: "QA_MAINTENANCE" },
      });
      if (revoked.count !== (countsByUserId.get(user.id) ?? 0)) {
        throw new Error("The active session count changed during maintenance. No changes were committed.");
      }
      if (!user.qaTestAccount) {
        const enabled = await tx.user.updateMany({ where: { id: user.id, qaTestAccount: false }, data: { qaTestAccount: true } });
        if (enabled.count !== 1) throw new Error("A QA account changed during maintenance. No changes were committed.");
      }
    }
    return summary;
  }, { isolationLevel: "Serializable", timeout: 15_000 });
}

export function newQaCredential(): string {
  return randomBytes(32).toString("base64url");
}
