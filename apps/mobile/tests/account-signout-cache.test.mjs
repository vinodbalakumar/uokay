import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { createSessionGeneration, createSingleFlight, handleRefreshFailure } from "../src/session-generation.ts";

test("A to sign out to B fences late A results from repopulating account state", async () => {
  const gate = createSessionGeneration();
  let privateState = null;
  const oldGeneration = gate.capture();
  let finishOldRequest;
  const oldRequest = new Promise(resolve => { finishOldRequest = resolve; });
  const commit = async (generation, result) => {
    const value = await result;
    if (gate.isCurrent(generation)) privateState = value;
  };
  const oldCommit = commit(oldGeneration, oldRequest);

  gate.end();
  privateState = null;
  const generationB = gate.capture();
  await commit(generationB, Promise.resolve("B private data"));
  finishOldRequest("A private data");
  await oldCommit;

  assert.equal(privateState, "B private data");
  assert.equal(gate.isCurrent(oldGeneration), false);
});

test("sign out remounts account UI and removes only that account's pending spin key", () => {
  const app = readFileSync(new URL("../App.tsx", import.meta.url), "utf8");
  const api = readFileSync(new URL("../src/services/api.ts", import.meta.url), "utf8");
  assert.match(app, /<AppRuntime key=\{accountView\}/);
  assert.match(app, /clearPendingSpinClaim\(SecureStore, userId\)/);
  assert.match(app, /subscribeSessionInvalidated/);
  assert.match(api, /sessionGeneration\.end\(\)/);
  assert.match(api, /sessionGeneration\.isCurrent\(generation\)/);
  assert.match(api, /handleRefreshFailure\(sessionGeneration, generation, error/);
  assert.match(api, /export async function revalidateSession\(\)/);
  assert.match(app, /if \(foreground\) \{[\s\S]*revalidateSession\(\)/);
  assert.match(api, /preserveReplacementNotice: error\.code === "SESSION_REPLACED"/);
  assert.match(api, /onSessionReplaced:[\s\S]*notifySessionInvalidated\(\)/);
});

test("a live SESSION_REPLACED response delivers its notice before invalidation ends the generation", async () => {
  const gate = createSessionGeneration();
  const revokedGeneration = gate.capture();
  const events = [];
  await handleRefreshFailure(gate, revokedGeneration, { statusCode: 401, code: "SESSION_REPLACED" }, {
    onSessionReplaced: () => { events.push("notice"); },
    onUnauthorized: () => { events.push("clear-session"); gate.end(); },
  });
  assert.deepEqual(events, ["notice", "clear-session"]);
  assert.equal(gate.isCurrent(revokedGeneration), false);

  const lateEvents = [];
  await handleRefreshFailure(gate, revokedGeneration, { statusCode: 401, code: "SESSION_REPLACED" }, {
    onSessionReplaced: () => { lateEvents.push("notice"); },
    onUnauthorized: () => { lateEvents.push("clear-session"); },
  });
  assert.deepEqual(lateEvents, []);
});

test("transient refresh failures preserve the signed-in generation for a later retry", async () => {
  for (const error of [
    { statusCode: 0, code: "NETWORK_UNAVAILABLE" },
    { statusCode: 503, code: "SERVICE_UNAVAILABLE" },
  ]) {
    const gate = createSessionGeneration();
    const generation = gate.capture();
    let cleared = false;
    await handleRefreshFailure(gate, generation, error, {
      onSessionReplaced: () => {},
      onUnauthorized: () => { cleared = true; gate.end(); },
    });
    assert.equal(gate.isCurrent(generation), true);
    assert.equal(cleared, false);
  }
});

test("an invalid or expired refresh response ends the current generation", async () => {
  const gate = createSessionGeneration();
  const generation = gate.capture();
  await handleRefreshFailure(gate, generation, { statusCode: 401, code: "REFRESH_INVALID" }, {
    onSessionReplaced: () => {},
    onUnauthorized: () => gate.end(),
  });
  assert.equal(gate.isCurrent(generation), false);
});

test("concurrent expired-access requests share one rotating refresh operation", async () => {
  const singleFlight = createSingleFlight();
  let operations = 0;
  let finish;
  const refresh = () => singleFlight.run(() => {
    operations += 1;
    return new Promise(resolve => { finish = resolve; });
  });
  const first = refresh();
  const second = refresh();
  await Promise.resolve();
  assert.equal(operations, 1);
  finish("rotated-session");
  assert.deepEqual(await Promise.all([first, second]), ["rotated-session", "rotated-session"]);
  assert.equal(await singleFlight.run(async () => "later-refresh"), "later-refresh");
});
