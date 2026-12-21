import assert from "node:assert/strict";
import test from "node:test";
import { SESSION_REPLACED_MESSAGE, sessionSwitchPrompt } from "../src/session-switch-copy.ts";

test("uses platform-specific new-device confirmation wording", () => {
  assert.deepEqual(sessionSwitchPrompt("ios"), {
    title: "Switch to this iPhone?",
    message: "This will sign you out on your other device.",
  });
  assert.deepEqual(sessionSwitchPrompt("android"), {
    title: "Switch to this Android device?",
    message: "This will sign you out on your other device.",
  });
});

test("uses generic old-device wording and the approved signed-out message", () => {
  assert.match(sessionSwitchPrompt("unknown").message, /other device/);
  assert.equal(SESSION_REPLACED_MESSAGE, "Your UOkay account was signed in on another device. You’ve been signed out here.");
});
