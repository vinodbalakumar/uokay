import assert from "node:assert/strict";
import test from "node:test";
import { callHangupAction, stopMediaBeforeCallSignal, withCallSignalDeadline } from "../src/call-hangup.ts";

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}

test("cancel pending and outgoing ringing calls, and end incoming ringing and active calls", () => {
  assert.equal(callHangupAction("QUEUED", "OUTGOING"), "cancel");
  assert.equal(callHangupAction("RINGING", "OUTGOING"), "cancel");
  assert.equal(callHangupAction("RINGING", "INCOMING"), "end");
  assert.equal(callHangupAction("ACTIVE", "INCOMING"), "end");
});

test("stops local media before a server hangup that stays pending", async () => {
  const api = deferred();
  const calls = [];
  const operation = stopMediaBeforeCallSignal({
    stopLocalMedia: () => { calls.push("local media stopped"); },
    signal: () => { calls.push("server request started"); return api.promise; },
    isCurrent: () => true,
    onEnded: () => calls.push("ended"),
    onFailure: () => calls.push("failed"),
  });

  await Promise.resolve();
  await Promise.resolve();
  assert.deepEqual(calls, ["local media stopped", "server request started"]);
  api.resolve({ status: "ENDED" });
  await operation;
  assert.deepEqual(calls, ["local media stopped", "server request started", "ended"]);
});

test("preserves local stop when the server rejects and reports a retryable signaling failure", async () => {
  const calls = [];
  await stopMediaBeforeCallSignal({
    stopLocalMedia: () => { calls.push("local media stopped"); },
    signal: async () => { calls.push("server request started"); throw new Error("offline"); },
    isCurrent: () => true,
    onEnded: () => calls.push("ended"),
    onFailure: error => calls.push(`failed:${error.message}`),
  });
  assert.deepEqual(calls, ["local media stopped", "server request started", "failed:offline"]);
});

test("still attempts server hangup if native media cleanup rejects", async () => {
  const calls = [];
  await stopMediaBeforeCallSignal({
    stopLocalMedia: async () => { calls.push("local cleanup attempted"); throw new Error("native cleanup failed"); },
    signal: async () => { calls.push("server hangup attempted"); return { status: "ENDED" }; },
    isCurrent: () => true,
    onEnded: () => calls.push("ended"),
    onFailure: () => calls.push("failed"),
  });
  assert.deepEqual(calls, ["local cleanup attempted", "server hangup attempted", "ended"]);
});

test("ignores a late API response after the call/session generation changes", async () => {
  const api = deferred();
  let current = true;
  const calls = [];
  const operation = stopMediaBeforeCallSignal({
    stopLocalMedia: () => { calls.push("local media stopped"); },
    signal: () => api.promise,
    isCurrent: () => current,
    onEnded: () => calls.push("stale response applied"),
    onFailure: () => calls.push("stale failure applied"),
  });
  await Promise.resolve();
  await Promise.resolve();
  current = false;
  api.resolve({ status: "ENDED" });
  await operation;
  assert.deepEqual(calls, ["local media stopped"]);
});

test("hangup prevents a later call poll from mounting local media again", async () => {
  const { readFile } = await import("node:fs/promises");
  const app = await readFile(new URL("../App.tsx", import.meta.url), "utf8");
  const media = await readFile(new URL("../src/LiveMediaCall.native.tsx", import.meta.url), "utf8");
  assert.match(app, /userEndedCallIdRef\.current === call\.id/);
  assert.match(app, /setLocalMediaStoppedCallId\(endingCall\.id\)/);
  assert.match(app, /localMediaStoppedCallId !== call\.id/);
  assert.match(app, /stopMediaBeforeCallSignal\(/);
  assert.match(media, /registerLocalStop\(mediaLifecycle\.cleanup\)/);
});

test("pending cancellation deadline releases UI for idempotent retry", async () => {
  const late = deferred();
  await assert.rejects(withCallSignalDeadline(() => late.promise, 5), /timed out/);
  late.resolve({status:"CANCELLED"});
  assert.deepEqual(await withCallSignalDeadline(async()=>({status:"CANCELLED"}),50),{status:"CANCELLED"});
});
test("ringing cancel skips stale media cleanup and terminal states stop peer ring", async () => {
  const {readFile} = await import("node:fs/promises");
  const app = await readFile(new URL("../App.tsx",import.meta.url),"utf8");
  assert.match(app,/endingCall.status === "ACTIVE" \? callMediaStopRef.current : null/);
  assert.match(app,/withCallSignalDeadline\(\(\) => cancelCall/);
  assert.match(app,/\["ENDED", "CANCELLED", "DECLINED", "MISSED", "FAILED"\]\.includes\(latest.status\)/);
  assert.match(app,/testID="call-cancel"[^\n]*disabled=\{endingCallId === call.id\}/);
});

test("terminal MISSED cannot display accepted status or offer Cancel",async()=>{
 const {readFile}=await import("node:fs/promises");
 const app=await readFile(new URL("../App.tsx",import.meta.url),"utf8");
 assert.match(app,/call.status === "MISSED" \? "Call missed"/);
 assert.match(app,/isCallEngaged \? <Pressable testID="call-cancel"/);
 assert.match(app,/!isCallEngaged \|\| unavailableLegacyCall \? <Text[^>]*>\{unavailableLegacyCall \? "Unavailable" : "Call closed"\}/);
});
