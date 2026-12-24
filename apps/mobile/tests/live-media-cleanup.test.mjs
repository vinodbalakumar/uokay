import test from "node:test";
import assert from "node:assert/strict";
import { createLiveMediaCleanup } from "../src/live-media-cleanup.ts";

test("media cleanup disconnects LiveKit before stopping the native audio session", async () => {
  const calls = [];
  const cleanup = createLiveMediaCleanup(
    { disconnect: () => { calls.push("disconnect"); } },
    () => { calls.push("stop-audio"); },
  );

  await cleanup();

  assert.deepEqual(calls, ["disconnect", "stop-audio"]);
});

test("media cleanup is idempotent and still stops audio if disconnect fails", async () => {
  const calls = [];
  const cleanup = createLiveMediaCleanup(
    { disconnect: async () => { calls.push("disconnect"); throw new Error("already disconnected"); } },
    async () => { calls.push("stop-audio"); },
  );

  await Promise.all([cleanup(), cleanup()]);
  await cleanup();

  assert.deepEqual(calls, ["disconnect", "stop-audio"]);
});

test("media cleanup absorbs native stop errors after attempting both releases", async () => {
  const calls = [];
  const cleanup = createLiveMediaCleanup(
    { disconnect: () => { calls.push("disconnect"); } },
    () => { calls.push("stop-audio"); throw new Error("native session unavailable"); },
  );

  await assert.doesNotReject(cleanup());
  assert.deepEqual(calls, ["disconnect", "stop-audio"]);
});

test("retry requests fresh call credentials only after the old room cleanup", async () => {
  const { readFile } = await import("node:fs/promises");
  const component = await readFile(new URL("../src/LiveMediaCall.native.tsx", import.meta.url), "utf8");
  assert.match(component, /getCallMediaToken\(sessionRef\.current, callId\)/);
  assert.match(component, /\[session\.user\.id, callId, isExpoGo, credentialAttempt\]/);
  assert.match(component, /onRetry=\{\(\) => \{\s*setCredentials\(null\);\s*setError\(""\);\s*setCredentialAttempt\(value => value \+ 1\)/);
  assert.match(component, /mediaLifecycle\.cleanup\(\)\.finally\(onRetry\)/);
});
