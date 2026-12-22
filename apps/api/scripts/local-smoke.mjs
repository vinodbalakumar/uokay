throw new Error("This legacy integration smoke provisions arbitrary users and relied on a shared OTP. It is disabled until it can use a dedicated disposable database and pre-provisioned synthetic QA accounts.");

import dotenv from "dotenv";
import { fileURLToPath } from "node:url";
import pg from "pg";

dotenv.config({ path: fileURLToPath(new URL("../../../.env", import.meta.url)) });

const apiOrigin = (process.env.API_ORIGIN ?? `http://localhost:${process.env.API_PORT ?? "8080"}`).replace(/\/$/, "");
const apiBase = `${apiOrigin}/api/v1`;
const apiUrl = new URL(apiOrigin);
const configuredApiPort = Number(process.env.API_PORT ?? "8080");
if (apiUrl.protocol !== "http:" || !new Set(["localhost", "127.0.0.1", "::1", "[::1]"]).has(apiUrl.hostname) || Number(apiUrl.port || "80") !== configuredApiPort) {
  throw new Error("Refusing integration smoke against a non-loopback or unexpected API origin.");
}

async function request(path, { token, method = "GET", body, expected = 200 } = {}) {
  let response;
  try {
    response = await fetch(`${apiBase}${path}`, {
      method,
      headers: {
        ...(body === undefined ? {} : { "content-type": "application/json" }),
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  } catch {
    throw new Error(`Cannot reach the local UOkay API at ${apiOrigin}. Start it with pnpm dev:api.`);
  }

  const result = await response.json().catch(() => ({}));
  if (response.status !== expected) {
    const code = result?.error?.code ? ` (${result.error.code})` : "";
    throw new Error(`${method} ${path}: expected HTTP ${expected}, received ${response.status}${code}.`);
  }
  console.log(`PASS ${method} ${path} -> ${response.status}`);
  if (!response.ok) return result?.error;
  return result?.data;
}

async function createLocalUser(phoneNumber) {
  const challenge = await request("/auth/otp/request", {
    method: "POST",
    body: { countryCode: "+1", phoneNumber },
  });
  const session = await request("/auth/otp/verify", {
    method: "POST",
    body: {
      countryCode: "+1",
      phoneNumber,
      code: "",
      dateOfBirth: "1990-01-01",
      ageConfirmed: true,
      termsAccepted: true,
      privacyAccepted: true,
    },
  });
  return session;
}

async function verifySupportRoleSmoke() {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required for the local SUPPORT authorization smoke.");
  const databaseUrl = new URL(process.env.DATABASE_URL);
  const databaseName = decodeURIComponent(databaseUrl.pathname.slice(1));
  if (!new Set(["localhost", "127.0.0.1", "::1", "[::1]"]).has(databaseUrl.hostname) || databaseUrl.port !== "5432" || databaseName !== "uokay_test") {
    throw new Error("Refusing the SUPPORT role smoke outside the dedicated loopback UOkay test database on port 5432.");
  }

  const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
  let adminId;
  let changedRole = false;
  let connected = false;
  try {
    await client.connect();
    connected = true;
    const result = await client.query('SELECT "id", "role" FROM "admin_accounts" WHERE "email" = $1', [process.env.ADMIN_EMAIL.trim().toLowerCase()]);
    if (result.rowCount !== 1) throw new Error("Configured local admin account was not found for the SUPPORT role smoke.");
    adminId = result.rows[0].id;
    if (result.rows[0].role !== "ADMIN") {
      console.log(`SKIP SUPPORT role smoke; configured local admin role is ${result.rows[0].role}, not ADMIN.`);
      return;
    }

    changedRole = true;
    const downgraded = await client.query('UPDATE "admin_accounts" SET "role" = \'SUPPORT\', "updatedAt" = NOW() WHERE "id" = $1 AND "role" = \'ADMIN\'', [adminId]);
    if (downgraded.rowCount !== 1) throw new Error("Configured local admin role changed before the SUPPORT smoke could begin.");
    const support = await request("/admin/auth/login", { method: "POST", body: { email: process.env.ADMIN_EMAIL, password: process.env.ADMIN_PASSWORD } });
    if (support.admin?.role !== "SUPPORT") throw new Error("Admin login did not issue a SUPPORT session after the local role change.");
    await request("/admin/overview", { token: support.accessToken });
    await request("/admin/users", { token: support.accessToken });
    await request("/admin/creators", { token: support.accessToken, expected: 403 });
    await request("/admin/calls", { token: support.accessToken, expected: 403 });
    await request("/admin/rooms", { token: support.accessToken, expected: 403 });
    await request("/admin/audit-logs", { token: support.accessToken, expected: 403 });
    await request("/admin/finance", { token: support.accessToken, expected: 403 });
    await request("/admin/reports", { token: support.accessToken, expected: 403 });
    const protectedId = "00000000-0000-4000-8000-000000000001";
    await request(`/admin/users/${protectedId}`, { token: support.accessToken, expected: 403 });
    await request(`/admin/users/${protectedId}/access`, { token: support.accessToken, method: "POST", body: { status: "SUSPENDED" }, expected: 403 });
    await request(`/admin/creators/${protectedId}/review`, { token: support.accessToken, method: "POST", body: { status: "APPROVED" }, expected: 403 });
    await request(`/admin/reports/${protectedId}/review`, { token: support.accessToken, method: "POST", body: { status: "RESOLVED" }, expected: 403 });

    const moderatorRole = await client.query('UPDATE "admin_accounts" SET "role" = \'MODERATOR\', "updatedAt" = NOW() WHERE "id" = $1 AND "role" = \'SUPPORT\'', [adminId]);
    if (moderatorRole.rowCount !== 1) throw new Error("Could not safely set the local admin to MODERATOR for the scope smoke.");
    const moderator = await request("/admin/auth/login", { method: "POST", body: { email: process.env.ADMIN_EMAIL, password: process.env.ADMIN_PASSWORD } });
    if (moderator.admin?.role !== "MODERATOR") throw new Error("Admin login did not issue a MODERATOR session after the local role change.");
    for (const resource of ["overview", "users", "creators", "reports", "calls", "rooms", "audit-logs"]) {
      await request(`/admin/${resource}`, { token: moderator.accessToken });
    }
    await request("/admin/finance", { token: moderator.accessToken, expected: 403 });
  } finally {
    try {
      if (changedRole && adminId) {
        const restored = await client.query('UPDATE "admin_accounts" SET "role" = \'ADMIN\', "updatedAt" = NOW() WHERE "id" = $1 AND "role" IN (\'ADMIN\', \'SUPPORT\', \'MODERATOR\')', [adminId]);
        if (restored.rowCount !== 1) throw new Error("Could not safely restore the configured local admin role to ADMIN.");
        console.log("Restored the configured local admin role to ADMIN.");
      }
    } finally {
      if (connected) await client.end();
    }
  }
}

const suffix = String(Math.floor(Math.random() * 8_000) + 1_000);
const underagePhone = `202444${suffix}`;
const underageChallenge = await request("/auth/otp/request", {
  method: "POST",
  body: { countryCode: "+1", phoneNumber: underagePhone },
});
const underageBirthDate = `${new Date().getUTCFullYear() - 17}-01-01`;
const ageGate = await request("/auth/otp/verify", {
  method: "POST",
  body: {
    countryCode: "+1",
    phoneNumber: underagePhone,
    code: "",
    dateOfBirth: underageBirthDate,
    ageConfirmed: true,
    termsAccepted: true,
    privacyAccepted: true,
  },
  expected: 403,
});
if (ageGate?.code !== "AGE_RESTRICTED") throw new Error("Server did not return the expected adult-only age rejection.");

const first = await createLocalUser(`202555${suffix}`);
const secondPhoneNumber = `303555${suffix}`;
const second = await createLocalUser(secondPhoneNumber);

await request("/me", { token: first.accessToken });
const accountExport = await request("/me/export", { token: first.accessToken });
if (accountExport.account.id !== first.user.id || !accountExport.account.phoneE164 || !accountExport.account.dateOfBirth || !accountExport.data.conversations || !accountExport.data.wallet) throw new Error("Authenticated account export omitted account identifiers or stored product data.");
if (["accessToken", "refreshToken", "tokenHash", "codeHash", "passwordHash"].some((key) => JSON.stringify(accountExport).includes(`\"${key}\"`))) throw new Error("Account export included authentication or password secrets.");
await request("/me", {
  token: first.accessToken,
  method: "PATCH",
  body: { nickname: `Smoke ${suffix}` },
});
await request("/discovery/recommended?limit=10", { token: first.accessToken });
const matchingLanguage = `Smoke-${suffix}`;
await request("/me", {
  token: second.accessToken,
  method: "PATCH",
  body: { languages: [matchingLanguage, "Hindi"], interests: ["Music"] },
});
const filteredRecommendations = await request(
  `/discovery/recommended?limit=10&languages=${encodeURIComponent(matchingLanguage)}&topics=Music`,
  { token: first.accessToken },
);
if (!filteredRecommendations.some((profile) => profile.id === second.user.id)) {
  throw new Error("Discovery did not return the active profile matching both language and topic filters.");
}
const nonMatchingRecommendations = await request(
  `/discovery/recommended?languages=${encodeURIComponent(matchingLanguage)}&topics=Travel`,
  { token: first.accessToken },
);
if (nonMatchingRecommendations.some((profile) => profile.id === second.user.id)) {
  throw new Error("Discovery returned a profile that did not match every requested filter field.");
}
await request(`/discovery/recommended?languages=${encodeURIComponent(matchingLanguage)}&topics=`, {
  token: first.accessToken,
  expected: 400,
});
const emptyWallet = await request("/wallet", { token: first.accessToken });
if (emptyWallet.balance !== 0 || !emptyWallet.grantAvailable || emptyWallet.hasCashValue || emptyWallet.purchasable || emptyWallet.redeemable) throw new Error("Demo wallet did not disclose its zero-balance, non-monetary state.");
const grantedWallet = await request("/wallet/demo-grant", { token: first.accessToken, method: "POST", body: {} });
const repeatedGrant = await request("/wallet/demo-grant", { token: first.accessToken, method: "POST", body: {} });
if (grantedWallet.balance !== 100 || repeatedGrant.balance !== 100 || repeatedGrant.grantAvailable) throw new Error("Demo-credit grant was not one-time and idempotent.");
const emptyCreatorApplication = await request("/creators/application", { token: first.accessToken });
if (emptyCreatorApplication !== null) throw new Error("A new local account unexpectedly had a creator application.");
await request("/creators/application", { token: first.accessToken, method: "POST", body: { displayName: "S", introduction: "Too short" }, expected: 400 });
const creatorApplication = await request("/creators/application", { token: first.accessToken, method: "POST", body: { displayName: `Host ${suffix}`, introduction: "I would like to host thoughtful local conversations about music and everyday life." }, expected: 201 });
if (creatorApplication.status !== "PENDING") throw new Error("Creator application did not enter pending review.");
await request("/creators/application", { token: first.accessToken, method: "POST", body: { displayName: `Host ${suffix}`, introduction: "I would like to host thoughtful local conversations about music and everyday life." }, expected: 409 });
const withdrawnCreatorApplication = await request("/creators/application", { token: first.accessToken, method: "DELETE" });
if (withdrawnCreatorApplication.status !== "WITHDRAWN") throw new Error("Creator application could not be withdrawn while pending.");
const resubmittedCreatorApplication = await request("/creators/application", { token: first.accessToken, method: "POST", body: { displayName: `Host ${suffix}`, introduction: "I would like to host thoughtful local conversations about music and everyday life." }, expected: 201 });
if (resubmittedCreatorApplication.status !== "PENDING") throw new Error("A withdrawn creator application could not be resubmitted.");

const call = await request("/matches", {
  token: first.accessToken,
  method: "POST",
  body: { mode: "AUDIO", languages: [matchingLanguage], interests: [] },
  expected: 201,
});
await request(`/calls/${call.id}`, { token: first.accessToken });
const firstCallHistory = await request("/calls?limit=5", { token: first.accessToken });
if (!firstCallHistory.items.some((item) => item.id === call.id && item.direction === "OUTGOING")) {
  throw new Error("The caller's call history did not label its call as outgoing.");
}
if (call.status === "RINGING" && call.participant?.id === second.user.id) {
  await request("/matches", { token: first.accessToken, method: "POST", body: { mode: "AUDIO", languages: [matchingLanguage], interests: [] }, expected: 409 });
  await request("/matches", { token: second.accessToken, method: "POST", body: { mode: "AUDIO", languages: [matchingLanguage], interests: [] }, expected: 409 });
  const secondCallHistory = await request("/calls?limit=5", { token: second.accessToken });
  if (!secondCallHistory.items.some((item) => item.id === call.id && item.direction === "INCOMING")) {
    throw new Error("The recipient could not discover the incoming ringing call.");
  }
  const acceptedCall = await request(`/calls/${call.id}/accept`, { token: second.accessToken, method: "POST", body: {} });
  if (acceptedCall.status !== "ACTIVE") throw new Error("The recipient could not accept the local call simulation.");
  await request("/matches", { token: first.accessToken, method: "POST", body: { mode: "AUDIO", languages: [matchingLanguage], interests: [] }, expected: 409 });
  await request("/matches", { token: second.accessToken, method: "POST", body: { mode: "AUDIO", languages: [matchingLanguage], interests: [] }, expected: 409 });
  const endedCall = await request(`/calls/${call.id}/end`, { token: first.accessToken, method: "POST", body: {} });
  if (endedCall.status !== "ENDED") throw new Error("The caller could not end the accepted local call simulation.");
} else {
  throw new Error("The unique local matchmaking preference did not pair the intended two test accounts.");
}

if (process.env.ADMIN_EMAIL && process.env.ADMIN_PASSWORD) {
  const admin = await request("/admin/auth/login", { method: "POST", body: { email: process.env.ADMIN_EMAIL, password: process.env.ADMIN_PASSWORD } });
  await verifySupportRoleSmoke();
  const manageablePhone = `606555${suffix}`;
  const manageableMember = await createLocalUser(manageablePhone);
  const filteredMembers = await request(`/admin/users?q=${encodeURIComponent(manageableMember.user.nickname)}&status=ACTIVE&developmentSeed=false`, { token: admin.accessToken });
  if (!filteredMembers.items.some((item) => item.id === manageableMember.user.id && item.status === "ACTIVE" && item.isDevelopmentSeed === false)) throw new Error("Admin member filters did not return the matching active non-seed account.");
  const memberDetails = await request(`/admin/users/${manageableMember.user.id}`, { token: admin.accessToken });
  if (memberDetails.id !== manageableMember.user.id || !memberDetails.phoneMasked || memberDetails.phoneMasked.includes(manageablePhone) || !Array.isArray(memberDetails.accessHistory)) throw new Error("Admin member details omitted safe masked and audited activity data.");
  const suspendedMember = await request(`/admin/users/${manageableMember.user.id}/access`, { token: admin.accessToken, method: "POST", body: { status: "SUSPENDED" } });
  if (suspendedMember.status !== "SUSPENDED" || !Number.isInteger(suspendedMember.revokedSessions) || suspendedMember.revokedSessions < 1) throw new Error("Admin suspension did not revoke the member's sessions.");
  await request("/me", { token: manageableMember.accessToken, expected: 401 });
  await request("/auth/refresh", { method: "POST", body: { refreshToken: manageableMember.refreshToken }, expected: 401 });
  await request(`/admin/users/${manageableMember.user.id}/access`, { token: admin.accessToken, method: "POST", body: { status: "SUSPENDED" } });
  const reactivatedMember = await request(`/admin/users/${manageableMember.user.id}/access`, { token: admin.accessToken, method: "POST", body: { status: "ACTIVE" } });
  if (reactivatedMember.status !== "ACTIVE") throw new Error("Admin could not reactivate a suspended member.");
  await request("/me", { token: manageableMember.accessToken, expected: 401 });
  const memberAccessAudit = await request("/admin/audit-logs", { token: admin.accessToken });
  if (memberAccessAudit.items.filter((item) => item.targetId === manageableMember.user.id && item.action === "USER_SUSPENDED").length !== 1 || !memberAccessAudit.items.some((item) => item.targetId === manageableMember.user.id && item.action === "USER_REACTIVATED")) throw new Error("Member access changes were not audited exactly once per actual transition.");
  const creatorDecision = await request(`/admin/creators/${creatorApplication.id}/review`, { token: admin.accessToken, method: "POST", body: { status: "APPROVED" } });
  if (creatorDecision.status !== "APPROVED") throw new Error("Admin creator review did not approve the application.");
  const approvedApplication = await request("/creators/application", { token: first.accessToken });
  if (approvedApplication.status !== "APPROVED") throw new Error("Creator approval was not visible to the applicant.");
  const audit = await request("/admin/audit-logs", { token: admin.accessToken });
  if (!audit.items.some((item) => item.targetId === creatorApplication.id && item.action === "CREATOR_APPLICATION_APPROVED")) throw new Error("Creator review was not recorded in the admin audit log.");
  await request(`/admin/creators/${creatorApplication.id}/review`, { token: admin.accessToken, method: "POST", body: { status: "REJECTED" }, expected: 409 });
  const safetyReport = await request("/safety/reports", { token: first.accessToken, method: "POST", body: { subjectUserId: second.user.id, category: "SPAM", details: "Local moderation workflow smoke." }, expected: 201 });
  const reviewingReport = await request(`/admin/reports/${safetyReport.id}/review`, { token: admin.accessToken, method: "POST", body: { status: "REVIEWING" } });
  if (reviewingReport.status !== "REVIEWING") throw new Error("Admin could not move a safety report into review.");
  await request(`/admin/reports/${safetyReport.id}/review`, { token: admin.accessToken, method: "POST", body: { status: "REVIEWING" } });
  const resolvedReport = await request(`/admin/reports/${safetyReport.id}/review`, { token: admin.accessToken, method: "POST", body: { status: "RESOLVED" } });
  if (resolvedReport.status !== "RESOLVED") throw new Error("Admin could not resolve a safety report.");
  await request(`/admin/reports/${safetyReport.id}/review`, { token: admin.accessToken, method: "POST", body: { status: "DISMISSED" }, expected: 409 });
  const dismissibleReport = await request("/safety/reports", { token: first.accessToken, method: "POST", body: { subjectUserId: second.user.id, category: "OTHER", details: "Local dismissal workflow smoke." }, expected: 201 });
  const dismissedReport = await request(`/admin/reports/${dismissibleReport.id}/review`, { token: admin.accessToken, method: "POST", body: { status: "DISMISSED" } });
  if (dismissedReport.status !== "DISMISSED") throw new Error("Admin could not dismiss a safety report.");
  const reportAudit = await request("/admin/audit-logs", { token: admin.accessToken });
  if (!reportAudit.items.some((item) => item.targetId === safetyReport.id && item.action === "SAFETY_REPORT_RESOLVED") || !reportAudit.items.some((item) => item.targetId === dismissibleReport.id && item.action === "SAFETY_REPORT_DISMISSED")) throw new Error("Safety report review was not written to the admin audit log.");
}

const firstNotificationsBeforeRequest = await request("/notifications", { token: first.accessToken });
const secondNotificationsBeforeRequest = await request("/notifications", { token: second.accessToken });
const friendRequest = await request("/friends/requests", {
  token: first.accessToken,
  method: "POST",
  body: { userId: second.user.id },
  expected: 201,
});
const outgoing = await request("/friends", { token: first.accessToken });
const incoming = await request("/friends", { token: second.accessToken });
if (!outgoing.outgoing.some((item) => item.id === friendRequest.id) || !incoming.incoming.some((item) => item.id === friendRequest.id)) {
  throw new Error("Pending friend request did not appear in both local accounts.");
}
const secondNotificationsAfterRequest = await request("/notifications", { token: second.accessToken });
if (secondNotificationsAfterRequest.length !== secondNotificationsBeforeRequest.length + 1 || secondNotificationsAfterRequest[0]?.kind !== "FRIEND_REQUEST") {
  throw new Error("Friend request did not create exactly one recipient notification.");
}
if (JSON.stringify(secondNotificationsAfterRequest[0]).includes(secondPhoneNumber)) {
  throw new Error("Notification included the recipient's private phone number.");
}
await request("/friends/requests", {
  token: first.accessToken,
  method: "POST",
  body: { userId: second.user.id },
  expected: 201,
});
const secondNotificationsAfterDuplicate = await request("/notifications", { token: second.accessToken });
if (secondNotificationsAfterDuplicate.length !== secondNotificationsAfterRequest.length) {
  throw new Error("Idempotent friend-request retry created a duplicate notification.");
}
await request("/friends/requests", {
  token: second.accessToken,
  method: "POST",
  body: { userId: first.user.id },
  expected: 409,
});
await request(`/friends/requests/${friendRequest.id}/accept`, {
  token: second.accessToken,
  method: "POST",
  body: {},
});
const firstNotificationsAfterAccept = await request("/notifications", { token: first.accessToken });
if (firstNotificationsAfterAccept.length !== firstNotificationsBeforeRequest.length + 1 || firstNotificationsAfterAccept[0]?.kind !== "FRIEND_ACCEPTED") {
  throw new Error("Accepting a friend request did not notify its original requester exactly once.");
}
await request(`/notifications/${secondNotificationsAfterRequest[0].id}/read`, { token: first.accessToken, method: "POST", body: {}, expected: 404 });
const markedFriendRequestNotification = await request(`/notifications/${secondNotificationsAfterRequest[0].id}/read`, { token: second.accessToken, method: "POST", body: {} });
if (!markedFriendRequestNotification.readAt) throw new Error("The recipient's notification could not be marked as read.");
await request("/notifications/read-all", { token: first.accessToken, method: "POST", body: {} });
const firstNotificationsAfterReadAll = await request("/notifications", { token: first.accessToken });
if (firstNotificationsAfterReadAll.some((notification) => !notification.readAt)) throw new Error("Mark-all-read left an unread notification.");
const notificationExport = await request("/me/export", { token: first.accessToken });
if (notificationExport.data.notifications.length !== firstNotificationsBeforeRequest.length + 1) throw new Error("Account export omitted stored notifications.");

const room = await request("/rooms", {
  token: first.accessToken,
  method: "POST",
  body: { title: `Local smoke ${suffix}`, language: `Smoke-${suffix}` },
  expected: 201,
});
const expectedRoomProvider = process.env.RTC_PROVIDER?.trim() === "livekit-local" ? "LIVEKIT_LOCAL" : "LOCAL_SIMULATION";
if (room.provider !== expectedRoomProvider) {
  throw new Error(`Room provider did not match the configured local RTC adapter (${expectedRoomProvider}).`);
}
const filteredRooms = await request(`/rooms?language=${encodeURIComponent(room.language.toUpperCase())}`, { token: first.accessToken });
if (!filteredRooms.some((item) => item.id === room.id)) throw new Error("Room language filter did not return a matching room case-insensitively.");
const mismatchedRooms = await request(`/rooms?language=${encodeURIComponent(`Other-${suffix}`)}`, { token: first.accessToken });
if (mismatchedRooms.some((item) => item.id === room.id)) throw new Error("Room language filter returned a non-matching room.");
await request("/rooms?language=x", { token: first.accessToken, expected: 400 });
await request(`/rooms/${room.id}/games/trivia/start`, { token: first.accessToken, method: "POST", body: {}, expected: 409 });
await request(`/rooms/${room.id}/messages`, { token: second.accessToken, expected: 403 });
await request(`/rooms/${room.id}/messages`, { token: second.accessToken, method: "POST", body: { body: "Before joining" }, expected: 403 });
await request(`/rooms/${room.id}/gifts`, { token: first.accessToken, method: "POST", body: { recipientId: second.user.id, giftCode: "heart", idempotencyKey: `gift-before-join-${suffix}` }, expected: 403 });
await request(`/rooms/${room.id}/join`, { token: second.accessToken, method: "POST", body: {} });
const giftCatalog = await request(`/rooms/${room.id}/gifts/catalog`, { token: first.accessToken });
if (!giftCatalog.some((gift) => gift.code === "flower" && gift.credits === 25)) throw new Error("Room gift catalog did not return the expected fixed demo prices.");
const giftKey = `room-gift-${suffix}-flower`;
const roomGift = await request(`/rooms/${room.id}/gifts`, { token: first.accessToken, method: "POST", body: { recipientId: second.user.id, giftCode: "flower", idempotencyKey: giftKey }, expected: 201 });
const duplicateGift = await request(`/rooms/${room.id}/gifts`, { token: first.accessToken, method: "POST", body: { recipientId: second.user.id, giftCode: "flower", idempotencyKey: giftKey }, expected: 201 });
if (roomGift.id !== duplicateGift.id || roomGift.credits !== 25) throw new Error("Room gift idempotency did not return the original transfer.");
await request(`/rooms/${room.id}/gifts`, { token: first.accessToken, method: "POST", body: { recipientId: second.user.id, giftCode: "heart", idempotencyKey: giftKey }, expected: 409 });
await request(`/rooms/${room.id}/gifts`, { token: first.accessToken, method: "POST", body: { recipientId: second.user.id, giftCode: "celebration", idempotencyKey: `room-gift-${suffix}-insufficient` }, expected: 409 });
const senderWallet = await request("/wallet", { token: first.accessToken });
const recipientWallet = await request("/wallet", { token: second.accessToken });
if (senderWallet.balance !== 75 || recipientWallet.balance !== 25) throw new Error("Gift ledger entries did not balance the sender debit and recipient credit.");
const roomGiftHistory = await request(`/rooms/${room.id}/gifts`, { token: second.accessToken });
if (roomGiftHistory.length !== 1 || roomGiftHistory[0].id !== roomGift.id) throw new Error("Room gift history did not persist the transfer.");
await request(`/rooms/${room.id}/messages`, { token: first.accessToken, method: "POST", body: { body: "   " }, expected: 400 });
await request(`/rooms/${room.id}/messages`, { token: first.accessToken, method: "POST", body: { body: "x".repeat(1001) }, expected: 400 });
await request(`/rooms/${room.id}/messages`, { token: first.accessToken, method: "POST", body: { body: "Welcome to the room" }, expected: 201 });
await request(`/rooms/${room.id}/messages`, { token: second.accessToken, method: "POST", body: { body: "Thanks for having me" }, expected: 201 });
const roomMessages = await request(`/rooms/${room.id}/messages`, { token: first.accessToken });
if (roomMessages.length !== 2 || roomMessages[0].body !== "Welcome to the room" || roomMessages[1].body !== "Thanks for having me") {
  throw new Error("Room chat did not persist and return messages in order.");
}
const firstRequest = await request(`/rooms/${room.id}/speaker-requests`, { token: second.accessToken, method: "POST", body: {} });
if (firstRequest.status !== "PENDING") throw new Error("Listener speaking request did not enter the queue.");
const myRequest = await request(`/rooms/${room.id}/speaker-requests/mine`, { token: second.accessToken });
if (myRequest.id !== firstRequest.id) throw new Error("Listener could not read their own speaking request.");
await request(`/rooms/${room.id}/speaker-requests`, { token: second.accessToken, method: "POST", body: {}, expected: 409 });
const cancelledRequest = await request(`/rooms/${room.id}/speaker-requests/mine`, { token: second.accessToken, method: "DELETE" });
if (cancelledRequest.status !== "CANCELLED") throw new Error("Listener could not cancel a pending speaking request.");
const secondRequest = await request(`/rooms/${room.id}/speaker-requests`, { token: second.accessToken, method: "POST", body: {} });
await request(`/rooms/${room.id}/speaker-requests`, { token: second.accessToken, expected: 403 });
let speakerQueue = await request(`/rooms/${room.id}/speaker-requests`, { token: first.accessToken });
if (speakerQueue.length !== 1 || speakerQueue[0].id !== secondRequest.id) throw new Error("Host did not receive the pending speaking request.");
await request(`/rooms/${room.id}/speaker-requests/${secondRequest.id}/accept`, { token: second.accessToken, method: "POST", body: {}, expected: 403 });
const declinedRequest = await request(`/rooms/${room.id}/speaker-requests/${secondRequest.id}/decline`, { token: first.accessToken, method: "POST", body: {} });
if (declinedRequest.status !== "DECLINED") throw new Error("Host could not decline a speaking request.");
const thirdRequest = await request(`/rooms/${room.id}/speaker-requests`, { token: second.accessToken, method: "POST", body: {} });
speakerQueue = await request(`/rooms/${room.id}/speaker-requests`, { token: first.accessToken });
if (speakerQueue.length !== 1 || speakerQueue[0].id !== thirdRequest.id) throw new Error("A listener could not renew a declined speaking request.");
const approvedRequest = await request(`/rooms/${room.id}/speaker-requests/${thirdRequest.id}/accept`, { token: first.accessToken, method: "POST", body: {} });
if (approvedRequest.status !== "ACCEPTED") throw new Error("Host approval did not accept the speaking request.");
const promoted = await request(`/rooms/${room.id}`, { token: first.accessToken });
if (!promoted.participants.some((item) => item.user.id === second.user.id && item.role === "SPEAKER")) throw new Error("Accepted speaking request did not promote the listener.");
await request(`/rooms/${room.id}/games/trivia/start`, { token: second.accessToken, method: "POST", body: {}, expected: 403 });
let round = await request(`/rooms/${room.id}/games/trivia/start`, { token: first.accessToken, method: "POST", body: {} });
const correctAnswers = [1, 2, 3, 0, 1];
if (new Set(round.players.map((player) => player.teamNumber)).size !== 2) throw new Error("Trivia did not assign players across both teams.");
await request(`/rooms/${room.id}/games/trivia/answer`, { token: first.accessToken, method: "POST", body: { optionIndex: 4 }, expected: 400 });
for (let index = 0; index < correctAnswers.length; index++) {
  round = await request(`/rooms/${room.id}/games/current`, { token: first.accessToken });
  if (round.roundNumber !== index + 1 || round.correctOptionIndex !== null || round.reveal) {
    throw new Error("Trivia round metadata is invalid or exposes an answer before the round is revealed.");
  }
  await request(`/rooms/${room.id}/games/trivia/answer`, { token: first.accessToken, method: "POST", body: { optionIndex: correctAnswers[index] } });
  if (index === 0) {
    const hidden = await request(`/rooms/${room.id}/games/current`, { token: first.accessToken });
    if (hidden.correctOptionIndex !== null || hidden.reveal) throw new Error("Trivia revealed an answer before every player answered.");
    await request(`/rooms/${room.id}/games/trivia/answer`, { token: first.accessToken, method: "POST", body: { optionIndex: correctAnswers[index] }, expected: 409 });
    await request(`/rooms/${room.id}/games/trivia/next`, { token: second.accessToken, method: "POST", body: {}, expected: 403 });
  }
  round = await request(`/rooms/${room.id}/games/trivia/answer`, { token: second.accessToken, method: "POST", body: { optionIndex: index === 0 ? 0 : correctAnswers[index] } });
  if (!round.reveal || round.correctOptionIndex !== correctAnswers[index]) throw new Error("Trivia did not reveal the current answer after all players responded.");
  if (index < correctAnswers.length - 1) {
    round = await request(`/rooms/${room.id}/games/trivia/next`, { token: first.accessToken, method: "POST", body: {} });
    if (round.roundNumber !== index + 2 || round.status !== "IN_PROGRESS") throw new Error("The host could not advance trivia to the next round.");
  }
}
round = await request(`/rooms/${room.id}/games/trivia/next`, { token: first.accessToken, method: "POST", body: {} });
if (round.status !== "COMPLETED" || round.players.find((player) => player.userId === first.user.id)?.score !== 5) {
  throw new Error("Trivia did not finish with the expected persisted scoreboard.");
}
if (!round.teams.some((team) => team.teamNumber === 1 && team.winner && team.score === 5)) throw new Error("Trivia did not report the winning team score.");
const gameHistory = await request(`/rooms/${room.id}/games`, { token: second.accessToken });
if (gameHistory.length !== 1 || gameHistory[0].id !== round.id || gameHistory[0].teams[0].score !== 5) {
  throw new Error("Completed trivia was not present in the persisted room game history.");
}
await request(`/rooms/${room.id}/games/current`, { token: second.accessToken });
await request(`/rooms/${room.id}/leave`, { token: second.accessToken, method: "POST", body: {} });
await request(`/rooms/${room.id}/messages`, { token: second.accessToken, expected: 403 });
await request(`/rooms/${room.id}/end`, { token: first.accessToken, method: "POST", body: {} });
await request(`/rooms/${room.id}/messages`, { token: first.accessToken, method: "POST", body: { body: "After ending" }, expected: 403 });

const conversation = await request("/conversations", {
  token: first.accessToken,
  method: "POST",
  body: { participantId: second.user.id },
  expected: 201,
});
await request("/conversations", {
  token: second.accessToken,
  method: "POST",
  body: { participantId: first.user.id },
  expected: 201,
});
const privateMessageText = "Local smoke message must stay out of notification content.";
await request(`/conversations/${conversation.id}/messages`, {
  token: first.accessToken,
  method: "POST",
  body: { body: privateMessageText },
  expected: 201,
});
const firstAfterDirectMessageNotifications = await request("/notifications", { token: first.accessToken });
const secondAfterDirectMessageNotifications = await request("/notifications", { token: second.accessToken });
if (firstAfterDirectMessageNotifications.some((item) => item.kind === "DIRECT_MESSAGE") || secondAfterDirectMessageNotifications[0]?.kind !== "DIRECT_MESSAGE" || secondAfterDirectMessageNotifications[0]?.body.includes(privateMessageText)) {
  throw new Error("Direct-message notification was not generic and recipient-only.");
}
const threads = await request("/conversations", { token: second.accessToken });
if (threads.find((item) => item.id === conversation.id)?.unreadCount !== 1) {
  throw new Error("Unread count was not incremented for the recipient.");
}
await request(`/conversations/${conversation.id}/messages`, { token: second.accessToken });
await request(`/safety/blocks/${second.user.id}`, {
  token: first.accessToken,
  method: "POST",
  body: { reason: "Local integration smoke" },
});
const firstBlockedAccounts = await request("/safety/blocks", { token: first.accessToken });
const blockedFields = Object.keys(firstBlockedAccounts[0] ?? {}).sort().join(",");
if (!firstBlockedAccounts.some((item) => item.id === second.user.id && item.nickname === second.user.nickname && item.blockedAt) || blockedFields !== "avatarUrl,bio,blockedAt,id,interests,languages,nickname" || JSON.stringify(firstBlockedAccounts).includes("phoneE164") || JSON.stringify(firstBlockedAccounts).includes(secondPhoneNumber)) {
  throw new Error("Blocked-account list omitted its owner-scoped profile-safe row or exposed a private phone number.");
}
const secondBlockedAccounts = await request("/safety/blocks", { token: second.accessToken });
if (secondBlockedAccounts.some((item) => item.id === second.user.id || item.id === first.user.id)) {
  throw new Error("Blocked-account list exposed another account's block relationship.");
}
await request(`/safety/blocks/${first.user.id}`, { token: second.accessToken, method: "DELETE" });
const ownerBlockAfterOtherUnblock = await request("/safety/blocks", { token: first.accessToken });
if (!ownerBlockAfterOtherUnblock.some((item) => item.id === second.user.id)) throw new Error("A different account removed the block owner's relationship.");
await request(`/conversations/${conversation.id}/messages`, {
  token: first.accessToken,
  method: "POST",
  body: { body: "This must be rejected after a block." },
  expected: 403,
});
const firstAfterBlockedSendNotifications = await request("/notifications", { token: first.accessToken });
const secondAfterBlockedSendNotifications = await request("/notifications", { token: second.accessToken });
if (firstAfterBlockedSendNotifications.length !== firstAfterDirectMessageNotifications.length || secondAfterBlockedSendNotifications.length !== secondAfterDirectMessageNotifications.length) {
  throw new Error("A blocked direct-message attempt created a notification.");
}
await request(`/safety/blocks/${second.user.id}`, { token: first.accessToken, method: "DELETE" });
await request(`/safety/blocks/${second.user.id}`, { token: first.accessToken, method: "DELETE" });
const unblockedAccounts = await request("/safety/blocks", { token: first.accessToken });
if (unblockedAccounts.some((item) => item.id === second.user.id)) throw new Error("Unblocked account remained in the owner's block list.");
await request(`/conversations/${conversation.id}/messages`, {
  token: first.accessToken,
  method: "POST",
  body: { body: "Contact should resume after unblocking." },
  expected: 201,
});
const resumedMessageNotifications = await request("/notifications", { token: second.accessToken });
if (resumedMessageNotifications[0]?.kind !== "DIRECT_MESSAGE") throw new Error("A direct message sent after unblock did not notify its recipient.");

const refreshed = await request("/auth/refresh", {
  method: "POST",
  body: { refreshToken: first.refreshToken },
});
await request("/auth/logout", { token: refreshed.accessToken, method: "POST", body: {} });
await request("/auth/refresh", {
  method: "POST",
  body: { refreshToken: refreshed.refreshToken },
  expected: 401,
});

const deletionOwner = await createLocalUser(`505555${suffix}`);
const disposable = await createLocalUser(`404555${suffix}`);
const disposableFriend = await request("/friends/requests", { token: deletionOwner.accessToken, method: "POST", body: { userId: disposable.user.id }, expected: 201 });
await request(`/friends/requests/${disposableFriend.id}/accept`, { token: disposable.accessToken, method: "POST", body: {} });
const disposableConversation = await request("/conversations", { token: deletionOwner.accessToken, method: "POST", body: { participantId: disposable.user.id }, expected: 201 });
await request(`/conversations/${disposableConversation.id}/messages`, { token: disposable.accessToken, method: "POST", body: { body: "Message to remove with account deletion." }, expected: 201 });
const deletionRoom = await request("/rooms", { token: deletionOwner.accessToken, method: "POST", body: { title: `Deletion smoke ${suffix}`, language: "English" }, expected: 201 });
await request(`/rooms/${deletionRoom.id}/join`, { token: disposable.accessToken, method: "POST", body: {} });
await request(`/rooms/${deletionRoom.id}/messages`, { token: disposable.accessToken, method: "POST", body: { body: "Room message to remove with account deletion." }, expected: 201 });
const disposableCreatorApplication = await request("/creators/application", { token: disposable.accessToken, method: "POST", body: { displayName: `Delete ${suffix}`, introduction: "Local creator profile used to verify deletion of its audit reference." }, expected: 201 });
const disposableAdmin = await request("/admin/auth/login", { method: "POST", body: { email: process.env.ADMIN_EMAIL, password: process.env.ADMIN_PASSWORD } });
await request(`/admin/creators/${disposableCreatorApplication.id}/review`, { token: disposableAdmin.accessToken, method: "POST", body: { status: "APPROVED" } });
const disposableExport = await request("/me/export", { token: disposable.accessToken });
if (disposableExport.account.id !== disposable.user.id || disposableExport.data.sessions.length !== 1 || disposableExport.data.conversations.length !== 1 || disposableExport.data.rooms.messages.length !== 1) throw new Error("Account export omitted session, conversation, or room data owned by the account.");
const deletion = await request("/me/account", { token: disposable.accessToken, method: "DELETE" });
if (deletion.deleted !== true) throw new Error("Account deletion did not confirm successful removal.");
await request("/me", { token: disposable.accessToken, expected: 401 });
await request("/auth/refresh", { method: "POST", body: { refreshToken: disposable.refreshToken }, expected: 401 });
const survivingConversations = await request("/conversations", { token: deletionOwner.accessToken });
if (survivingConversations.some((conversation) => conversation.id === disposableConversation.id)) throw new Error("Account deletion left its direct conversation visible to the other participant.");
const survivingRoomMessages = await request(`/rooms/${deletionRoom.id}/messages`, { token: deletionOwner.accessToken });
if (survivingRoomMessages.some((message) => message.senderId === disposable.user.id)) throw new Error("Account deletion left the member's room message visible.");
const auditAfterDeletion = await request("/admin/audit-logs", { token: disposableAdmin.accessToken });
if (auditAfterDeletion.items.some((item) => item.targetId === disposableCreatorApplication.id)) throw new Error("Account deletion did not scrub the creator application identifier from admin audit records.");

console.log("Local authenticated UOkay integration smoke passed. Non-disposable test accounts remain in the local database; the disposable account was deleted.");
