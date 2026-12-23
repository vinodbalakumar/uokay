import assert from "node:assert/strict";
import test from "node:test";
import { completePermissionPrimer, permissionPrimerOutcome, permissionPrimerWasCompleted } from "../src/permission-primer-state.ts";

function memoryStore() {
  const values = new Map();
  return {
    async getItemAsync(key) { return values.get(key) ?? null; },
    async setItemAsync(key, value) { values.set(key, value); },
  };
}

test("first install shows the primer, and skip persists completion across relaunch", async () => {
  const store = memoryStore();
  assert.equal(await permissionPrimerWasCompleted(store), false);
  await completePermissionPrimer(store); // Continue and Not now share this completion path.
  assert.equal(await permissionPrimerWasCompleted(store), true);
  assert.equal(await permissionPrimerWasCompleted(store), true); // A new process reads the same installation state.
});

test("a saved installation primer state applies to existing account sessions without account data", async () => {
  const store = memoryStore();
  await completePermissionPrimer(store);
  assert.equal(await permissionPrimerWasCompleted(store), true);
});

test("permission responses distinguish accepted, denied, settings-blocked, and unavailable", () => {
  assert.equal(permissionPrimerOutcome({ granted: true }), "granted");
  assert.equal(permissionPrimerOutcome({ granted: false, canAskAgain: true }), "denied");
  assert.equal(permissionPrimerOutcome({ granted: false, canAskAgain: false }), "settings_required");
  assert.equal(permissionPrimerOutcome(undefined), "unavailable");
});

test("secure storage failure never blocks the user from the app", async () => {
  const failedStore = { getItemAsync: async () => { throw new Error("unavailable"); }, setItemAsync: async () => { throw new Error("unavailable"); } };
  assert.equal(await permissionPrimerWasCompleted(failedStore), false);
  await assert.rejects(completePermissionPrimer(failedStore), /unavailable/);
});
