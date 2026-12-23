import test from "node:test";
import assert from "node:assert/strict";
import { nativeNotificationPermissionDecision } from "../src/native-notification-permission.ts";

test("uses an already granted permission without showing the system prompt", () => {
  assert.equal(nativeNotificationPermissionDecision({ granted: true, canAskAgain: true, promptedOnThisInstall: false }), "ready");
});

test("requests permission once after the user enabled favourite alerts", () => {
  assert.equal(nativeNotificationPermissionDecision({ granted: false, canAskAgain: true, promptedOnThisInstall: false }), "request");
});

test("does not repeat a denied or permanently blocked permission prompt", () => {
  assert.equal(nativeNotificationPermissionDecision({ granted: false, canAskAgain: true, promptedOnThisInstall: true }), "blocked");
  assert.equal(nativeNotificationPermissionDecision({ granted: false, canAskAgain: false, promptedOnThisInstall: false }), "blocked");
});
