import assert from "node:assert/strict";
import test from "node:test";
import { createInstallationRefresh } from "../src/installation-identity-core.ts";

const a = "11111111-1111-4111-8111-111111111111";
const b = "22222222-2222-4222-8222-222222222222";
const before = { platform:"android", osDisplay:"10" };
const after = { platform:"android", osDisplay:"11" };
function store() {
  const values = new Map();
  return { values, read: async key => values.get(key) ?? null, write: async (key,value) => { values.set(key,value); } };
}
test("concurrent startup creates one local ID and OS updates only replace metadata", async () => {
  const s = store();
  let generates = 0;
  const refresh = createInstallationRefresh(s, () => { generates++; return a; });
  const both = await Promise.all([refresh(before), refresh(after)]);
  assert.equal(generates,1);
  assert.equal(both[0].installationId,a);
  assert.equal(both[1].installationId,a);
  assert.equal(s.values.get("identity"),a);
  assert.deepEqual(JSON.parse(s.values.get("metadata")),after);
});
test("fresh installation storage has a separate identity", async () => {
  assert.equal((await createInstallationRefresh(store(), () => a)(before)).installationId,a);
  assert.equal((await createInstallationRefresh(store(), () => b)(before)).installationId,b);
});
test("metadata failure does not rotate the persisted identity, and retries remain possible", async () => {
  const s=store();
  const write=s.write;
  let fail=true;
  s.write=async (key,value) => { if (key==="metadata" && fail) throw new Error("offline"); await write(key,value); };
  const refresh=createInstallationRefresh(s,()=>a);
  await assert.rejects(refresh(before),/offline/);
  fail=false;
  assert.equal((await refresh(after)).installationId,a);
});
