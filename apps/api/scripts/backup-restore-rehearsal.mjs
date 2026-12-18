import { spawn } from "node:child_process";
import { createReadStream, createWriteStream } from "node:fs";
import { access, mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { randomBytes } from "node:crypto";
import { pipeline } from "node:stream/promises";

const restorePrefix = "uokay_restore_check_";
const restoreDatabase = `${restorePrefix}${randomBytes(5).toString("hex")}`;
const temporaryDirectory = await mkdtemp(path.join(os.tmpdir(), "uokay-restore-rehearsal-"));
const backupPath = path.join(temporaryDirectory, "uokay.dump");

function envValue(text, key) {
  const match = text.match(new RegExp(`^${key}=(.*)$`, "m"));
  return match?.[1]?.trim().replace(/^(["'])(.*)\1$/, "$2");
}

function localPostgresEnvironment(databaseUrl) {
  let url;
  try {
    url = new URL(databaseUrl);
  } catch {
    throw new Error("DATABASE_URL must be a valid connection URL to the local UOkay database.");
  }

  const host = url.hostname.replace(/^\[|\]$/g, "");
  const database = decodeURIComponent(url.pathname.replace(/^\//, ""));
  if (!["postgres:", "postgresql:"].includes(url.protocol)
    || !["localhost", "127.0.0.1", "::1"].includes(host)
    || (url.port || "5432") !== "5432"
    || database !== "uokay") {
    throw new Error("Refusing backup/restore outside system PostgreSQL localhost:5432/uokay.");
  }

  const env = {
    ...process.env,
    PGHOST: host,
    PGPORT: url.port || "5432",
    PGDATABASE: database,
    PGUSER: decodeURIComponent(url.username || "postgres"),
  };
  if (url.password) env.PGPASSWORD = decodeURIComponent(url.password);
  else delete env.PGPASSWORD;
  const sslMode = url.searchParams.get("sslmode");
  if (sslMode) env.PGSSLMODE = sslMode;
  return env;
}

async function postgresTool(name) {
  const executable = process.platform === "win32" ? `${name}.exe` : name;
  const directories = [];
  if (process.env.PG_BINDIR) directories.push(process.env.PG_BINDIR);
  directories.push(...(process.env.PATH ?? "").split(path.delimiter).filter(Boolean));
  if (process.platform === "win32") {
    for (const programFiles of [process.env.ProgramFiles, process.env["ProgramFiles(x86)"]].filter(Boolean)) {
      const installRoot = path.join(programFiles, "PostgreSQL");
      try {
        const versions = (await readdir(installRoot, { withFileTypes: true }))
          .filter((entry) => entry.isDirectory())
          .map((entry) => entry.name)
          .sort((left, right) => right.localeCompare(left, undefined, { numeric: true }));
        directories.push(...versions.map((version) => path.join(installRoot, version, "bin")));
      } catch {
        // Continue with PATH or the standard executable lookup below.
      }
    }
  }

  for (const directory of directories) {
    const candidate = path.join(directory, executable);
    try {
      await access(candidate);
      return candidate;
    } catch {
      // Try the next installed PostgreSQL bin directory.
    }
  }
  return executable;
}

async function runPostgres(tool, args, env, { inputPath, outputPath } = {}) {
  const child = spawn(await postgresTool(tool), args, {
    cwd: process.cwd(),
    env,
    stdio: [inputPath ? "pipe" : "ignore", outputPath ? "pipe" : "inherit", "inherit"],
    windowsHide: true,
  });
  const operations = [];
  if (inputPath) operations.push(pipeline(createReadStream(inputPath), child.stdin));
  if (outputPath) operations.push(pipeline(child.stdout, createWriteStream(outputPath, { flags: "wx" })));
  const exit = new Promise((resolve, reject) => {
    child.once("error", reject);
    child.once("close", (code) => code === 0 ? resolve() : reject(new Error(`${tool} failed (${code})`)));
  });
  try {
    await Promise.all([exit, ...operations]);
  } catch (error) {
    child.kill();
    await exit.catch(() => undefined);
    throw error;
  }
}

async function readCounts(env, database) {
  const query = "SELECT (SELECT count(*) FROM pg_catalog.pg_tables WHERE schemaname = 'public') || ':' || (SELECT count(*) FROM public._prisma_migrations WHERE finished_at IS NOT NULL)";
  const output = await new Promise((resolve, reject) => {
    void postgresTool("psql").then((executable) => {
      const child = spawn(executable, ["-X", "-A", "-t", "-v", "ON_ERROR_STOP=1", "-d", database, "-c", query], {
      cwd: process.cwd(),
      env,
      stdio: ["ignore", "pipe", "inherit"],
      windowsHide: true,
      });
      let stdout = "";
      child.stdout.setEncoding("utf8");
      child.stdout.on("data", (chunk) => { stdout += chunk; });
      child.once("error", reject);
      child.once("close", (code) => code === 0 ? resolve(stdout.trim()) : reject(new Error(`psql failed (${code})`)));
    }).catch(reject);
  });
  if (!/^\d+:\d+$/.test(output)) throw new Error(`Could not verify database ${database}.`);
  return output;
}

let databaseCreated = false;
let failure;
const keepBackup = process.argv.includes("--keep");

try {
  const root = process.cwd();
  const envText = await readFile(path.join(root, ".env"), "utf8").catch(() => "");
  const databaseUrl = process.env.DATABASE_URL || envValue(envText, "DATABASE_URL");
  if (!databaseUrl) throw new Error("DATABASE_URL is required for the local backup/restore rehearsal.");
  const pgEnv = localPostgresEnvironment(databaseUrl);

  await runPostgres("pg_dump", ["--format=custom", "--no-owner", "--no-privileges", "--dbname=uokay"], pgEnv, { outputPath: backupPath });
  console.log("Created a temporary custom-format backup from system PostgreSQL database uokay.");

  await runPostgres("createdb", ["--maintenance-db=postgres", "--template=template0", restoreDatabase], pgEnv);
  databaseCreated = true;
  await runPostgres("pg_restore", ["--exit-on-error", "--no-owner", "--no-privileges", "--dbname", restoreDatabase], pgEnv, { inputPath: backupPath });

  const [sourceCounts, restoredCounts] = await Promise.all([
    readCounts(pgEnv, "uokay"),
    readCounts(pgEnv, restoreDatabase),
  ]);
  if (sourceCounts !== restoredCounts) throw new Error(`Schema/migration verification mismatch (source ${sourceCounts}, restored ${restoredCounts}).`);
  const [tables, migrations] = restoredCounts.split(":").map(Number);
  if (tables < 1 || migrations < 1) throw new Error("Restored database is missing public tables or completed Prisma migrations.");
  console.log(`Restore verified: ${tables} public tables and ${migrations} completed migrations.`);
} catch (error) {
  failure = error;
} finally {
  if (databaseCreated && new RegExp(`^${restorePrefix}[a-f0-9]{10}$`).test(restoreDatabase)) {
    try {
      const envText = await readFile(path.join(process.cwd(), ".env"), "utf8").catch(() => "");
      const databaseUrl = process.env.DATABASE_URL || envValue(envText, "DATABASE_URL");
      const pgEnv = localPostgresEnvironment(databaseUrl);
      await runPostgres("dropdb", ["--maintenance-db=postgres", "--if-exists", restoreDatabase], pgEnv);
      console.log("Removed the temporary restore database.");
    } catch (error) {
      failure ??= error;
      console.error(`Temporary database cleanup failed. Inspect and remove only ${restoreDatabase} from system PostgreSQL.`);
    }
  }

  if (keepBackup) {
    console.log(`Kept temporary backup at ${backupPath}. It may contain personal data; keep it private and outside Git.`);
  } else {
    const tempRoot = path.resolve(os.tmpdir());
    const resolvedDirectory = path.resolve(temporaryDirectory);
    if (path.dirname(resolvedDirectory) !== tempRoot || !path.basename(resolvedDirectory).startsWith("uokay-restore-rehearsal-")) {
      failure ??= new Error("Refusing to remove a path outside the expected temporary directory.");
    } else {
      await rm(resolvedDirectory, { recursive: true, force: true });
    }
  }
}

if (failure) {
  console.error(`Backup/restore rehearsal failed: ${failure.message}`);
  process.exitCode = 1;
} else {
  console.log("Backup/restore rehearsal passed; the source database was not changed.");
}
