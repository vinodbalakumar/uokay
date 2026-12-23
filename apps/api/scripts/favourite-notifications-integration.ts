import "reflect-metadata";
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { spawn, type ChildProcess } from "node:child_process";
import { createServer } from "node:net";
import { JwtService } from "@nestjs/jwt";
import { PrismaService } from "../src/prisma.service.js";
import { NativePushDispatcher, type NativePushProvider } from "../src/native-push.service.js";
import { hashOpaqueToken } from "../src/security.js";

const databaseUrl = new URL(process.env.DATABASE_URL ?? "");
const dbName = databaseUrl.pathname.replace(/^\//, "");
if (!new Set(["127.0.0.1", "localhost", "::1"]).has(databaseUrl.hostname) || !dbName.startsWith("uokay_favourite_notification_it_")) {
  throw new Error("Refusing integration run: DATABASE_URL must target the disposable loopback favourite-notification database.");
}

if (!process.env.JWT_ACCESS_SECRET || process.env.JWT_ACCESS_SECRET.length < 32) throw new Error("JWT_ACCESS_SECRET must be a synthetic local value at least 32 characters long.");
const jwt = new JwtService({ secret: process.env.JWT_ACCESS_SECRET });
const prisma = new PrismaService();
await prisma.$connect();
const portServer = createServer();
await new Promise<void>((resolve) => portServer.listen(0, "127.0.0.1", resolve));
const port = (portServer.address() as { port: number }).port;
await new Promise<void>((resolve, reject) => portServer.close((error) => error ? reject(error) : resolve()));
const apiDirectory = new URL("../", import.meta.url).pathname.replace(/^\//, "").replaceAll("/", "\\");
const apiProcess: ChildProcess = spawn(process.execPath, ["dist/src/main.js"], {
  cwd: apiDirectory,
  env: { ...process.env, API_PORT: String(port), NODE_ENV: "test" },
  stdio: "ignore",
  windowsHide: true,
});
const baseUrl = `http://127.0.0.1:${port}/api/v1`;
let apiReady = false;
for (let attempt = 0; attempt < 50; attempt++) {
  if (apiProcess.exitCode !== null) throw new Error(`Compiled API exited before listening (code ${apiProcess.exitCode}).`);
  try { if ((await fetch(`http://127.0.0.1:${port}/health`)).ok) { apiReady = true; break; } } catch { /* Wait for local server startup. */ }
  await new Promise((resolve) => setTimeout(resolve, 200));
}
if (!apiReady) throw new Error("Compiled local API did not become ready.");
const ids: string[] = [];
let checks = 0;

async function user(nickname: string, lastSeenAt: Date | null = new Date(Date.now() - 10 * 60_000)) {
  const id = randomUUID();
  ids.push(id);
  const created = await prisma.user.create({
    data: {
      id,
      phoneE164: `+1202555${Math.floor(1000 + Math.random() * 8999)}${Math.floor(10 + Math.random() * 89)}`,
      countryCode: "+1",
      nickname,
      acceptedTermsAt: new Date(),
      acceptedPrivacyAt: new Date(),
      ageSelfConfirmedAt: new Date("1990-01-01T00:00:00.000Z"),
      dateOfBirth: new Date("1990-01-01T00:00:00.000Z"),
      lastSeenAt,
    },
  });
  const sid = randomUUID();
  const refreshToken = randomBytes(32).toString("base64url");
  await prisma.refreshSession.create({ data: { id: sid, userId: id, tokenHash: hashOpaqueToken(refreshToken) } });
  return { id, sid, refreshToken, token: await jwt.signAsync({ sub: id, sid, typ: "user" }) };
}

async function request(path: string, token: string, method = "GET", body?: unknown) {
  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers: { authorization: `Bearer ${token}`, ...(body === undefined ? {} : { "content-type": "application/json" }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const payload = await response.json() as { data?: unknown; code?: string };
  return { status: response.status, payload };
}

function check(condition: unknown, message: string): asserts condition {
  assert.ok(condition, message);
  checks++;
}

async function setOffline(userId: string) {
  await prisma.user.update({ where: { id: userId }, data: { lastSeenAt: new Date(Date.now() - 10 * 60_000), offlineSinceAt: new Date(Date.now() - 10 * 60_000), presencePreference: "ONLINE" } });
}

try {
  let owner = await user("Synthetic favourite owner", new Date());
  const target = await user("Synthetic available person");
  const verified = await jwt.verifyAsync<{ sub: string; sid: string; typ: string }>(owner.token);
  const storedSession = await prisma.refreshSession.findUnique({ where: { id: verified.sid } });
  check(verified.sub === owner.id && verified.typ === "user" && storedSession?.userId === owner.id && !storedSession.revokedAt && storedSession.expiresAt === null, "synthetic bearer token matches persisted test session");
  const installationId = randomUUID();
  const pushToken = `synthetic-fcm-${randomBytes(24).toString("hex")}`;
  const registrationInput = { provider: "FCM", environment: "DEVELOPMENT", token: pushToken, authorizedEvents: ["INCOMING_CALL", "SESSION_REPLACED"] };
  const registered = await request(`/notifications/devices/${installationId}`, owner.token, "PUT", registrationInput);
  check(registered.status === 200 && JSON.stringify(registered.payload).includes('"registered":true'), "authenticated session can register an installation token without returning it");
  const storedPush = await prisma.nativePushRegistration.findFirstOrThrow({ where: { userId: owner.id, installationId } });
  check(storedPush.tokenCiphertext !== pushToken && !JSON.stringify(storedPush).includes(pushToken), "device token is encrypted at rest and absent from API-visible state");
  const otherAccount = await user("Synthetic other push account", new Date());
  const stolenTokenAttempt = await request(`/notifications/devices/${randomUUID()}`, otherAccount.token, "PUT", registrationInput);
  check(stolenTokenAttempt.status === 409, "unique token ownership prevents cross-account registration");
  const refreshed = await request("/auth/refresh", owner.token, "POST", { refreshToken: owner.refreshToken });
  const refreshedSession = refreshed.payload.data as { accessToken: string; refreshToken: string };
  check(refreshed.status === 200 && Boolean(refreshedSession.accessToken), "refresh rotates the authenticated session");
  const refreshedClaims = await jwt.verifyAsync<{ sid: string }>(refreshedSession.accessToken);
  const reboundPush = await prisma.nativePushRegistration.findFirstOrThrow({ where: { userId: owner.id, installationId } });
  check(reboundPush.sessionId === refreshedClaims.sid, "device registration follows refresh rotation for the same account and install");
  const switchSecret = randomBytes(32).toString("base64url");
  await prisma.sessionSwitchChallenge.create({ data: { tokenHash: hashOpaqueToken(switchSecret), userId: owner.id, observedSessionId: refreshedClaims.sid, expiresAt: new Date(Date.now() + 60_000) } });
  const switched = await request("/auth/session/switch", refreshedSession.accessToken, "POST", { confirmationToken: switchSecret });
  check(switched.status === 200, "confirmed device replacement succeeds");
  check(!(await prisma.nativePushRegistration.findFirst({ where: { userId: owner.id, installationId } })), "confirmed device replacement revokes the old installation registration");
  owner = await user("Fav owner switched", new Date());
  const cleanupOwner = await user("Synthetic unregister owner", new Date());
  const cleanupInstallation = randomUUID();
  const cleanupToken = `synthetic-fcm-${randomBytes(24).toString("hex")}`;
  await request(`/notifications/devices/${cleanupInstallation}`, cleanupOwner.token, "PUT", { ...registrationInput, token: cleanupToken });
  const removedPush = await request(`/notifications/devices/${cleanupInstallation}`, cleanupOwner.token, "DELETE");
  check(removedPush.status === 200 && (removedPush.payload.data as { removed: number }).removed === 1, "authenticated session can unregister its own installation token");
  const favouriteResponse = await request(`/favourites/${target.id}`, owner.token, "PUT");
  check(favouriteResponse.status === 201, `owner can persist favourite through authenticated API (${favouriteResponse.status} ${JSON.stringify(favouriteResponse.payload)})`);
  check((await request("/favourites/notification-preference", owner.token, "PUT", { enabled: true })).status === 200, "owner can enable preference through authenticated API");
  const favouriteInstallation = randomUUID();
  const favouritePushToken = `synthetic-fcm-${randomBytes(24).toString("hex")}`;
  check((await request(`/notifications/devices/${favouriteInstallation}`, owner.token, "PUT", {
    provider: "FCM", environment: "DEVELOPMENT", token: favouritePushToken, authorizedEvents: ["FAVOURITE_AVAILABLE"],
  })).status === 200, "owner can authorize the favourite-available event for a synthetic installation");
  check((await request("/profile/me", target.token)).status === 200, "stale target presence is heartbeated through authenticated API");
  const first = await request("/notifications", owner.token);
  const firstItems = first.payload.data as Array<{ kind: string }>;
  check(firstItems.length === 1 && firstItems[0]?.kind === "FAVOURITE_AVAILABLE", "offline-to-available edge creates one inbox item with favourite deep-link kind");
  const firstRow = await prisma.notification.findFirstOrThrow({ where: { userId: owner.id, kind: "FAVOURITE_AVAILABLE" } });
  const queuedDelivery = await prisma.nativePushDelivery.findFirst({ where: { notificationId: firstRow.id, recipientUserId: owner.id } });
  check(queuedDelivery?.status === "PENDING" && queuedDelivery.registrationId !== null && JSON.stringify(queuedDelivery.payload) === JSON.stringify({ route: "favourites" }), "presence transition atomically enqueues one private route-only native delivery");
  if (!queuedDelivery) throw new Error("Expected the favourite native delivery to be durably queued.");
  const duplicateQueueInsert = await prisma.nativePushDelivery.createMany({
    data: [{
      notificationId: queuedDelivery.notificationId,
      registrationId: queuedDelivery.registrationId,
      recipientUserId: queuedDelivery.recipientUserId,
      event: queuedDelivery.event,
      idempotencyKey: queuedDelivery.idempotencyKey,
      payload: queuedDelivery.payload,
    }],
    skipDuplicates: true,
  });
  check(duplicateQueueInsert.count === 0, "unique native delivery idempotency key suppresses repeat enqueue");
  const mockSent: Array<{ event: string; payload: Readonly<Record<string, string>> }> = [];
  const mockProvider: NativePushProvider = {
    supports: () => true,
    send: async ({ event, payload }) => { mockSent.push({ event, payload }); },
  };
  const dispatcher = new NativePushDispatcher(prisma, mockProvider, process.env.NATIVE_PUSH_TOKEN_ENCRYPTION_KEY);
  check(await dispatcher.processDueDeliveries(10) === 1, "database worker claims one due installation with SKIP LOCKED");
  const deliveredRow = await prisma.nativePushDelivery.findUniqueOrThrow({ where: { id: queuedDelivery.id } });
  check(deliveredRow.status === "DELIVERED" && mockSent.length === 1 && mockSent[0]?.event === "FAVOURITE_AVAILABLE" && JSON.stringify(mockSent[0]?.payload) === JSON.stringify({ route: "favourites" }), "mock provider receives only route metadata after current consent, session, favourite, presence, block and busy checks");
  const duplicateInsert = await prisma.notification.createMany({
    data: [{ userId: owner.id, kind: "FAVOURITE_AVAILABLE", title: firstRow.title, body: firstRow.body, sourceUserId: target.id, dedupeKey: firstRow.dedupeKey! }],
    skipDuplicates: true,
  });
  check(duplicateInsert.count === 0, "unique notification delivery key rejects a repeated transition event");
  check(((await request("/notifications", target.token)).payload.data as unknown[]).length === 0, "notification is private to favourite owner");
  check((await request("/profile/me", target.token)).status === 200, "a subsequent online heartbeat succeeds");
  check(((await request("/notifications", owner.token)).payload.data as unknown[]).length === 1, "already-online heartbeat is a no-op");

  await setOffline(target.id);
  check((await request("/profile/me", target.token)).status === 200, "reconnect heartbeat succeeds");
  check(((await request("/notifications", owner.token)).payload.data as unknown[]).length === 1, "cooldown suppresses repeat notification across reconnect edge");

  const optOutOwner = await user("Synthetic opted-out owner", new Date());
  await request(`/favourites/${target.id}`, optOutOwner.token, "PUT");
  await request("/favourites/notification-preference", optOutOwner.token, "PUT", { enabled: true });
  await request("/favourites/notification-preference", optOutOwner.token, "PUT", { enabled: false });
  await prisma.notification.deleteMany({ where: { userId: optOutOwner.id } });
  await setOffline(target.id);
  await request("/profile/me", target.token);
  check(((await request("/notifications", optOutOwner.token)).payload.data as unknown[]).length === 0, "opt-out suppresses delivery");

  const blockedOwner = await user("Synthetic blocking owner", new Date());
  await request(`/favourites/${target.id}`, blockedOwner.token, "PUT");
  await request("/favourites/notification-preference", blockedOwner.token, "PUT", { enabled: true });
  check((await request(`/safety/blocks/${target.id}`, blockedOwner.token, "POST", {})).status === 200, "block direction A is saved through authenticated API");
  check(await prisma.userBlock.findFirst({ where: { blockerId: blockedOwner.id, blockedId: target.id } }), "owner-to-target block exists");
  check(!(await prisma.userFavourite.findFirst({ where: { ownerId: blockedOwner.id, targetId: target.id } })), "blocking removes the favourite relationship");
  await setOffline(target.id);
  await request("/profile/me", target.token);
  check(((await request("/notifications", blockedOwner.token)).payload.data as unknown[]).length === 0, "blocker receives no notification");

  const reverseOwner = await user("Synthetic reverse block owner", new Date());
  await request(`/favourites/${target.id}`, reverseOwner.token, "PUT");
  await request("/favourites/notification-preference", reverseOwner.token, "PUT", { enabled: true });
  check((await request(`/safety/blocks/${reverseOwner.id}`, target.token, "POST", {})).status === 200, "target-to-owner block is saved through authenticated API");
  await setOffline(target.id);
  await request("/profile/me", target.token);
  check(((await request("/notifications", reverseOwner.token)).payload.data as unknown[]).length === 0, "reverse block suppresses notification");

  const busyOwner = await user("Synthetic busy-suppressed owner", new Date());
  await request(`/favourites/${target.id}`, busyOwner.token, "PUT");
  await request("/favourites/notification-preference", busyOwner.token, "PUT", { enabled: true });
  await prisma.callSession.create({ data: { initiatorId: target.id, receiverId: busyOwner.id, mode: "AUDIO", status: "ACTIVE" } });
  await setOffline(target.id);
  await request("/profile/me", target.token);
  check(((await request("/notifications", busyOwner.token)).payload.data as unknown[]).length === 0, "active call busy state suppresses notification");
  await prisma.callSession.deleteMany({ where: { initiatorId: target.id, receiverId: busyOwner.id } });

  const hiddenOwner = await user("Synthetic hidden-presence owner", new Date());
  await request(`/favourites/${target.id}`, hiddenOwner.token, "PUT");
  await request("/favourites/notification-preference", hiddenOwner.token, "PUT", { enabled: true });
  await prisma.user.update({ where: { id: target.id }, data: { presencePreference: "DO_NOT_DISTURB" } });
  await setOffline(target.id);
  await prisma.user.update({ where: { id: target.id }, data: { presencePreference: "DO_NOT_DISTURB" } });
  await request("/profile/me", target.token);
  check(((await request("/notifications", hiddenOwner.token)).payload.data as unknown[]).length === 0, "hidden presence suppresses notification");

  const unavailableOwner = await user("Synthetic unavailable owner", new Date());
  await request(`/favourites/${target.id}`, unavailableOwner.token, "PUT");
  await request("/favourites/notification-preference", unavailableOwner.token, "PUT", { enabled: true });
  await prisma.user.update({ where: { id: target.id }, data: { presencePreference: "OFFLINE" } });
  await setOffline(target.id);
  await prisma.user.update({ where: { id: target.id }, data: { presencePreference: "OFFLINE" } });
  await request("/profile/me", target.token);
  check(((await request("/notifications", unavailableOwner.token)).payload.data as unknown[]).length === 0, "offline unavailable presence suppresses notification");
} finally {
  if (ids.length) await prisma.user.deleteMany({ where: { id: { in: ids } } });
  apiProcess.kill();
  await prisma.$disconnect();
}

console.log(`Favourite notification isolated HTTP integration checks: ${checks} passed.`);
