import assert from "node:assert/strict";
import test from "node:test";
import { installationSessionDecision } from "../src/session-install-binding.ts";

test("a session remains restorable on its installation across ordinary relaunches", () => {
  assert.equal(installationSessionDecision("install-a", "install-a"), "restore");
});

test("a new app-container installation does not restore iOS Keychain session tokens", () => {
  assert.equal(installationSessionDecision("install-a", "install-b"), "clear");
});

test("a pre-binding session is bound to the current install during its first compatible restore", () => {
  assert.equal(installationSessionDecision(null, "install-b"), "bind-current-install");
});
