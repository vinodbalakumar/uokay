import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { canStartP2pInitialMedia } from "../src/p2p-initial-media-policy.ts";

test("waiting-origin audio/video P2P remains fail closed; ordinary direct callers retain existing path",()=>{
  assert.equal(canStartP2pInitialMedia(true),false);
  assert.equal(canStartP2pInitialMedia(false),true);
  assert.equal(canStartP2pInitialMedia(),true);
});
test("waiting-origin guard does not mount active native peer, capture or offer start action",()=>{
  const source=readFileSync(new URL("../src/P2pMediaCall.native.tsx",import.meta.url),"utf8");
  const wrapper=source.slice(source.indexOf("export function P2pMediaCall"),source.indexOf("function ActiveP2pMediaCall"));
  assert.match(wrapper,/if \(!canStartP2pInitialMedia\(props.initialMicrophoneMuted\)\)/);
  assert.ok(wrapper.indexOf("WaitingP2pMediaUnavailable")<wrapper.indexOf("ActiveP2pMediaCall"));
  assert.doesNotMatch(wrapper,/getUserMedia|AudioSession\.|getP2pMediaConfig\(|request.*Permissions|onPress=/);
  assert.match(wrapper,/disabled: true, microphoneEnabled: false, cameraEnabled: false/);
});
test("native transport independently refuses muted start before creating peer or accessing sensors",()=>{
  const native=readFileSync(new URL("../src/p2p-native-peer.native.ts",import.meta.url),"utf8");
  const start=native.slice(native.indexOf("async function start()"));
  const guard=start.indexOf("if (!canStartP2pInitialMedia(options.initialMicrophoneMuted)) throw");
  assert.ok(guard>=0 && guard<start.indexOf("new RTCPeerConnection") && guard<start.indexOf("mediaDevices.getUserMedia"));
});
