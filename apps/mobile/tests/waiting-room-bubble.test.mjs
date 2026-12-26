import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {clampWaitingBubble,isWaitingBubbleDrag,WAITING_BUBBLE_SIZE} from "../src/waiting-bubble-layout.ts";
const read=path=>readFileSync(new URL(path,import.meta.url),"utf8");
test("drag is bounded to the safe app content and reserves bottom navigation",()=>{
  assert.deepEqual(clampWaitingBubble({x:1000,y:1000},390,780),{x:390-WAITING_BUBBLE_SIZE-12,y:780-WAITING_BUBBLE_SIZE-76});
  assert.deepEqual(clampWaitingBubble({x:-99,y:-99},390,780),{x:12,y:12});
  assert.deepEqual(clampWaitingBubble({x:30,y:40},390,780),{x:30,y:40});
  assert.deepEqual(clampWaitingBubble({x:30,y:40},30,40),{x:0,y:0});
  assert.equal(isWaitingBubbleDrag(2,5),false);
  assert.equal(isWaitingBubbleDrag(7,0),true);
  assert.equal(isWaitingBubbleDrag(0,-8),true);
});
test("Connect Plus opens app-root persistent waiting controller rather than owning an ephemeral modal",()=>{
  const app=read("../App.tsx"), connect=read("../src/ConnectScreen.tsx");
  assert.match(connect,/testID="connect-join-calls"[^\n]*onPress=\{props.onOpenWaitingRoom\}/);
  assert.doesNotMatch(connect,/<ConnectCallPreferencesSheet/);
  assert.match(app,/onOpenWaitingRoom=\{\(\) => setWaitingSheetOwner\(session.user.id\)\}/);
  assert.match(app,/<ConnectCallPreferencesSheet key=\{session.user.id\} session=\{session\} visible=\{waitingSheetOwner === session.user.id\} engaged=\{Boolean\(returnableCall\)\}/);
});
test("confirmed lease alone creates the bubble, collapsing neither renews nor releases by itself",()=>{
  const sheet=read("../src/ConnectCallPreferencesSheet.tsx"),bubble=read("../src/WaitingRoomBubble.tsx");
  assert.match(sheet,/active.current=\{session:target,lease:joined\};setLease\(joined\);onClose\(\)/);
  assert.match(sheet,/\},\[session.user.id\]\)/);
  assert.match(sheet,/\},\[lease\?\.id,lease\?\.expiresAt\]\)/);
  assert.match(sheet,/if\(active.current\)\{onClose\(\);return;\}/);
  assert.match(sheet,/lease&&!engaged\?<WaitingRoomBubble mode=\{lease.mode\} onOpen=\{onOpen\} hidden=\{visible\}/);
  assert.match(sheet,/onRequestClose=\{collapseOrClose\}/);
  assert.match(sheet,/onPress=\{\(\)=>void leave\(\)\}/);
  assert.match(sheet,/if\(!engaged\)return;[\s\S]*?leaveCallWaitingRoom\(previous.session,previous.lease.id\)/);
  assert.match(sheet,/state==="background"/);
  assert.match(sheet,/15000\)/);assert.match(sheet,/40000\)/);
  assert.doesNotMatch(sheet,/requestCallPermissions|startMatch\(|startDirectCall\(/);
  assert.match(bubble,/pointerEvents="box-none"/);
  assert.match(bubble,/onMoveShouldSetPanResponderCapture/);
  assert.match(bubble,/testID="waiting-room-bubble"[^\n]*onPress=\{onOpen\}/);
});
