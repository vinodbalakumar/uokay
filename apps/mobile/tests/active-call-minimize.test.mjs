import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {clampActiveCallBubble} from "../src/active-call-bubble-layout.ts";
const app=readFileSync(new URL("../App.tsx",import.meta.url),"utf8");
const bubble=readFileSync(new URL("../src/ActiveCallBubble.tsx",import.meta.url),"utf8");
const livekit=readFileSync(new URL("../src/LiveMediaCall.native.tsx",import.meta.url),"utf8");
const p2p=readFileSync(new URL("../src/P2pMediaCall.native.tsx",import.meta.url),"utf8");
test("drag geometry clamps to safe content bounds after viewport changes",()=>{
 assert.deepEqual(clampActiveCallBubble({x:999,y:999},{width:390,height:800},{width:240,height:58}),{x:138,y:666});
 assert.deepEqual(clampActiveCallBubble({x:-10,y:-50},{width:390,height:800},{width:240,height:58}),{x:12,y:12});
 assert.deepEqual(clampActiveCallBubble({x:999,y:999},{width:200,height:90},{width:240,height:58}),{x:0,y:0});
});
test("one persistent owner exists independent of tab layout, and media is selected by server provider",()=>{
 assert.match(app,/call: null, report:/);
 assert.equal((app.match(/<LiveMediaCall /g)||[]).length,1);
 assert.equal((app.match(/<P2pMediaCall /g)||[]).length,1);
 assert.ok(app.includes('showCallStage || keepCallStage ? <View key={session && call ? callKey(session.user.id,call.id)+":"+call.provider'));
 assert.match(app,/pointerEvents=\{showCallStage \? "auto" : "none"\}/);
 assert.match(app,/surfaceVisible=\{showCallStage\}/);
 assert.match(app,/activeMediaControls\?\.callId === call.id/);
});
test("bubble restores, displays verified controls and duration, and uses actual local hangup",()=>{
 assert.match(bubble,/formatCallDuration\(startedAt/);
 assert.match(bubble,/controls\?\.toggleMicrophone\(\)/);
 assert.match(bubble,/disabled=\{disabled\}/);
 assert.match(app,/onOpen=\{\(\) => setScreen\("call"\)\} onEnd=\{\(\) => void stopCall\(\)\}/);
 assert.match(livekit,/cameraWanted.current=false;\s*void reconcileCamera\(true\)/);
 assert.match(livekit,/publication.setEnabled\(cameraForeground && surfaceVisible\)/);
 assert.match(p2p,/if\(surfaceVisible\|\|mode!=="VIDEO"\)return;/);
 assert.match(p2p,/connected && surfaceVisible \? <View/);
});
