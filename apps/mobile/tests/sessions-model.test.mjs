import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { favouriteReadyToTalk, freshCallPresence, resolveHistoryPeer, sessionCallEnabled, dispatchSessionCall, callStatusLabel, canStartCall, contextMenuPosition, formatConnectedDuration, groupCallHistoryByDate } from "../src/sessions-model.ts";

function call(id, createdAt, participantId = "person-1") {
  return { id, createdAt, participant: { id: participantId }, mode: "AUDIO", status: "ENDED", direction: "OUTGOING" };
}

function profile(overrides = {}) {
  return { id: "person-1", nickname: "Person", presence: "AVAILABLE", online: true, audioCallsEnabled: true, videoCallsEnabled: true, ...overrides };
}

test("date groups use local calendar dates and retain individual calls to the same user", () => {
  const now = new Date(2025, 0, 8, 12, 0, 0);
  const items = [
    call("today-a", new Date(2025, 0, 8, 10).toISOString()),
    call("today-b", new Date(2025, 0, 8, 9).toISOString()),
    call("yesterday", new Date(2025, 0, 7, 23, 0).toISOString()),
    call("last-year", new Date(2024, 11, 31, 14, 0).toISOString()),
  ];
  const sections = groupCallHistoryByDate(items, now);
  assert.deepEqual(sections.map(section => section.title), ["Today", "Yesterday", "December 31, 2024"]);
  assert.deepEqual(sections[0].data.map(item => item.id), ["today-a", "today-b"]);
  assert.equal(sections.reduce((count, section) => count + section.data.length, 0), 4);
});

test("calendar subtraction handles yesterday at DST boundaries", () => {
  const now = new Date(2024, 2, 11, 12, 0, 0);
  const previousCalendarDay = new Date(2024, 2, 10, 23, 50, 0);
  const sections = groupCallHistoryByDate([call("dst-yesterday", previousCalendarDay.toISOString())], now);
  assert.equal(sections[0]?.title, "Yesterday");
});

test("call controls fail closed unless caller/profile availability and the requested mode are enabled", () => {
  const ready = profile();
  assert.equal(canStartCall(ready, "AUDIO"), true);
  assert.equal(canStartCall(ready, "VIDEO"), true);
  assert.equal(canStartCall(profile({ videoCallsEnabled: false }), "VIDEO"), false);
  assert.equal(canStartCall(profile({ presence: "BUSY" }), "AUDIO"), false);
  assert.equal(canStartCall(profile({ online: false }), "AUDIO"), false);
  assert.equal(canStartCall(ready, "AUDIO", false), false);
  assert.equal(canStartCall(null, "AUDIO"), false);
});

test("connected duration shows only supplied seconds and supports minute boundaries", () => {
  assert.equal(formatConnectedDuration(0), "0:00");
  assert.equal(formatConnectedDuration(59.9), "0:59");
  assert.equal(formatConnectedDuration(125), "2:05");
  assert.equal(formatConnectedDuration(-1), "0:00");
});

test("context menu stays within screen edges for left, right, and bottom anchors", () => {
  const left = contextMenuPosition(20, 20, 320, 500);
  assert.equal(left.top, 20);
  assert.ok(left.right <= 90);
  assert.ok(left.right >= 12);
  const rightBottom = contextMenuPosition(315, 490, 320, 500);
  assert.equal(rightBottom.right, 12);
  assert.equal(rightBottom.top, 298);
});

test("call states have readable labels, including missed and failed calls", () => {
  assert.equal(callStatusLabel("ACTIVE"), "Accepted");
  assert.equal(callStatusLabel("MISSED"), "Missed");
  assert.equal(callStatusLabel("DECLINED"), "Declined");
  assert.equal(callStatusLabel("FAILED"), "Failed");
  assert.equal(callStatusLabel("UNKNOWN"), "Call");
});

test("the call screen labels accepted signaling without claiming media is connected", () => {
  const app = readFileSync(join(import.meta.dirname, "../App.tsx"), "utf8");
  const page = app.slice(app.indexOf("const callPage ="), app.indexOf("const reportPage ="));
  assert.match(page, /call\.status === "RINGING" \? incomingRinging \? "Incoming call" : "Ringing…" : "Call accepted"/);
  assert.match(page, /<LiveMediaCall session=\{session\} callId=\{call.id\} mode=\{call.mode\}/);
  assert.doesNotMatch(page, /"Media connected"|"Audio connected"|"Video connected"/);
});

test("the sessions screen owns one dismissible anchored menu and uses authenticated API helpers", () => {
  const screen = readFileSync(join(import.meta.dirname, "../src/SessionsScreen.tsx"), "utf8");
  const api = readFileSync(join(import.meta.dirname, "../src/services/api.ts"), "utf8");
  assert.match(screen, /useState<MenuTarget \| null>\(null\)/);
  assert.match(screen, /onRequestClose=\{closeMenu\}/);
  assert.match(screen, /accessibilityLabel="Close menu"[\s\S]*?onPress=\{closeMenu\}/);
  assert.match(screen, /BackHandler\.addEventListener\("hardwareBackPress"/);
  assert.match(api, /getCallHistoryPage[\s\S]*?\?page=\$\{encodeURIComponent\(page\)\}&limit=\$\{encodeURIComponent\(limit\)\}/);
  assert.match(api, /getFavourites\(session: AuthSession\)[\s\S]*?"\/api\/v1\/favourites"/);
  assert.match(api, /updateFavouriteOnlinePreference[\s\S]*?"\/api\/v1\/favourites\/notification-preference"/);
});

test("Recents and Favourites reload current presence and route calls through the shared action", () => {
  const screen = readFileSync(join(import.meta.dirname, "../src/SessionsScreen.tsx"), "utf8");
  const app = readFileSync(join(import.meta.dirname, "../App.tsx"), "utf8");
  assert.match(screen, /if \(tab === "recents"\) void loadHistoryRef.current\(true\)/);
  assert.match(screen, /void loadFavouritesRef.current\(\)/);
  assert.match(screen, /onPress=\{\(\) => dispatchSessionCall\(profile, caller, "AUDIO", callsEnabled && !isBlocked && !changing, onCall\)\}/);
  assert.match(screen, /onPress=\{\(\) => dispatchSessionCall\(profile, caller, "VIDEO", callsEnabled && !changing, onCall\)\}/);
  assert.match(app, /<SessionsScreen[\s\S]*?onCall=\{\(profile, mode\) => \{[^\n]*?void callProfile\(profile, mode, text =>/);
  assert.match(app, /previous.online === profile.online/);
  assert.match(app, /online: profile.online/);
  assert.match(app, /startDirectCall\(session, target.id, mode, controller.signal\)/);
});
test("Favourite readiness is truthful, fresh, and requires a usable call mode", () => {
  const stamp = 10_000;
  assert.equal(favouriteReadyToTalk(profile(), true, false, true, stamp, stamp + 100), true);
  assert.equal(favouriteReadyToTalk(profile({ online: false }), true, false, true, stamp, stamp), false);
  assert.equal(favouriteReadyToTalk(profile({ presence: "BUSY" }), true, false, true, stamp, stamp), false);
  assert.equal(favouriteReadyToTalk(profile(), false, false, true, stamp, stamp), false);
  assert.equal(favouriteReadyToTalk(profile(), true, true, true, stamp, stamp), false);
  assert.equal(favouriteReadyToTalk(profile(), true, false, false, stamp, stamp), false);
  assert.equal(favouriteReadyToTalk(profile(), true, false, true, null, stamp), false);
  assert.equal(favouriteReadyToTalk(profile(), true, false, true, stamp, stamp - 1), false);
  assert.equal(favouriteReadyToTalk(profile(), true, false, true, stamp, stamp + 45_001), false);
});

test("Favorites entry renders the finite, reduced-motion greeting and silent refresh", () => {
  const screen = readFileSync(join(import.meta.dirname, "../src/SessionsScreen.tsx"), "utf8");
  assert.match(screen, /<FavouriteRow profile=\{item\}[^\n]*presenceLoadedAt=\{peerPresenceAt\(favouritesState, item.id,[^}]*\)\}[^\n]*reducedMotion=\{reducedMotion\}/);
  assert.match(screen, /const ready = favouriteReadyToTalk\(profile, audio \|\| video, changing, active/);
  assert.match(screen, /ready \? <FavouriteReadyBadge reducedMotion=\{reducedMotion\}/);
  const badge = readFileSync(join(import.meta.dirname, "../src/FavouriteReadyBadge.tsx"), "utf8");
  assert.match(badge, /Ready to talk/);
  assert.match(badge, /👋/);
  assert.match(badge, /AccessibilityInfo.isReduceMotionEnabled/);
  assert.match(badge, /if \(reducedMotion\) return/);
  assert.match(badge, /greeting.stop\(\); wave.stopAnimation/);
  assert.doesNotMatch(badge, /Animated.loop/);
  assert.match(screen, /refreshing=\{favouritesPullRefreshing\}/);
  assert.match(screen, /favouritesLoading = favouritesState.loading;/);
  assert.match(screen, /stamp \+ 45_001/);
  assert.doesNotMatch(screen, /"Call me!"/);
});

test("session call dispatch sends exactly the chosen peer and mode only when both sides are compatible and available", () => {
  const peer = profile();
  const caller = { audioCallsEnabled: true, videoCallsEnabled: true };
  const calls = [];
  const send = (p, mode) => calls.push([p.id, mode]);
  assert.equal(dispatchSessionCall(peer, caller, "AUDIO", true, send), true);
  assert.equal(dispatchSessionCall(peer, caller, "VIDEO", true, send), true);
  for (const presence of ["BUSY", "OFFLINE", "UNKNOWN", "DO_NOT_DISTURB", "AWAY"]) {
    assert.equal(dispatchSessionCall(profile({presence}), caller, "AUDIO", true, send), false);
  }
  assert.equal(dispatchSessionCall(peer, {...caller, videoCallsEnabled:false}, "VIDEO", true, send), false);
  assert.equal(dispatchSessionCall(profile({videoCallsEnabled:false}), caller, "VIDEO", true, send), false);
  assert.equal(dispatchSessionCall(peer, caller, "AUDIO", false, send), false);
  assert.deepEqual(calls, [["person-1", "AUDIO"], ["person-1", "VIDEO"]]);
  assert.equal(sessionCallEnabled(profile({online:false}), caller, "AUDIO", true), false);
});
test("legacy unknown Recents peer uses only an exact fresh saved profile and never overrides blocked or busy peer", () => {
  const now = 100_000;
  const unknown = profile({presence:"UNKNOWN",online:false});
  const saved = profile();
  for (const direction of ["INCOMING","OUTGOING"]) {
    const row = { direction, participant:unknown, interactionAllowed:true };
    assert.equal(resolveHistoryPeer(row, [saved], now, now), saved);
    assert.equal(resolveHistoryPeer(row, [saved], now - 45_001, now), unknown);
    assert.equal(resolveHistoryPeer(row, [profile({id:"other"})], now, now), unknown);
    assert.equal(resolveHistoryPeer({...row,interactionAllowed:false}, [saved], now, now), unknown);
  }
  const busy = profile({presence:"BUSY"});
  assert.equal(resolveHistoryPeer({participant:busy}, [saved], now, now), busy);
  assert.equal(freshCallPresence(null, now), false);
  assert.equal(freshCallPresence(now, now), true);
});

test("Sessions call failures have visible, account-scoped feedback instead of a silent tap", () => {
  const app = readFileSync(join(import.meta.dirname, "../App.tsx"), "utf8");
  const screen = readFileSync(join(import.meta.dirname, "../src/SessionsScreen.tsx"), "utf8");
  assert.match(app, /const callProfile = async[\s\S]*?notify\(text, true\); onFailure\?\.\(text\)/);
  assert.match(app, /requestCallPermissions\(mode, fail\)/);
  assert.match(app, /else fail\(errorText\(e\)\)/);
  assert.match(app, /sessionRef\.current\?\.user\.id === userId\) setSessionCallError/);
  assert.match(screen, /testID="sessions-call-error"[\s\S]*?accessibilityRole="alert"[\s\S]*?\{callStartError\}/);
});
