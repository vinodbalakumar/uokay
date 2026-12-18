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
