const rawDatabaseUrl = process.env.DATABASE_URL;
if (!rawDatabaseUrl) throw new Error("DATABASE_URL is required.");

const databaseUrl = new URL(rawDatabaseUrl);
if (["localhost", "127.0.0.1", "::1"].includes(databaseUrl.hostname)) {
  databaseUrl.hostname = "host.docker.internal";
}
process.env.DATABASE_URL = databaseUrl.toString();

await import("../apps/api/dist/src/main.js");
