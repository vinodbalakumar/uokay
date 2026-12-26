import { generateKeyPairSync } from "node:crypto";
import { jest } from "@jest/globals";
import { DirectNativePushProvider } from "./native-push.providers.js";
import { InvalidNativePushTokenError } from "./native-push.service.js";

const fcmConfig = { projectId: "uokay-test-project", clientEmail: "push-test@example.invalid", privateKey: generateKeyPairSync("rsa", { modulusLength: 2048 }).privateKey.export({ type: "pkcs8", format: "pem" }).toString() };
const { privateKey: apnsPrivateKey } = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
const apnsConfig = { teamId: "TEAMTEST1", keyId: "KEYTEST01", topic: "com.uokay.app", privateKey: apnsPrivateKey.export({ type: "pkcs8", format: "pem" }).toString() };

describe("DirectNativePushProvider", () => {
  it("uses the FCM HTTP v1 OAuth and send endpoints with a generic event payload", async () => {
    const request = jest.fn<typeof fetch>()
      .mockResolvedValueOnce(new Response(JSON.stringify({ access_token: "synthetic-oauth-access-token", expires_in: 3600 }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ name: "projects/uokay-test-project/messages/1" }), { status: 200 }));
    const provider = new DirectNativePushProvider({ fcm: fcmConfig, request });
    expect(provider.supports("FCM", "DEVELOPMENT")).toBe(true);
    expect(provider.supports("APNS", "DEVELOPMENT")).toBe(false);
    await expect(provider.send({ provider: "FCM", environment: "DEVELOPMENT", token: `fcm-${"a".repeat(48)}`, event: "FAVOURITE_AVAILABLE", payload: { route: "favourites" }, idempotencyKey: "synthetic-event" })).resolves.toBeUndefined();
    expect(request).toHaveBeenCalledTimes(2);
    expect(request.mock.calls[0]?.[1]?.signal).toBeInstanceOf(AbortSignal);
    expect(request.mock.calls[0]?.[1]?.signal?.aborted).toBe(false);
    const sendRequest = request.mock.calls[1]?.[1];
    expect(sendRequest?.headers).toMatchObject({ authorization: "Bearer synthetic-oauth-access-token" });
    const sent = JSON.parse(String(sendRequest?.body)) as { message: { notification: { body: string }; data: Record<string, string>; android: { ttl: string; collapse_key: string } } };
    expect(sent.message.notification.body).toBe("Someone you favourited is back online.");
    expect(sent.message.data).toEqual({ event: "FAVOURITE_AVAILABLE", route: "favourites" });
    expect(sent.message.android.ttl).toBe("3600s");
    expect(sent.message.android.collapse_key).toHaveLength(32);
  });

  it("fails closed if the bounded OAuth request aborts, without sending a notification", async()=>{
    const request=jest.fn<typeof fetch>().mockImplementationOnce(async(_url,init)=>{
      expect(init?.signal).toBeInstanceOf(AbortSignal);
      throw new DOMException("Aborted","AbortError");
    });
    const provider=new DirectNativePushProvider({fcm:fcmConfig,request});
    await expect(provider.send({provider:"FCM",environment:"DEVELOPMENT",token:"mock-token",event:"INCOMING_CALL",payload:{route:"call"},idempotencyKey:"aborted"})).rejects.toMatchObject({name:"AbortError"});
    expect(request).toHaveBeenCalledTimes(1);
  });

  it("retries FCM throttling with bounded delay and then succeeds", async () => {
    const request = jest.fn<typeof fetch>()
      .mockResolvedValueOnce(new Response(JSON.stringify({ access_token: "synthetic-oauth-access-token", expires_in: 3600 }), { status: 200 }))
      .mockResolvedValueOnce(new Response("", { status: 429, headers: { "retry-after": "1" } }))
      .mockResolvedValueOnce(new Response("{}", { status: 200 }));
    const sleep = jest.fn(async () => undefined);
    const provider = new DirectNativePushProvider({ fcm: fcmConfig, request, sleep, maxAttempts: 3 });
    await expect(provider.send({ provider: "FCM", environment: "DEVELOPMENT", token: `fcm-${"b".repeat(48)}`, event: "SESSION_REPLACED", payload: { route: "login" }, idempotencyKey: "synthetic-retry" })).resolves.toBeUndefined();
    expect(request).toHaveBeenCalledTimes(3);
    expect(sleep).toHaveBeenCalledWith(1000);
  });

  it("classifies FCM unregistered responses for database revocation", async () => {
    const request = jest.fn<typeof fetch>()
      .mockResolvedValueOnce(new Response(JSON.stringify({ access_token: "synthetic-oauth-access-token", expires_in: 3600 }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: { status: "NOT_FOUND", details: [{ errorCode: "UNREGISTERED" }] } }), { status: 404 }));
    const provider = new DirectNativePushProvider({ fcm: fcmConfig, request });
    await expect(provider.send({ provider: "FCM", environment: "DEVELOPMENT", token: `fcm-${"c".repeat(48)}`, event: "INCOMING_CALL", payload: { route: "call", callId: "11111111-1111-4111-8111-111111111111" }, idempotencyKey: "synthetic-invalid-token" })).rejects.toBeInstanceOf(InvalidNativePushTokenError);
  });

  it("uses the APNs environment host selection and a generic alert without calling the network in tests", async () => {
    const requestApns = jest.fn(async (_input: { environment: "DEVELOPMENT" | "PRODUCTION"; token: string; authorization: string; topic: string; expiration: number; collapseId: string; payload: string }) => ({ status: 200, body: "{}" }));
    const provider = new DirectNativePushProvider({ apns: apnsConfig, requestApns, now: () => 1_800_000_000_000 });
    expect(provider.supports("APNS", "PRODUCTION")).toBe(true);
    await expect(provider.send({ provider: "APNS", environment: "DEVELOPMENT", token: "a".repeat(64), event: "SESSION_REPLACED", payload: { route: "login" }, idempotencyKey: "synthetic-apns" })).resolves.toBeUndefined();
    const sent = requestApns.mock.calls[0]?.[0] as { environment: string; authorization: string; topic: string; expiration: number; collapseId: string; payload: string };
    expect(sent.environment).toBe("DEVELOPMENT");
    expect(sent.authorization).toMatch(/^bearer [A-Za-z0-9_.-]+$/);
    expect(sent.topic).toBe("com.uokay.app");
    expect(sent.expiration).toBe(1_800_000_900);
    expect(sent.collapseId).toHaveLength(32);
    expect(JSON.parse(sent.payload)).toMatchObject({ aps: { alert: { title: "UOkay security update" } }, route: "login" });
  });

  it("caps APNs expiry at the ring deadline and refuses stale retries", async () => {
    let now = 1_800_000_000_000;
    const requestApns = jest.fn(async (_input: { expiration: number }) => ({ status: 429, body: "", retryAfter: "2" }));
    const provider = new DirectNativePushProvider({ apns: apnsConfig, requestApns, now: () => now, sleep: async () => { now += 2000; } });
    await expect(provider.send({ provider: "APNS", environment: "DEVELOPMENT", token: "a".repeat(64), event: "INCOMING_CALL", payload: { route: "call", callId: "11111111-1111-4111-8111-111111111111" }, idempotencyKey: "deadline", expiresAt: new Date(now + 1500) })).rejects.toThrow("Push delivery expired.");
    expect(requestApns).toHaveBeenCalledTimes(1);
    expect(requestApns.mock.calls[0]?.[0].expiration).toBe(1_800_000_001);
  });

  it("rejects incomplete provider configuration without making a request", async () => {
    const request = jest.fn<typeof fetch>();
    const provider = new DirectNativePushProvider({ fcm: { projectId: "uokay-test-project", clientEmail: "", privateKey: "" }, request });
    expect(provider.supports("FCM", "PRODUCTION")).toBe(false);
    expect(request).not.toHaveBeenCalled();
  });
});
