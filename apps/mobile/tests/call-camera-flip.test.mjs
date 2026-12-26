import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { countCameraInputs, currentCameraFacing, flipPublishedCamera } from "../src/call-camera-flip.ts";

function fixture() {
  let allowed = true, facing = "user"; const changes = []; let pauses = 0;
  const track = { kind: "video", readyState: "live", enabled: true, remote: false,
    getSettings: () => ({ facingMode: facing }),
    getConstraints: () => ({ width: 640, height: 360, frameRate: 20, deviceId: "old-camera", groupId: "old-group" }),
    applyConstraints: async constraints => { changes.push(constraints); facing = constraints.facingMode; }
  };
  return { track, changes, allowed: () => allowed, disable: () => { allowed = false; }, pause: async () => { pauses++; }, pauses: () => pauses };
}
test("switches front/back on the current native track, awaits real constraint readback and preserves capture size", async () => {
  const f = fixture();
  assert.equal(await flipPublishedCamera(f.track, f.allowed, f.pause), "environment");
  assert.deepEqual(f.changes[0], { width: 640, height: 360, frameRate: 20, facingMode: "environment" });
  assert.equal(await flipPublishedCamera(f.track, f.allowed, f.pause), "user");
  assert.equal(f.pauses(), 0);
});
test("never starts/restarts a muted, ended, remote, absent or backgrounded camera", async () => {
  for (const patch of [{enabled:false}, {readyState:"ended"}, {remote:true}, {kind:"audio"}]) {
    const f = fixture(); Object.assign(f.track,patch); assert.equal(await flipPublishedCamera(f.track,f.allowed,f.pause),null); assert.equal(f.changes.length,0);
  }
  const f = fixture(); f.disable();
  assert.equal(await flipPublishedCamera(f.track,f.allowed,f.pause),null);
  assert.equal(await flipPublishedCamera(undefined,()=>true,f.pause),null);
  assert.equal(f.changes.length,0);
});
test("fails closed without claiming success if SDK resolves without changing facing", async () => {
  const f=fixture(); f.track.applyConstraints=async()=>{};
  await assert.rejects(flipPublishedCamera(f.track,f.allowed,f.pause), /not confirmed/);
  assert.equal(currentCameraFacing(f.track),"user");
});
test("background/mute/end racing with native switch invokes privacy pause after in-flight SDK operation", async () => {
  const f=fixture(); const original=f.track.applyConstraints;
  f.track.applyConstraints=async c=>{f.disable();await original(c);};
  assert.equal(await flipPublishedCamera(f.track,f.allowed,f.pause),null);
  assert.equal(f.pauses(),1);
});
test("supported device/readback and distinct footer controls for both providers", () => {
  assert.equal(countCameraInputs([{kind:"audioinput"},{kind:"videoinput"},{kind:"videoinput"}]),2);
  assert.equal(countCameraInputs({kind:"videoinput"}),0);
  const app=readFileSync(new URL("../App.tsx",import.meta.url),"utf8");
  assert.match(app,/testID="call-camera-control"/);
  assert.match(app,/testID="call-camera-flip"/);
  assert.match(app,/cameraFlipAvailable/);
  const lk=readFileSync(new URL("../src/LiveMediaCall.native.tsx",import.meta.url),"utf8");
  const p2p=readFileSync(new URL("../src/P2pMediaCall.native.tsx",import.meta.url),"utf8");
  assert.match(lk,/cameraQueue\.current\.catch/);assert.match(lk,/cameraForegroundEpoch\.current === requestedEpoch/);
  for(const source of [lk,p2p]) {assert.match(source,/flipPublishedCamera\(/);assert.match(source,/cameraInputCount > 1/);assert.match(source,/cameraFacing === "user"/);}
  assert.match(lk,/eligible: surfaceVisible && mode === "VIDEO" && cameraForeground && !controlBusy/);
  assert.match(p2p,/eligible: surfaceVisible && mode === "VIDEO" && connected && camera && !flipping/);
});
