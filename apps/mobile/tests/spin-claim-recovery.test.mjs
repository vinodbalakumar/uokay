import assert from "node:assert/strict";
import test from "node:test";
import { executeRecoverableSpinClaim, readPendingSpinClaimKey, spinClaimStorageKey } from "../src/spin-claim-recovery.ts";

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
  assert.equal(await readPendingSpinClaimKey(store, userId), null, "confirmed result retires the key before being returned");
});

test("a repeated status recovery cannot replay a confirmed key", async () => {
  const store = memoryStore();
  let calls = 0;
  const first = await executeRecoverableSpinClaim(store, "user-a", null, () => "a-key", async (key) => ({ key, claim: ++calls }));
  const second = await executeRecoverableSpinClaim(store, "user-a", null, () => "b-key", async (key) => ({ key, claim: ++calls }));
  assert.deepEqual(first.result, { key: "a-key", claim: 1 });
  assert.deepEqual(second.result, { key: "b-key", claim: 2 });
  assert.equal(calls, 2);
  assert.equal(await readPendingSpinClaimKey(store, "user-a"), null);
});

test("does not retire a key when claim fails", async () => {
  const store = memoryStore();
  await assert.rejects(() => executeRecoverableSpinClaim(store, "user-a", null, () => "a-key", async () => { throw new Error("offline"); }), /offline/);
  assert.equal(await readPendingSpinClaimKey(store, "user-a"), "a-key");
});

test("confirmed claim with failed key deletion is reported as storage failure", async () => {
  const store = memoryStore();
  store.deleteItemAsync = async () => { throw new Error("secure storage unavailable"); };
  await assert.rejects(() => executeRecoverableSpinClaim(store, "user-a", null, () => "a-key", async () => "confirmed"), (error) => error.code === "SPIN_CLAIM_STORAGE_ERROR" && error.operation === "delete");
});

test("secure storage keys use characters supported by Expo SecureStore", () => {
  assert.match(spinClaimStorageKey("d5192b92-d6d8-4f1b-a693-1fc13bb8b5a7"), /^[A-Za-z0-9._-]+$/);
});

test("known server rejection retires only the rejected entitlement; ambiguous responses retain the exact key", async () => {
  const store = memoryStore();
  for (const code of ["SPIN_COOLDOWN", "SPIN_AD_GRANT_UNAVAILABLE"]) {
    await assert.rejects(executeRecoverableSpinClaim(store,"a",null,()=>"old",async()=>{throw {code,statusCode:409}}), e=>e.code===code);
    assert.equal(await readPendingSpinClaimKey(store,"a"),null);
  }
  await assert.rejects(executeRecoverableSpinClaim(store,"a",null,()=>"ambiguous",async()=>{throw {code:"SPIN_COOLDOWN",statusCode:503}}));
  assert.equal(await readPendingSpinClaimKey(store,"a"),"ambiguous");
  await executeRecoverableSpinClaim(store,"a","new-key",()=>"other",async key=>{assert.equal(key,"ambiguous");return {claim:"same"}});
  assert.equal(await readPendingSpinClaimKey(store,"a"),null);
});
