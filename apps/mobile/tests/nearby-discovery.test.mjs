import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { buildNearbyDiscoveryPath, NEARBY_DISCOVERY_PATH } from "../src/nearby-discovery.ts";

const screen = readFileSync(new URL("../src/NearbyFriendsScreen.tsx", import.meta.url), "utf8");
const service = readFileSync(new URL("../src/services/api.ts", import.meta.url), "utf8");
const appFlow = readFileSync(new URL("../../../.maestro/flows/uokay-nearby.yaml", import.meta.url), "utf8");

test("nearby requests use the authenticated versioned route and bounded discovery filters", () => {
  assert.equal(NEARBY_DISCOVERY_PATH, "/api/v1/discovery/nearby");
  assert.equal(buildNearbyDiscoveryPath({ languages: ["English", "தமிழ்"], topics: ["music & dance"] }, 99, 999), "?languages=English&languages=%E0%AE%A4%E0%AE%AE%E0%AE%BF%E0%AE%B4%E0%AF%8D&topics=music%20%26%20dance&limit=25&offset=475".replace(/^/, "/api/v1/discovery/nearby"));
  assert.match(service, /getNearbyDiscovery\(session: AuthSession/);
  assert.match(service, /request<NearbyDiscoveryResponse>\(buildNearbyDiscoveryPath/);
});

test("Nearby screen displays coarse scope only and keeps language fallback separate", () => {
  for (const id of ["nearby-friends-screen", "nearby-avatar-row", "nearby-language-fallback", "nearby-no-matches", "nearby-location-sharing-disabled", "nearby-location-unavailable"]) {
    assert.ok(screen.includes(id), `${id} is exposed for native QA`);
  }
  assert.match(screen, /function scopeText\(scope: "CITY" \| "STATE"\)/);
  assert.match(screen, /Shown separately from nearby matches/);
  assert.doesNotMatch(screen, /profile\.locationCity|profile\.locationState|distanceIn|distanceKm/);
});

test("Nearby and QA gated Moments use compact native sections and keep the existing friends content", () => {
  assert.match(screen, /testID="uokay-nearby-section"/);
  assert.match(screen, /testID="uokay-moments-section"/);
  assert.match(screen, /momentsAvailable \? <Pressable/);
  assert.match(screen, /testID="nearby-friends-screen"/);
  assert.match(screen, /sectionTab: \{ flex: 1, minHeight: sizes\.touchTarget/);
  assert.match(screen, /modeButton: \{ width: sizes\.touchTarget, minHeight: sizes\.touchTarget/);
});

test("Nearby layout fills the bounded tab and leaves a scrollable body below distinct header controls", () => {
  // Regression: the unbounded outer View measured only 22 px in native Android QA;
  // its flex:1 content and nested ScrollView could not receive the parent's height.
  const app = readFileSync(new URL("../App.tsx", import.meta.url), "utf8");
  assert.match(app, /const friendsPage = <View style=\{\[s\.page, centered, \{ flex: 1, minHeight: 0 \}\]\}>/);
  assert.match(screen, /root: \{ flex: 1, minHeight: 0, width: "100%"/);
  assert.match(screen, /content: \{ flex: 1, minHeight: 0, width: "100%"/);
  assert.match(screen, /nearbyScroll: \{ flex: 1, minHeight: 0 \}/);
  assert.match(screen, /momentsContainer: \{ flex: 1, minHeight: 0, width: "100%"/);
  assert.doesNotMatch(screen, /cardWidth|useWindowDimensions/);
  for (const style of ["topbar", "titleRow", "sectionSwitch"]) {
    assert.match(screen, new RegExp(`${style}: \\{ flexShrink: 0,`));
  }
  assert.match(screen, /refresh: \{ flexShrink: 0, width: sizes\.touchTarget, height: sizes\.touchTarget/);
  assert.match(screen, /<UCoinHeaderBadge testID="nearby-open-wallet"/);
  const badge = readFileSync(new URL("../src/UCoinHeaderBadge.tsx", import.meta.url), "utf8");
  assert.match(badge, /target: \{ minHeight: sizes\.touchTarget, maxWidth: "100%", flexShrink: 0/);
  assert.match(appFlow, /id: nearby-open-wallet/);
  assert.match(appFlow, /id: nearby-refresh/);
  assert.match(appFlow, /id: nearby-filters-panel/);
  assert.doesNotMatch(appFlow, /launchApp:/);
});

test("UOkay tab uses the authenticated gated community feed and preserves synthetic QA fallback", () => {
  const app = readFileSync(new URL("../App.tsx", import.meta.url), "utf8");
  const moments = readFileSync(new URL("../src/MomentsScreen.tsx", import.meta.url), "utf8");
  assert.match(app, /screen !== "friends" \|\| !session \|\| !appIsForeground/);
  assert.match(app, /canShowCommunityFeed\(target, controller\.signal\)/);
  assert.match(app, /momentsQaEnabled && await canShowMoments\(target, controller\.signal\)/);
  assert.match(app, /<CommunityFeedScreen/);
  assert.match(app, /<MomentsScreen/);
  assert.match(app, /onUnavailable=\{feedUnavailable\}/);
  assert.match(app, /const feedUnavailable = \(\) => \{ setCommunityFeedAvailable\(false\); setMomentsAvailable\(false\); setUokaySection\("nearby"\); \}/);
  assert.match(app, /setMomentBlockedCreatorIds\(current => new Set\(current\)\.add\(creatorId\)\)/);
  assert.match(app, /profiles=\{momentPermittedProfiles\}/);
  assert.match(moments, /export const momentsQaEnabled = momentsEnabled/);
  assert.match(moments, /testID="moments-feed"/);
});

test("location states point to profile settings without requesting location from the screen", () => {
  assert.match(screen, /onLocationSettings: \(\) => void/);
  assert.match(screen, /testID="nearby-open-location-settings"/);
  assert.doesNotMatch(screen, /requestForegroundPermissionsAsync|requestPermissionsAsync|Location\.get/);
});

test("Maestro covers the actual signed-in UOkay navigation and both QA Moments selectors match native IDs", () => {
  assert.match(appFlow, /id: tab-friends/);
  assert.match(appFlow, /id: uokay-community-screen/);
  assert.match(appFlow, /id: nearby-friends-screen/);
  for (const file of ["moments-qa-safety.yaml", "moments-qa-unlock.yaml"]) {
    const flow = readFileSync(new URL(`../../../.maestro/flows/${file}`, import.meta.url), "utf8");
    assert.match(flow, /id: uokay-moments-section/);
    assert.match(flow, /id: moments-feed/);
  }
});
