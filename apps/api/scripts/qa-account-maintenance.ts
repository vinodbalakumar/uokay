import "reflect-metadata";
import { execFileSync } from "node:child_process";
import { randomBytes, randomInt, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { dirname, isAbsolute, resolve } from "node:path";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";
import { parseQaOtpCredentials } from "../src/qa-otp-credentials.js";
import { hashOtp } from "../src/security.js";
import { applyQaMaintenance, hashQaMaintenanceSummary, inspectQaMaintenance, validateQaMaintenanceTargets, type QaMaintenanceTarget } from "../src/qa-account-maintenance.js";

interface AllowlistFile { accounts: string[] }

function fail(message: string): never {
  process.stderr.write(`${message}\n`);
  process.exit(1);
}

function getWindowsOperatorSid(): string {
  if (process.platform === "linux" && process.env.UOKAY_QA_MAINTENANCE_WRAPPER === "verified") {
    const sid = process.env.QA_MAINTENANCE_OPERATOR_SID ?? "";
    if (!/^S-1-(?:\d+-){1,14}\d+$/.test(sid)) throw new Error("The Windows maintenance operator identity is invalid.");
    return sid;
  }
  if (process.platform !== "win32" || !process.stdin.isTTY || !process.stdout.isTTY) throw new Error("QA maintenance requires an interactive Windows terminal.");
  const systemRoot = process.env.SystemRoot ?? "C:\\Windows";
  const output = execFileSync(`${systemRoot}\\System32\\whoami.exe`, ["/user", "/fo", "csv", "/nh"], { encoding: "utf8", windowsHide: true });
  const match = output.match(/"(S-1-(?:\d+-){1,14}\d+)"\s*$/m);
  if (!match) throw new Error("Windows could not verify the maintenance operator identity.");
  return match[1]!;
}

function verifyTrustedDevelopmentContainer(storePath: string, allowlistPath: string): string {
  if (process.platform === "linux" && process.env.UOKAY_QA_MAINTENANCE_WRAPPER === "verified") {
    const image = process.env.QA_MAINTENANCE_DOCKER_IMAGE?.trim() ?? "";
    const db = new URL(process.env.DATABASE_URL ?? "");
    if (process.env.NODE_ENV !== "development" || process.env.LOCAL_OTP_EXPOSE_CODE === "true" ||
        !image.startsWith("uokay-api-private-qa:") || db.hostname !== "host.docker.internal" ||
        storePath !== process.env.QA_OTP_CREDENTIALS_FILE || allowlistPath !== "/tmp/uokay-qa-maintenance/approved-targets.json") {
      throw new Error("The Windows wrapper did not provide the verified private development context.");
    }
    return image;
  }
  if (process.platform !== "win32") throw new Error("QA maintenance must be started by the trusted Windows operator wrapper.");
  const systemRoot = process.env.SystemRoot ?? "C:\\Windows";
  const docker = `${systemRoot}\\System32\\where.exe`;
  const dockerPath = execFileSync(docker, ["docker.exe"], { encoding: "utf8", windowsHide: true }).trim().split(/\r?\n/)[0];
  if (!dockerPath) throw new Error("Docker CLI is unavailable.");
  const raw = execFileSync(dockerPath, ["inspect", "uokay-local-api-1"], { encoding: "utf8", windowsHide: true });
  const container = (JSON.parse(raw) as Array<{ Config: { Image: string; Env: string[] }; Mounts: Array<{ Source: string; Destination: string }> }>)[0];
  if (!container?.Config.Image.startsWith("uokay-api-private-qa:")) throw new Error("The expected private development API is unavailable.");
  const env = new Map(container.Config.Env.map((entry) => {
    const split = entry.indexOf("=");
    return [entry.slice(0, split), entry.slice(split + 1)] as const;
  }));
  if (env.get("NODE_ENV") !== "development" || env.get("LOCAL_OTP_EXPOSE_CODE") === "true") {
    throw new Error("Development authentication safeguards are not in the required state.");
  }
  const configuredStore = env.get("QA_OTP_CREDENTIALS_FILE");
  const mount = container.Mounts.find((item) => item.Destination === configuredStore);
  const samePath = (left: string, right: string) => resolve(left).toLowerCase() === resolve(right).toLowerCase();
  if (!mount || !samePath(mount.Source, storePath)) throw new Error("The credential store is not the configured private API mount.");
  const protectedRoot = resolve(process.env.LOCALAPPDATA ?? "", "UOkayQA", "Maintenance");
  if (!samePath(allowlistPath, resolve(protectedRoot, "approved-targets.json"))) {
    throw new Error("The allowlist must be in the protected local QA maintenance folder.");
  }
  const sourceUrl = new URL(env.get("DATABASE_URL") ?? "");
  const activeUrl = new URL(process.env.DATABASE_URL ?? "");
  const expectedHost = sourceUrl.hostname === "localhost" || sourceUrl.hostname === "127.0.0.1" ? "host.docker.internal" : sourceUrl.hostname;
  if (activeUrl.hostname !== expectedHost || activeUrl.port !== sourceUrl.port || activeUrl.pathname !== sourceUrl.pathname || activeUrl.username !== sourceUrl.username || activeUrl.password !== sourceUrl.password) {
    throw new Error("The maintenance connection does not match the local development API database.");
  }
  return container.Config.Image;
}

async function readAllowlist(path: string): Promise<QaMaintenanceTarget[]> {
  if (!isAbsolute(path)) throw new Error("The protected allowlist path must be absolute.");
  const raw = JSON.parse(await readFile(path, "utf8")) as AllowlistFile;
  if (!raw || !Array.isArray(raw.accounts) || raw.accounts.some((phone) => typeof phone !== "string")) {
    throw new Error("The protected QA maintenance allowlist is invalid.");
  }
  const targets = raw.accounts.map((phoneE164) => ({ phoneE164, suffix: phoneE164.slice(-4) }));
  validateQaMaintenanceTargets(targets);
  return targets;
}

function formatSummary(summary: Awaited<ReturnType<typeof inspectQaMaintenance>>): string {
  const accounts = summary.existing.map((row) => `${row.suffix}: exists, ${row.wasQa ? "QA-enabled" : "QA-disabled"}, ${row.activeSessions} active session(s)`).join("\n");
  const missing = summary.missingSuffixes.length ? summary.missingSuffixes.join(", ") : "none";
  return `${accounts}\nMissing approved accounts: ${missing}\nQA flags to enable: ${summary.qaAccountsEnabled}\nSessions to revoke: ${summary.sessionsRevoked}`;
}

function assertPrivateAcl(path: string, operatorSid: string): void {
  const systemRoot = process.env.SystemRoot ?? "C:\\Windows";
  const powershell = `${systemRoot}\\System32\\WindowsPowerShell\\v1.0\\powershell.exe`;
  const command = "$acl = Get-Acl -LiteralPath $env:UOKAY_QA_ACL_PATH; $allowed = @($env:UOKAY_QA_OPERATOR_SID, 'S-1-5-18', 'S-1-5-32-544'); foreach ($rule in $acl.Access) { $sid = $rule.IdentityReference.Translate([System.Security.Principal.SecurityIdentifier]).Value; if ($allowed -notcontains $sid -or $rule.AccessControlType -ne 'Allow') { exit 7 } }; [Console]::Out.Write('ok')";
  const result = spawnSync(powershell, ["-NoProfile", "-NonInteractive", "-Command", command], {
    encoding: "utf8",
    windowsHide: true,
    stdio: ["ignore", "pipe", "ignore"],
    env: { ...process.env, UOKAY_QA_ACL_PATH: path, UOKAY_QA_OPERATOR_SID: operatorSid },
  });
  if (result.status !== 0 || result.stdout !== "ok") throw new Error("QA credential storage permissions are not restricted to the owner and Windows system administrators.");
}

function verifyDevelopmentDatabase(actual: string): void {
  const expected = process.env.QA_MAINTENANCE_EXPECTED_DATABASE?.trim();
  const image = process.env.QA_MAINTENANCE_DOCKER_IMAGE?.trim() ?? "";
  const isPrivateLocalQa = image.startsWith("uokay-api-private-qa:") && actual === "uokay";
  const isClearlyNamedQaDatabase = /(?:dev|development|qa|test)$/i.test(actual);
  if (process.env.NODE_ENV !== "development" || !expected || actual !== expected || (!isClearlyNamedQaDatabase && !isPrivateLocalQa)) {
    throw new Error("The connected database is not the explicitly pinned development database. No changes were made.");
  }
}

function buildCredentialStoreText(
  originalText: string,
  targets: QaMaintenanceTarget[],
  users: Array<{ id: string; phoneE164: string; status: string; qaTestAccount: boolean; acceptedTermsAt: Date | null }>,
  createMissing: boolean,
): string {
  const existing = parseQaOtpCredentials(originalText);
  const targetPhones = new Set(targets.map((target) => target.phoneE164));
  if (existing.some((credential) => !targetPhones.has(credential.phoneE164))) throw new Error("The QA credential store contains an out-of-scope entry.");
  for (const credential of existing) {
    const user = users.find((candidate) => candidate.phoneE164 === credential.phoneE164);
    if (credential.userId === null) {
      if (credential.enrollment !== true || (user && !user.qaTestAccount)) throw new Error("A pending enrollment credential conflicts with a non-QA account.");
    } else if (!user || user.id !== credential.userId || !user.qaTestAccount) {
      throw new Error("A QA credential is not bound to a current approved QA account.");
    }
  }
  const credentials = [...existing];
  for (const user of users) {
    if (user.status !== "ACTIVE" || !user.acceptedTermsAt) throw new Error("A named account is not eligible for QA access.");
    if (!credentials.some((credential) => credential.phoneE164 === user.phoneE164)) {
      if (!createMissing) throw new Error("A per-account QA credential is missing. No account changes were made.");
      credentials.push({ phoneE164: user.phoneE164, userId: user.id, code: randomBytes(32).toString("base64url") });
    }
  }
  for (const target of targets) {
    if (!users.some((user) => user.phoneE164 === target.phoneE164) && !credentials.some((credential) => credential.phoneE164 === target.phoneE164)) {
      if (!createMissing) throw new Error("A pending QA enrollment credential is missing. No account changes were made.");
      credentials.push({ phoneE164: target.phoneE164, userId: null, enrollment: true, code: randomBytes(32).toString("base64url") });
    }
  }
  return `${JSON.stringify({ accounts: credentials.sort((a, b) => a.phoneE164.localeCompare(b.phoneE164)) }, null, 2)}\n`;
}

async function main(): Promise<void> {
  const args = new Set(process.argv.slice(2));
  const apply = args.has("--apply");
  const prepare = args.has("--prepare");
  const issueCode = args.has("--issue-code");
  if (process.platform === "linux" && process.env.UOKAY_QA_MAINTENANCE_WRAPPER === "verified") {
    const url = new URL(process.env.DATABASE_URL ?? "");
    if (url.hostname === "localhost" || url.hostname === "127.0.0.1") url.hostname = "host.docker.internal";
    process.env.DATABASE_URL = url.toString();
  }
  const allowlistPath = process.env.QA_MAINTENANCE_ALLOWLIST_FILE?.trim();
  const storePath = process.env.QA_MAINTENANCE_CREDENTIAL_STORE?.trim();
  if (!allowlistPath || !storePath) throw new Error("Protected QA allowlist and credential-store paths are required.");
  const image = verifyTrustedDevelopmentContainer(storePath, allowlistPath);
  const operatorSid = getWindowsOperatorSid();
  if (process.platform === "win32") {
    assertPrivateAcl(allowlistPath, operatorSid);
    assertPrivateAcl(dirname(storePath), operatorSid);
    assertPrivateAcl(storePath, operatorSid);
  }
  const targets = await readAllowlist(allowlistPath);
  if (prepare && apply) throw new Error("Credential preparation and database apply must be separate steps.");
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) throw new Error("DATABASE_URL is required.");
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: databaseUrl }) });
  let oldStoreText: string | null = null;
  let newStoreWritten = false;
  try {
    const db = await prisma.$queryRaw<Array<{ name: string }>>`SELECT current_database() AS "name"`;
    process.env.QA_MAINTENANCE_DOCKER_IMAGE = image;
    verifyDevelopmentDatabase(db[0]?.name ?? "");
    const summary = await inspectQaMaintenance(prisma, targets);
    if (issueCode) {
      if (process.env.UOKAY_QA_MAINTENANCE_ISSUE_APPROVED !== "true" || process.platform !== "linux" || process.env.UOKAY_QA_MAINTENANCE_WRAPPER !== "verified") {
        throw new Error("A Windows-local operator wrapper is required to issue a temporary QA code.");
      }
      const suffix = process.env.QA_MAINTENANCE_TARGET_SUFFIX ?? "";
      const target = targets.find((item) => item.suffix === suffix);
      if (!target) throw new Error("The requested QA code target is outside the exact approved allowlist.");
      const credentials = parseQaOtpCredentials(await readFile(storePath, "utf8"));
      const credential = credentials.find((item) => item.phoneE164 === target.phoneE164);
      if (!credential) throw new Error("No protected QA credential is configured for this approved target.");
      const user = await prisma.user.findUnique({ where: { phoneE164: target.phoneE164 }, select: { id: true, status: true, qaTestAccount: true, acceptedTermsAt: true } });
      if (user) {
        if (!user.qaTestAccount || user.status !== "ACTIVE" || !user.acceptedTermsAt ||
            (credential.userId !== null && credential.userId !== user.id) ||
            (credential.userId === null && credential.enrollment !== true)) {
          throw new Error("The existing target is not an eligible QA account.");
        }
      } else if (credential.userId !== null || credential.enrollment !== true) {
        throw new Error("An absent account requires an explicit protected pending-enrollment credential.");
      }
      const code = randomInt(100_000, 1_000_000).toString();
      const salt = randomBytes(16).toString("hex");
      const now = new Date();
      await prisma.$transaction(async (tx) => {
        if (user) {
          const locked = await tx.$queryRaw<Array<{ id: string; status: string; qaTestAccount: boolean }>>`
            SELECT "id", "status"::text AS "status", "qa_test_account" AS "qaTestAccount"
            FROM "users" WHERE "phoneE164" = ${target.phoneE164} FOR UPDATE
          `;
          if (locked[0]?.id !== user.id || locked[0]?.status !== "ACTIVE" || locked[0]?.qaTestAccount !== true) {
            throw new Error("The approved QA account changed during code issuance.");
          }
        }
        await tx.otpChallenge.updateMany({ where: { phoneE164: target.phoneE164, consumedAt: null }, data: { expiresAt: new Date(now.getTime() - 1) } });
        await tx.otpChallenge.create({ data: {
          id: randomUUID(), phoneE164: target.phoneE164, codeHash: await hashOtp(code, salt), salt,
          expiresAt: new Date(now.getTime() + 5 * 60 * 1000),
        } });
      }, { isolationLevel: "Serializable", timeout: 15_000 });
      process.stdout.write(`QA_OTP_CODE_B64 ${Buffer.from(code, "utf8").toString("base64")}\n`);
      return;
    }
    process.stdout.write(`Dry-run plan (no account changes):\n${formatSummary(summary)}\n`);
    const planHash = hashQaMaintenanceSummary(summary);
    process.stdout.write(`QA_MAINTENANCE_PLAN ${JSON.stringify({ ...summary, planHash })}\n`);
    if (prepare) {
      const currentUsers = await prisma.user.findMany({ where: { phoneE164: { in: targets.map((item) => item.phoneE164) } }, select: { id: true, phoneE164: true, status: true, qaTestAccount: true, acceptedTermsAt: true } });
      const content = buildCredentialStoreText(await readFile(storePath, "utf8"), targets, currentUsers, true);
      process.stdout.write(`QA_CREDENTIAL_STORE_B64 ${Buffer.from(content, "utf8").toString("base64")}\n`);
      return;
    }
    if (!apply) return;
    if (process.env.UOKAY_QA_MAINTENANCE_APPROVED !== "true") {
      process.stdout.write("Type RESET QA SESSIONS to apply only this exact allowlist: ");
      const input = await new Promise<string>((resolveInput) => {
        let value = "";
        process.stdin.setEncoding("utf8");
        process.stdin.on("data", (chunk: string) => {
          value += chunk;
          if (value.includes("\n")) resolveInput(value.trim());
        });
      });
      if (input !== "RESET QA SESSIONS") throw new Error("Confirmation did not match; no account changes were made.");
    }

    const currentUsers = await prisma.user.findMany({ where: { phoneE164: { in: targets.map((item) => item.phoneE164) } }, select: { id: true, phoneE164: true, qaTestAccount: true, status: true, acceptedTermsAt: true } });
    const expectedUserIds = new Map(currentUsers.map((user) => [user.phoneE164, user.id]));
    const expectedPlanHash = process.env.QA_MAINTENANCE_EXPECTED_PLAN_HASH?.trim();
    if (!expectedPlanHash || expectedPlanHash !== planHash) throw new Error("A fresh Windows-approved QA plan hash is required.");
    buildCredentialStoreText(await readFile(storePath, "utf8"), targets, currentUsers, false);
    const result = await applyQaMaintenance(prisma, targets, operatorSid, expectedUserIds, expectedPlanHash);
    process.stdout.write(`Applied transactionally.\n${formatSummary(result)}\nPer-account credentials remain in the protected local store.\n`);
    process.stdout.write(`QA_MAINTENANCE_RESULT ${JSON.stringify({ ...result, planHash: hashQaMaintenanceSummary(result) })}\n`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : "QA maintenance failed.";
  fail(message);
});
