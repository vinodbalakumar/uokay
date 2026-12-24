import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { androidBackAction } from "../src/android-back-navigation.ts";

test("Home and Welcome retain Android system Back; primary tabs return Home",()=>{
  for(const tab of ["discover","history","friends","rooms","games"]) assert.equal(androidBackAction(tab), "home");
  for(const screen of ["welcome","home"]) assert.equal(androidBackAction(screen), "system");
  assert.equal(androidBackAction("rooms",null,false,true),"close-room-create");
});

test("Nested screens return to their existing parent",()=>{
  for(const screen of ["spin-history","spin-rules"]) assert.equal(androidBackAction(screen),"spin");
  assert.equal(androidBackAction("person"),"person-return");
  assert.equal(androidBackAction("chat"),"friends");
  assert.equal(androidBackAction("room"),"rooms");
  assert.equal(androidBackAction("verify"),"auth");
  assert.equal(androidBackAction("report"),"report-return");
  assert.equal(androidBackAction("edit-profile"),"existing");
});

test("Engaged or matching call is never cancelled, hidden or left by hardware Back",()=>{
  for(const status of ["QUEUED","RINGING","ACTIVE"]){
    assert.equal(androidBackAction("call",status),"stay");
    assert.equal(androidBackAction("home",status),"call");
    assert.equal(androidBackAction("discover",status),"call");
    assert.equal(androidBackAction("report",status),"report-return");
  }
  assert.equal(androidBackAction("discover",null,true),"stay");
  for(const status of ["ENDED","CANCELLED","DECLINED","FAILED","MISSED",null]) assert.equal(androidBackAction("call",status),"terminal-call");
  assert.equal(androidBackAction("call","UNKNOWN"),"stay");
});

test("Actual App hardware handler uses current call ref and shares terminal feedback dismissal",()=>{
  const app=readFileSync(new URL("../App.tsx",import.meta.url),"utf8");
  const handler=app.slice(app.indexOf('BackHandler.addEventListener("hardwareBackPress"'),app.indexOf("const applySavedSession"));
  assert.match(handler,/androidBackAction\(screen, callRef.current\?\.status/);
  assert.match(handler,/if \(action === "system"\) return false/);
  assert.match(handler,/if \(action === "stay"\) return true/);
  assert.match(handler,/if \(action === "terminal-call"\) \{ if \(!callRecoveryLoading \|\| callRef.current\) dismissTerminalCall\(\)/);
  assert.doesNotMatch(handler,/stopCall\(|endCall\(|cancelCall\(|BackHandler\.exitApp/);
  assert.match(handler,/connectInlineBackRef.current\?\.\(\)/);
  assert.match(app,/onDone=\{\(\) => dismissTerminalCall\(session.user.id, call.id\)\}/);
  const connect=readFileSync(new URL("../src/ConnectScreen.tsx",import.meta.url),"utf8");
  assert.match(connect,/registerInlineBack\(\(\) => \{ setFiltersOpen\(false\); return true; \}\)/);
});

test("Native modal Back stays bound to close/cancel path without fake Watch Video completion",()=>{
  const video=readFileSync(new URL("../src/QaSpinVideoPlayer.tsx",import.meta.url),"utf8");
  assert.match(video,/onRequestClose=\{close\}/);
  assert.match(video,/function close\(\)[\s\S]*?if \(saving\) return;[\s\S]*?onCancel\("closed"\)/);
  const waiting=readFileSync(new URL("../src/ConnectCallPreferencesSheet.tsx",import.meta.url),"utf8");
  assert.match(waiting,/onRequestClose=\{\(\)=>void leave\(\)\}/);
  const sessions=readFileSync(new URL("../src/SessionsScreen.tsx",import.meta.url),"utf8");
  assert.match(sessions,/onRequestClose=\{closeMenu\}/);
});
