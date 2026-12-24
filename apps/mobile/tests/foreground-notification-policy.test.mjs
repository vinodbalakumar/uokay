import test from "node:test";
import assert from "node:assert/strict";
import { createForegroundNotificationHandler, QUIET_FOREGROUND_BEHAVIOR } from "../src/foreground-notification-policy.ts";
const state = { userId: "qa-only", favouriteAlertsEnabled: true };
const goodContent = { title: "A favourite is available", body: "Someone you favourited is back online.", data: { event: "FAVOURITE_AVAILABLE", route: "favourites" } };
const item = (identifier = "local-mock", patch = {}, trigger = { type: "push" }) => ({ request: { identifier, trigger, content: { ...goodContent, ...patch } } });
const allow = { shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false };

test("only generic opted-in favourite push presents silently once", async () => {
  const handler = createForegroundNotificationHandler(() => state, async () => ({ granted: true }));
  assert.deepEqual(await handler(item()), allow);
  assert.deepEqual(await handler(item()), QUIET_FOREGROUND_BEHAVIOR);
  assert.deepEqual(await handler(item("next")), allow);
});
test("fail closed without session or preference before even reading permission", async () => {
  for (const current of [{ userId: null, favouriteAlertsEnabled: true }, { ...state, favouriteAlertsEnabled: false }]) {
    const handler = createForegroundNotificationHandler(() => current, async () => { assert.fail("unexpected permission lookup"); });
    assert.deepEqual(await handler(item()), QUIET_FOREGROUND_BEHAVIOR);
  }
});
test("permission denied, unavailable or slow cannot show alerts", async () => {
  for (const read of [async () => ({ granted: false }), async () => { throw Error("unavailable"); }, () => new Promise(() => {})]) {
    const handler = createForegroundNotificationHandler(() => state, read, { timeoutMs: 5 });
    assert.deepEqual(await handler(item()), QUIET_FOREGROUND_BEHAVIOR);
  }
});
test("rejects unexpected content, route, event, media, and local synthetic notification", async () => {
  const handler = createForegroundNotificationHandler(() => state, async () => { assert.fail("unsafe payload must not read permission"); });
  for (const patch of [{ title: "Unexpected private title" }, { body: "private chat" }, { subtitle: "private" }, { image: "https://example.invalid/image" }, { attachments: [{}] }, { categoryIdentifier: "other" }, { interruptionLevel: "critical" }, { data: { ...goodContent.data, name: "private" } }, { data: { event: "INCOMING_CALL", route: "favourites" } }, { data: { event: "FAVOURITE_AVAILABLE", route: "other" } }]) {
    assert.deepEqual(await handler(item("unknown", patch)), QUIET_FOREGROUND_BEHAVIOR);
  }
  assert.deepEqual(await handler(item("local", {}, null)), QUIET_FOREGROUND_BEHAVIOR);
  assert.deepEqual(await handler(item("")), QUIET_FOREGROUND_BEHAVIOR);
});
test("permission completion after sign-out or account switch cannot surface a notification", async () => {
  let active = state;
  const handler = createForegroundNotificationHandler(() => active, async () => { active = { ...state, userId: "another-mock" }; return { granted: true }; });
  assert.deepEqual(await handler(item()), QUIET_FOREGROUND_BEHAVIOR);
});
test("honors iOS independent alert and Notification Center setting without sound or badge", async () => {
  const handler = createForegroundNotificationHandler(() => state, async () => ({ granted: true, ios: { allowsAlert: false, allowsDisplayInNotificationCenter: true } }));
  assert.deepEqual(await handler(item()), { ...allow, shouldShowBanner: false });
  const disabled = createForegroundNotificationHandler(() => state, async () => ({ granted: true, ios: { allowsAlert: false, allowsDisplayInNotificationCenter: false } }));
  assert.deepEqual(await disabled(item()), QUIET_FOREGROUND_BEHAVIOR);
});
test("concurrent repeated identifier is presented no more than once", async () => {
  const handler = createForegroundNotificationHandler(() => state, async () => ({ granted: true }));
  const results = await Promise.all([handler(item()), handler(item())]);
  assert.equal(results.filter(r => r.shouldShowBanner).length, 1);
});

test("Expo iOS direct APNs normalizes exact raw trigger payload, not absent content.data", async () => {
  const { opensFavouriteNotification } = await import("../src/foreground-notification-policy.ts");
  const handler = createForegroundNotificationHandler(() => state, async () => ({ granted: true }));
  const payload = { aps: { alert: { title: goodContent.title, body: goodContent.body }, sound: "default" }, ...goodContent.data };
  const remote = item("apns-mock", { data: undefined }, { type: "push", payload });
  assert.deepEqual(await handler(remote), allow);
  assert.equal(opensFavouriteNotification(remote), true);
  const unsafe = item("private-apns", { data: undefined }, { type: "push", payload: { ...payload, privateName: "hidden" } });
  assert.deepEqual(await handler(unsafe), QUIET_FOREGROUND_BEHAVIOR);
  assert.equal(opensFavouriteNotification(unsafe), false);
  const critical = item("critical-apns", { data: undefined }, { type: "push", payload: { ...payload, aps: { ...payload.aps, badge: 42 } } });
  assert.deepEqual(await handler(critical), QUIET_FOREGROUND_BEHAVIOR);
  assert.equal(opensFavouriteNotification(item("fcm", { data: { ...goodContent.data, "google.sent_time": "123" } })), true);
  assert.equal(opensFavouriteNotification(item("local", {}, null)), false);
});
