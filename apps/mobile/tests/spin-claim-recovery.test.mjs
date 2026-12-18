import assert from "node:assert/strict";
import test from "node:test";
import { clearPendingSpinClaim, executeRecoverableSpinClaim, readPendingSpinClaimKey, spinClaimStorageKey } from "../src/spin-claim-recovery.ts";

function memoryStore() {
  const values = new Map();
  return {
    values,
    async getItemAsync(key) { return values.get(key) ?? null; },
    async setItemAsync(key, value) { values.set(key, value); },
    async deleteItemAsync(key) { values.delete(key); },
  };
}

test("persists a pending key before the claim request and reuses it after a failed request", async () => {
  const store = memoryStore();
  const userId = "user-a";
  const storageKey = spinClaimStorageKey(userId);
  const claim = async (key) => {
    assert.equal(store.values.get(storageKey), key);
    throw new Error("network disconnected");
  };

  await assert.rejects(() => executeRecoverableSpinClaim(store, userId, null, () => "claim-key-1", claim), /network disconnected/);
  assert.equal(await readPendingSpinClaimKey(store, userId), "claim-key-1");

  const retried = await executeRecoverableSpinClaim(store, userId, null, () => assert.fail("must reuse the saved key"), async (key) => ({ key, id: "claim-1" }));
  assert.deepEqual(retried, { idempotencyKey: "claim-key-1", result: { key: "claim-key-1", id: "claim-1" } });
});

test("pending keys are scoped per account and can be cleared after animation", async () => {
  const store = memoryStore();
  await executeRecoverableSpinClaim(store, "user-a", null, () => "a-key", async () => "result");
  await executeRecoverableSpinClaim(store, "user-b", null, () => "b-key", async () => "result");

  await clearPendingSpinClaim(store, "user-a");
  assert.equal(await readPendingSpinClaimKey(store, "user-a"), null);
  assert.equal(await readPendingSpinClaimKey(store, "user-b"), "b-key");
});

test("secure storage keys use characters supported by Expo SecureStore", () => {
  assert.match(spinClaimStorageKey("d5192b92-d6d8-4f1b-a693-1fc13bb8b5a7"), /^[A-Za-z0-9._-]+$/);
});
