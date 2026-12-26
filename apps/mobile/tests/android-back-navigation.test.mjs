import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { androidBackAction, confirmRootBack, ROOT_BACK_CONFIRM_MS } from "../src/android-back-navigation.ts";

test("Home and Welcome require deliberate confirmation; primary tabs return Home",()=>{
  for(const tab of ["discover","history","friends","rooms"]) assert.equal(androidBackAction(tab), "home");
  for(const screen of ["welcome","home"]) assert.equal(androidBackAction(screen), "confirm-exit");
  assert.equal(androidBackAction("rooms",null,false,true),"close-room-create");
});

test("Nested screens return to their existing parent",()=>{
  for(const screen of ["spin-history","spin-rules"]) assert.equal(androidBackAction(screen),"spin");
  assert.equal(androidBackAction("person"),"person-return");
  assert.equal(androidBackAction("chat"),"friends");
  assert.equal(androidBackAction("games"),"discover");
  assert.equal(androidBackAction("games","ACTIVE"),"discover");
  assert.equal(androidBackAction("games","RINGING"),"call");
  assert.equal(androidBackAction("room"),"rooms");
  assert.equal(androidBackAction("verify"),"auth");
  assert.equal(androidBackAction("report"),"report-return");
  assert.equal(androidBackAction("edit-profile"),"existing");
});

test("Ringing stays protected; active call minimizes and remains protected while browsing",()=>{
  for(const status of ["QUEUED","RINGING"]){
    assert.equal(androidBackAction("call",status),"stay");
    assert.equal(androidBackAction("home",status),"call");
    assert.equal(androidBackAction("discover",status),"call");
    assert.equal(androidBackAction("report",status),"report-return");
  }
  assert.equal(androidBackAction("call","ACTIVE"),"home");
  assert.equal(androidBackAction("home","ACTIVE"),"stay");
  assert.equal(androidBackAction("discover","ACTIVE"),"home");
  assert.equal(androidBackAction("report","ACTIVE"),"report-return");
  assert.equal(androidBackAction("discover",null,true),"stay");
  for(const status of ["ENDED","CANCELLED","DECLINED","FAILED","MISSED",null]) assert.equal(androidBackAction("call",status),"terminal-call");
  assert.equal(androidBackAction("call","UNKNOWN"),"stay");
});

test("Actual App hardware handler uses current call ref and shares terminal feedback dismissal",()=>{
  const app=readFileSync(new URL("../App.tsx",import.meta.url),"utf8");
  const handler=app.slice(app.indexOf('BackHandler.addEventListener("hardwareBackPress"'),app.indexOf("const applySavedSession"));
  assert.match(handler,/androidBackAction\(screen, callRef.current\?\.status/);
  assert.match(handler,/if \(action === "confirm-exit"\)[\s\S]*?confirmRootBack\(screen, rootBackArmRef.current, performance.now\(\)\)[\s\S]*?if \(result.exit\) return false;[\s\S]*?ToastAndroid.show\(translateMessage\("Press Back again to exit UOkay"/);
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
  assert.match(waiting,/onRequestClose=\{collapseOrClose\}/);
  assert.match(waiting,/function collapseOrClose\(\)\{[\s\S]*?if\(active.current\)\{onClose\(\);return;\}[\s\S]*?void leave\(\)/);
  const sessions=readFileSync(new URL("../src/SessionsScreen.tsx",import.meta.url),"utf8");
  assert.match(sessions,/onRequestClose=\{closeMenu\}/);
});

test("first root Back is consumed; only same-root second press inside window may exit", () => {
  for (const screen of ["home","welcome"]) {
    const first = confirmRootBack(screen, null, 100);
    assert.deepEqual(first,{exit:false,next:{screen,armedAtMs:100}});
    assert.deepEqual(confirmRootBack(screen,first.next,100 + ROOT_BACK_CONFIRM_MS),{exit:true,next:null});
    assert.equal(confirmRootBack(screen,first.next,101 + ROOT_BACK_CONFIRM_MS).exit,false);
    assert.equal(confirmRootBack(screen,first.next,99).exit,false);
    assert.equal(confirmRootBack(screen,null,200).exit,false);
  }
  assert.equal(confirmRootBack("welcome",{screen:"home",armedAtMs:100},200).exit,false);
  assert.deepEqual(confirmRootBack("discover",{screen:"home",armedAtMs:100},200),{exit:false,next:null});
});
test("root handler clears confirmation on navigation, app background and non-root actions; call guard takes priority",()=>{
  const app=readFileSync(new URL("../App.tsx",import.meta.url),"utf8");
  const start=app.indexOf("    rootBackArmRef.current = null;");
  const handler=app.slice(start,app.indexOf("const applySavedSession",start));
  assert.match(handler,/AppState.addEventListener\("change", state => \{ if \(state !== "active"\) rootBackArmRef.current = null/);
  assert.match(handler,/if \(callRecoveryLoading\) \{ rootBackArmRef.current = null; return true; \}/);
  assert.match(handler,/rootBackArmRef.current = null;\s*if \(action === "stay"\) return true/);
  assert.match(handler,/subscription.remove\(\); lifecycle.remove\(\); rootBackArmRef.current = null/);
  assert.match(handler,/screen === "onboarding"\) return false/);
  assert.doesNotMatch(handler,/else return false/);
});
