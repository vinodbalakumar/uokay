import { createHash } from "node:crypto";
import { createGunzip } from "node:zlib";
import { createReadStream, createWriteStream } from "node:fs";
import { copyFile, mkdir, mkdtemp, rename, rm, stat } from "node:fs/promises";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { open } from "maxmind";

// Pinned official DB-IP City Lite MMDB release (December 2026).
const release = "2026-12";
const url = `https://download.db-ip.com/free/dbip-city-lite-${release}.mmdb.gz`;
const sha1 = "a7403d07372b8165fa2012ad9fb8ef6aea0b4a1e";
const apiDir = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const dbPath = resolve(apiDir, `data/dbip-city-lite-${release}.mmdb`);
const workDir = await mkdtemp(join(apiDir, ".dbip-city-lite-update-"));

try {
  const compressedPath = join(workDir, "city-lite.mmdb.gz");
  const unpackedPath = join(workDir, "city-lite.mmdb");
  const response = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(120_000) });
  if (!response.ok || !response.body) throw new Error(`DB-IP City Lite download failed with HTTP ${response.status}.`);
  await pipeline(Readable.fromWeb(response.body), createWriteStream(compressedPath, { flags: "wx" }));
  await pipeline(createReadStream(compressedPath), createGunzip(), createWriteStream(unpackedPath, { flags: "wx" }));
  // The vendor publishes the checksum of the unpacked MMDB, not its gzip archive.
  const hash = createHash("sha1");
  for await (const chunk of createReadStream(unpackedPath)) hash.update(chunk);
  if (hash.digest("hex") !== sha1) throw new Error("Downloaded DB-IP City Lite database checksum did not match the pinned official SHA-1.");
  if (!(await stat(unpackedPath)).isFile()) throw new Error("Downloaded DB-IP City Lite database is missing.");
  await open(unpackedPath);
  await mkdir(dirname(dbPath), { recursive: true });
  const nextPath = `${dbPath}.next`;
  await copyFile(unpackedPath, nextPath);
  await rename(nextPath, dbPath);
  process.stdout.write(`Installed and checksum-validated DB-IP City Lite ${release} at ${dbPath}\n`);
} finally {
  await rm(workDir, { recursive: true, force: true });
}
