import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { callerAllowsCallMode, callerCallModeDisabledHint } from "../src/caller-call-mode.ts";
import { getRandomCallModeChoices } from "../src/random-call-modes.ts";
import { canStartProfileCall } from "../src/connect-profile-state.ts";
import { sessionCallEnabled } from "../src/sessions-model.ts";

const source = name => readFileSync(new URL(name, import.meta.url), "utf8");
const app = source("../App.tsx");
const publicProfile = source("../src/PublicPersonProfile.tsx");
const connect = source("../src/ConnectScreen.tsx");
const nearby = source("../src/NearbyFriendsScreen.tsx");
const sessions = source("../src/SessionsScreen.tsx");

const target = { online: true, presence: "AVAILABLE", audioCallsEnabled: true, videoCallsEnabled: true };
test("caller own mode gating agrees with match eligibility and preserves the other mode", () => {
  for (const caller of [undefined, null, {}, { audioCallsEnabled: true }, { videoCallsEnabled: true }, { audioCallsEnabled: false, videoCallsEnabled: true }, { audioCallsEnabled: true, videoCallsEnabled: false }, { audioCallsEnabled: true, videoCallsEnabled: true }]) {
    for (const { mode, enabled } of getRandomCallModeChoices(caller)) {
      assert.equal(callerAllowsCallMode(caller, mode), enabled);
    }
  }
  const videoOnly = { audioCallsEnabled: false, videoCallsEnabled: true };
  assert.equal(callerAllowsCallMode(videoOnly, "AUDIO") && canStartProfileCall(target, "AUDIO"), false);
  assert.equal(callerAllowsCallMode(videoOnly, "VIDEO") && canStartProfileCall(target, "VIDEO"), true);
  assert.equal(callerAllowsCallMode(videoOnly, "VIDEO") && canStartProfileCall({ ...target, online: false }, "VIDEO"), false);
  assert.match(callerCallModeDisabledHint("AUDIO"), /Audio.*Call Settings/);
  assert.match(callerCallModeDisabledHint("VIDEO"), /Video.*Call Settings/);
});

test("central direct-call action rejects caller-disabled mode before permission prompts or API request", () => {
  const body = app.slice(app.indexOf("const callProfile = async"), app.indexOf("const openCreatorRoom"));
  assert.match(body, /if \(!callerAllowsCallMode\(session\.user, mode\)\) \{ notify\(callerCallModeDisabledHint\(mode\), true\); return; \}/);
  assert.ok(body.indexOf("callerAllowsCallMode") < body.indexOf("requestCallPermissions"));
  assert.ok(body.indexOf("requestCallPermissions") < body.indexOf("startDirectCall"));
});

test("Home, Connect, Nearby, Profile and session shortcuts prevent false availability for the caller's disabled mode", () => {
  assert.match(app, /<HomeProfileCard profile=\{profile\} callerModes=\{randomCallModes\}/);
  assert.match(app, /const ownModeEnabled = callerModes\.includes\(mode\)[\s\S]*?disabled=\{busy \|\| !ownModeEnabled\}/);
  assert.match(publicProfile, /publicProfileCallEnabled\(p, mode, props.callerModes, props.busy, props.fresh, props.blocked\)/);
  assert.match(publicProfile, /disabled=\{!active\} onPress=\{\(\)=>props.onCall\(mode\)\}/);
  assert.match(connect, /callerModes=\{props\.enabledMatchModes\}/);
  assert.match(connect, /const enabled = ownModeEnabled && callEnabled && canStartProfileCall\(profile, mode\)/);
  assert.match(nearby, /callerModes\.includes\("AUDIO"\) && canStartProfileCall\(profile, "AUDIO"\)/);
  assert.match(nearby, /callerModes\.includes\("VIDEO"\) && canStartProfileCall\(profile, "VIDEO"\)/);
  for (const mode of ["AUDIO", "VIDEO"]) {
    assert.ok(sessions.includes(`sessionCallEnabled(profile, caller, "${mode}", callsEnabled && !isBlocked && !changing)`));
    assert.ok(sessions.includes(`sessionCallEnabled(profile, caller, "${mode}", callsEnabled && !changing)`));
    for (const caller of [{}, { audioCallsEnabled: true }, { videoCallsEnabled: true }, { audioCallsEnabled: true, videoCallsEnabled: true }]) {
      assert.equal(sessionCallEnabled(target, caller, mode, true), callerAllowsCallMode(caller, mode) && canStartProfileCall(target, mode));
    }
  }
  assert.match(sessions, /<FavouriteRow profile=\{item\} caller=\{session\.user\}/);
});

test("creator and QA Moments direct actions respect caller mode without blocking unrelated Live rooms", () => {
  const celebrity = source("../src/CelebrityConnectScreen.tsx");
  const spotlight = source("../src/CreatorSpotlightScreen.tsx");
  const moments = source("../src/MomentsScreen.tsx");
  assert.match(celebrity, /disabled=\{!callerAllowsCallMode\(session\.user, mode\)\}/);
  assert.match(celebrity, /onPress=\{\(\) => onJoinRoom\(item\.liveRoom!/);
  assert.match(spotlight, /item\.audioCallsEnabled && callerAllowsCallMode\(session\.user, "AUDIO"\)/);
  assert.match(spotlight, /item\.videoCallsEnabled && callerAllowsCallMode\(session\.user, "VIDEO"\)/);
  assert.match(moments, /callerAllowsCallMode\(session\.user, mode\)/);
  assert.match(moments, /id="moment-call" disabled=\{busy \|\| !callerModeEnabled\}/);
});
