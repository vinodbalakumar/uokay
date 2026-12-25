import { randomUUID } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { jest } from "@jest/globals";
import { Room, RoomServiceClient, WebhookReceiver } from "livekit-server-sdk";
import type { Prisma } from "@prisma/client";
import type { PrismaService } from "./prisma.service.js";
import { CallsService } from "./calls.service.js";
import { assertDevelopmentOnlyConfiguration, configuration } from "./config.js";
import { QA_OTP_ADMIN_TARGETS } from "./qa-otp-admin-authorization.js";
import { configuredQaRtcPair, qaRtcPairAllowed } from "./qa-rtc-pair.js";
import { closeLiveKitCallRooms } from "./call-media-rtc.js";

const caller = randomUUID();
const receiver = randomUUID();
const outsider = randomUUID();
const callId = randomUUID();
const pairConfig = {
  nodeEnv: "development", rtcProvider: "local", livekitPublicMediaReady: false, livekitCallRoomsExplicitOnly: true,
  livekitQaPairEnabled: true, livekitQaPairUserIds: [caller, receiver], livekitUrl: "wss://rtc.example.test",
  livekitApiKey: "synthetic-key", livekitApiSecret: "synthetic-test-secret-not-live",
};
const original = { ...configuration };
const now = new Date("2026-12-23T00:00:00.000Z");
const accounts = [caller, receiver].map((id, index) => ({
  id, phoneE164: QA_OTP_ADMIN_TARGETS[index]!.phoneE164, status: "ACTIVE", qaTestAccount: true,
  acceptedTermsAt: now, acceptedPrivacyAt: now, dateOfBirth: new Date("1990-01-01T00:00:00.000Z"),
  isDevelopmentSeed: false,
}));
const active = () => ({ id: callId, initiatorId: caller, receiverId: receiver, status: "ACTIVE", provider: "LIVEKIT_LOCAL", mode: "AUDIO", lastActivityAt: new Date() });
function db(rows: unknown[] = accounts) {
  return { user: { findMany: jest.fn(async () => rows) } };
}
function typedDb(rows: unknown[] = accounts) {
  return db(rows) as unknown as Pick<Prisma.TransactionClient, "user">;
}
let directory: string;
let credentialFile: string;

beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), "uokay-rtc-pair-test-"));
  credentialFile = join(directory, "accounts.json");
  await writeFile(credentialFile, JSON.stringify({ accounts: accounts.map(({ id, phoneE164 }) => ({ userId: id, phoneE164 })) }));
  Object.assign(configuration, pairConfig, { qaOtpCredentialsFile: credentialFile, livekitQaPairOwnerBindingsFile: null });
});
afterEach(async () => {
  Object.assign(configuration, original);
  jest.restoreAllMocks();
  await rm(directory, { recursive: true, force: true });
});

it("permits both directions for the explicit consented adult QA pair, no other account", async () => {
  expect(configuredQaRtcPair()).toEqual([caller, receiver]);
  await expect(qaRtcPairAllowed(typedDb(), caller, receiver, now)).resolves.toBe(true);
  await expect(qaRtcPairAllowed(typedDb(), receiver, caller, now)).resolves.toBe(true);
  await expect(qaRtcPairAllowed(typedDb(), caller, outsider, now)).resolves.toBe(false);
  await expect(qaRtcPairAllowed(typedDb(), caller, caller, now)).resolves.toBe(false);
  await expect(qaRtcPairAllowed(typedDb(), caller, null, now)).resolves.toBe(false);
});

it.each([
  { status: "SUSPENDED" }, { qaTestAccount: false }, { dateOfBirth: new Date("2012-01-01") },
  { acceptedPrivacyAt: null }, { acceptedTermsAt: null }, { isDevelopmentSeed: true },
  { phoneE164: QA_OTP_ADMIN_TARGETS[2].phoneE164 },
])("rejects ineligible or changed account attributes", async (change) => {
  await expect(qaRtcPairAllowed(typedDb([accounts[0]!, { ...accounts[1], ...change }]), caller, receiver, now)).resolves.toBe(false);
});

it("fails closed with missing/wrong credentials, disabled flag, global or public media, nondevelopment, or insecure URL", async () => {
  await writeFile(credentialFile, JSON.stringify({ accounts: [{ userId: caller, phoneE164: accounts[0]!.phoneE164 }] }));
  await expect(qaRtcPairAllowed(typedDb(), caller, receiver, now)).resolves.toBe(false);
  await writeFile(credentialFile, "invalid");
  await expect(qaRtcPairAllowed(typedDb(), caller, receiver, now)).resolves.toBe(false);
  for (const change of [
    { livekitQaPairEnabled: false }, { nodeEnv: "production" }, { rtcProvider: "livekit-local" },
    { livekitPublicMediaReady: true }, { livekitUrl: "ws://rtc.example.test" },
    { livekitQaPairUserIds: [caller, caller] }, { livekitQaPairUserIds: [caller, receiver, outsider] },
  ]) {
    Object.assign(configuration, pairConfig, change);
    expect(configuredQaRtcPair()).toBeNull();
  }
});

it("persists LiveKit only for the exact authorized direct pair, not an unlisted caller", async () => {
  const create = jest.fn(async (input: { data: { provider: string; initiatorId: string; receiverId: string } }) => ({
    ...input.data, id: callId, mode: "AUDIO", status: "RINGING", startedAt: null, endedAt: null,
    receiver: { ...accounts[1], nickname: "Fixture", avatarUrl: null, bio: null, languages: [], interests: [], lastSeenAt: new Date(),
      gender: "FEMALE", callAvailability: "AUDIO", audioCallsEnabled: true, videoCallsEnabled: true, defaultAvatarId: null },
  }));
  let selectedRoute: "LIVEKIT" | "P2P" = "LIVEKIT";
  const tx = {
    $queryRaw: async (query: TemplateStringsArray | {sql?:string}) => (Array.isArray(query) ? query.join("") : (query as {sql?:string}).sql ?? "").includes("call_routing_policy") ? [{ route: selectedRoute }] : [], user: { findFirst: async () => ({}), findMany: async () => accounts },
    userBlock: { findFirst: async () => null },
    callSession: { updateMany: async () => ({ count: 0 }), updateManyAndReturn: async () => [], findFirst: async () => null, create },
  };
  const svc = new CallsService({ $transaction: async (operation: (tx: unknown) => Promise<unknown>) => operation(tx) } as unknown as PrismaService);
  await expect(svc.startDirectCall(caller, receiver, "AUDIO")).resolves.toMatchObject({ provider: "LIVEKIT_LOCAL" });
  await expect(svc.startDirectCall(caller, outsider, "AUDIO")).rejects.toThrow("Calls are unavailable right now");
  selectedRoute = "P2P";
  await expect(svc.startDirectCall(caller, receiver, "AUDIO")).rejects.toThrow("Calls are unavailable right now");
  expect(create).toHaveBeenCalledTimes(1);
});

it("authorizes only account members of an active exact pair for a restricted room token, and rechecks gate after provisioning", async () => {
  const create = jest.spyOn(RoomServiceClient.prototype, "createRoom").mockResolvedValue(new Room({ name: callId }));
  const findUnique = jest.fn(async () => active());
  const svc = new CallsService({ ...db(), callSession: { findUnique } } as unknown as PrismaService);
  const value = await svc.getMediaToken(caller, callId);
  const claims = JSON.parse(Buffer.from(value.participantToken.split(".")[1]!, "base64url").toString());
  expect(value.serverUrl).toEqual(pairConfig.livekitUrl);
  expect(claims.sub).toBe(caller);
  expect(claims.video).toMatchObject({ room: callId, roomJoin: true, canPublish: true, canSubscribe: true, canPublishSources: ["microphone"], canPublishData: false });
  await expect(svc.getMediaToken(outsider, callId)).rejects.toThrow();
  const revoke = jest.spyOn(RoomServiceClient.prototype, "removeParticipant").mockResolvedValue(undefined);
  jest.spyOn(RoomServiceClient.prototype, "deleteRoom").mockResolvedValue(undefined);
  const userFind = jest.fn<() => Promise<unknown[]>>().mockResolvedValueOnce(accounts).mockResolvedValueOnce([accounts[0]!]);
  const racing = new CallsService({ user: { findMany: userFind }, callSession: { findUnique } } as unknown as PrismaService);
  await expect(racing.getMediaToken(caller, callId)).rejects.toThrow();
  expect(create).toHaveBeenCalledTimes(2);
  expect(revoke).toHaveBeenCalledTimes(2);
});

it("rejects provider events for other calls even when the event signature verifier succeeds, and does not clean unrelated rooms", async () => {
  const receive = jest.spyOn(WebhookReceiver.prototype, "receive");
  receive.mockResolvedValue({ id: "fixture-event", room: { name: callId } } as unknown as Awaited<ReturnType<WebhookReceiver["receive"]>>);
  const svc = new CallsService({ ...db(), callSession: { findUnique: async () => ({ ...active(), receiverId: outsider }) } } as unknown as PrismaService);
  await expect(svc.handleLiveKitWebhook("{}", "fixture")).rejects.toThrow();
  const remove = jest.spyOn(RoomServiceClient.prototype, "removeParticipant").mockResolvedValue(undefined);
  const deleteRoom = jest.spyOn(RoomServiceClient.prototype, "deleteRoom").mockResolvedValue(undefined);
  await closeLiveKitCallRooms([{ ...active(), receiverId: outsider }]);
  expect(remove).not.toHaveBeenCalled();
  expect(deleteRoom).not.toHaveBeenCalled();
});

it("uses the separately owner-approved RTC-only binding without expanding OTP enrollment", async () => {
  const bindingFile = join(directory, "rtc-only.json");
  const otp = JSON.stringify({ accounts: [{ userId: caller, phoneE164: accounts[0]!.phoneE164 }, { userId: null, phoneE164: accounts[1]!.phoneE164, enrollment: true }] });
  await writeFile(credentialFile, otp);
  await expect(qaRtcPairAllowed(typedDb(), caller, receiver, now)).resolves.toBe(false);
  await writeFile(bindingFile, JSON.stringify({ scope: "QA_RTC_PAIR_ONLY", accounts: accounts.map(({ id, phoneE164 }) => ({ userId: id, phoneE164 })) }));
  configuration.livekitQaPairOwnerBindingsFile = bindingFile;
  await expect(qaRtcPairAllowed(typedDb(), caller, receiver, now)).resolves.toBe(true);
  await expect(qaRtcPairAllowed(typedDb(), receiver, caller, now)).resolves.toBe(true);
  await expect(qaRtcPairAllowed(typedDb([accounts[0], { ...accounts[1], acceptedPrivacyAt: null }]), caller, receiver, now)).resolves.toBe(false);
  configuration.livekitQaPairOwnerBindingsFile = null;
  await expect(qaRtcPairAllowed(typedDb(), caller, receiver, now)).resolves.toBe(false);
});

it("fails closed for malformed, missing, overbroad or mismatched RTC-only proofs even with valid legacy OTP bindings", async () => {
  const bindingFile = join(directory, "rtc-only.json");
  configuration.livekitQaPairOwnerBindingsFile = bindingFile;
  const records = accounts.map(({ id, phoneE164 }) => ({ userId: id, phoneE164 }));
  await expect(qaRtcPairAllowed(typedDb(), caller, receiver, now)).resolves.toBe(false);
  for (const invalid of [
    { scope: "OTP", accounts: records },
    { scope: "QA_RTC_PAIR_ONLY", accounts: [records[0]] },
    { scope: "QA_RTC_PAIR_ONLY", accounts: [...records, records[0]] },
    { scope: "QA_RTC_PAIR_ONLY", accounts: [records[0], { ...records[1], userId: outsider }] },
    { scope: "QA_RTC_PAIR_ONLY", accounts: [records[0], { ...records[1], phoneE164: records[0]!.phoneE164 }] },
    { scope: "QA_RTC_PAIR_ONLY", accounts: [records[0], { ...records[1], phoneE164: QA_OTP_ADMIN_TARGETS[2].phoneE164 }] },
    { scope: "QA_RTC_PAIR_ONLY", accounts: [records[0], { ...records[1], code: "forbidden" }] },
  ]) {
    await writeFile(bindingFile, JSON.stringify(invalid));
    await expect(qaRtcPairAllowed(typedDb(), caller, receiver, now)).resolves.toBe(false);
  }
  configuration.livekitQaPairOwnerBindingsFile = "relative.json";
  await expect(qaRtcPairAllowed(typedDb(), caller, receiver, now)).resolves.toBe(false);
});

it("permits an isolated internal control origin without changing client signaling URL", () => {
  configuration.livekitControlUrl = "http://uokay-rtc-pair:7880";
  expect(() => assertDevelopmentOnlyConfiguration()).not.toThrow();
  expect(configuration.livekitUrl).toBe("wss://rtc.example.test");
});

it.each(["https://public.example.test", "http://uokay-rtc-pair:7880/twirp", "http://user:uokay-rtc-pair@uokay-rtc-pair:7880", "http://uokay-rtc-pair:7880/?x=1"])("rejects invalid control origin %s", (url) => {
  configuration.livekitControlUrl = url;
  expect(() => assertDevelopmentOnlyConfiguration()).toThrow("LIVEKIT_CONTROL_URL");
});

it("rejects the internal control override when the pair gate is disabled", () => {
  configuration.livekitControlUrl = "http://uokay-rtc-pair:7880";
  configuration.livekitQaPairEnabled = false;
  expect(() => assertDevelopmentOnlyConfiguration()).toThrow("LIVEKIT_CONTROL_URL");
});