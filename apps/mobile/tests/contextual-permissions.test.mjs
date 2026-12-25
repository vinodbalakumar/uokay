import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync, existsSync } from "node:fs";
import { shouldRequestContextualPermission } from "../src/contextual-permission.ts";
const source = file => readFileSync(new URL(file, import.meta.url), "utf8");
const app = source("../App.tsx");
const nativeLocation = source("../src/device-location.ts");
const granted = {granted:true,canAskAgain:true,status:"granted"};
const undetermined = {granted:false,canAskAgain:true,status:"undetermined"};
const denied = {granted:false,canAskAgain:true,status:"denied"};

test("only explicit foreground first native choice can prompt; denied and granted do not nag", () => {
  assert.equal(shouldRequestContextualPermission(undetermined,true,true),true);
  assert.equal(shouldRequestContextualPermission(undetermined,false,true),false);
  assert.equal(shouldRequestContextualPermission(undetermined,true,false),false);
  assert.equal(shouldRequestContextualPermission(granted,true,true),false);
  assert.equal(shouldRequestContextualPermission(denied,true,true),false);
  assert.equal(shouldRequestContextualPermission({...undetermined,canAskAgain:false},true,true),false);
  assert.equal(shouldRequestContextualPermission({granted:false,status:"undetermined"},true,true),false);
});

test("startup and retry route directly to saved destination without a permission screen or storage gate", () => {
  assert.doesNotMatch(app,/PermissionPrimer|permission-primer|permissionPrimerWasCompleted/);
  assert.equal(existsSync(new URL("../src/PermissionPrimer.tsx", import.meta.url)), false);
  assert.equal(existsSync(new URL("../src/permission-primer-state.ts", import.meta.url)), false);
  const startup = app.slice(app.indexOf("void Promise.race(["), app.indexOf("const changeUiLanguage"));
  assert.match(startup,/restoreSession/); assert.match(startup,/setScreen\(destination\)/);
  assert.doesNotMatch(startup,/request.*PermissionsAsync|requestCallPermissions/);
});

test("microphone then video-only camera prompt exclusively from intended call action", () => {
  const check = app.slice(app.indexOf("const requestCallPermissions"),app.indexOf("const match ="));
  assert.match(check,/getRecordingPermissionsAsync/);
  assert.match(check,/shouldRequestContextualPermission\(currentMicrophone, true,/);
  assert.match(check,/if \(mode === "VIDEO"\)/);
  assert.match(check,/shouldRequestContextualPermission\(currentCamera, true,/);
  assert.match(check,/if \(!microphone.granted\).*return false/);
  assert.match(check,/if \(!camera.granted\).*return false/);
  for (const file of ["../src/LiveMediaCall.native.tsx","../src/P2pMediaCall.native.tsx"]) {
    const native = source(file);
    assert.doesNotMatch(native,/PermissionsAndroid\.request|requestRecordingPermissionsAsync|requestCameraPermissionsAsync/);
    assert.match(native,/getRecordingPermissionsAsync/);
    assert.match(native,/getCameraPermissionsAsync/);
  }
});

test("automatic foreground location has no prompt; explicit saved opt-in may request only foreground approximate location", () => {
  assert.match(nativeLocation,/explicitPermissionAction = false/);
  assert.match(nativeLocation,/shouldRequestContextualPermission\(permission, explicitPermissionAction, active\(\)\)/);
  assert.match(nativeLocation,/!saved.autoLocationEnabled/);
  assert.match(app,/refreshForegroundApproximateLocation\(target, target.user\)/);
  assert.match(app,/if \(user.autoLocationEnabled\)/);
  assert.match(app,/refreshForegroundApproximateLocation\(target, user, true\)/);
  const settings=source("../src/ProfileSettingsScreens.tsx");
  assert.match(settings,/refreshForegroundApproximateLocation\(session, updated, !profile.autoLocationEnabled && updated.autoLocationEnabled\)/);
  assert.match(settings,/refreshForegroundApproximateLocation\(session, profile, true\)/);
  assert.doesNotMatch(nativeLocation,/requestBackgroundPermissions|startLocationUpdatesAsync/);
});
