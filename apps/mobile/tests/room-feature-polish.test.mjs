import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { eligibleFlirtRooms } from "../src/room-feature-view.ts";

const app = readFileSync(new URL("../App.tsx", import.meta.url), "utf8");
const flirt = readFileSync(new URL("../src/FlirtRoomsScreen.tsx", import.meta.url), "utf8");
const spotlight = readFileSync(new URL("../src/CreatorSpotlightScreen.tsx", import.meta.url), "utf8");
const art = readFileSync(new URL("../src/RoomFeatureArtwork.tsx", import.meta.url), "utf8");

const live = { id: "eligible", category: "FLIRT_LOUNGE_18_PLUS", status: "LIVE", provider: "LIVEKIT_LOCAL", listenerCount: 0 };
test("Flirt discovery uses only server-backed currently listed audio rooms, preserving real zero listener counts", () => {
  const valid = eligibleFlirtRooms([
    live,
    { ...live, id: "simulation", provider: "LOCAL_SIMULATION" },
    { ...live, id: "ended", status: "ENDED" },
    { ...live, id: "radio", category: "RADIO" },
  ]);
  assert.deepEqual(valid, [live]);
  assert.equal(valid[0].listenerCount, 0);
  assert.match(flirt, /eligibleFlirtRooms\(rooms\)/);
  assert.match(flirt, /\{room.listenerCount\} listening/);
  assert.match(flirt, /adultAccount && !error/);
  assert.match(flirt, /No Flirt Rooms are live/);
});

test("new Flirt screen keeps the existing adult opt-in and authenticated open/create routes", () => {
  assert.match(flirt, /typeof accountAge === "number" && accountAge >= 18/);
  assert.match(flirt, /18\+ account required/);
  assert.match(flirt, /opt in before joining/);
  assert.match(app, /<FlirtRoomsScreen\s+accountAge=\{session.user.age\}/);
  assert.match(app, /onCreate=\{\(\) => void createRoom\(\)\}/);
  assert.match(app, /onOpenRoom=\{room => void openRoom\(room\)\}/);
  assert.match(app, /selectedRoomCategory === "FLIRT_LOUNGE_18_PLUS" && !adultFlirtConsent/);
  assert.match(app, /activeRoom.category === "FLIRT_LOUNGE_18_PLUS" && !adultFlirtConsent/);
  assert.match(app, /joinLiveRoomWithConsent\(session, activeRoom.id, true\)/);
  assert.doesNotMatch(flirt, /videocam|Spotlight|\b(?:example|mock|demo)(?:User|Profile|Room)\b/i);
});

test("Home's two real destinations and both screen heroes share original category-specific vectors, not generic fallback icons", () => {
  assert.match(app, /category.id === "FLIRT_LOUNGE_18_PLUS" \|\| category.id === "SPOTLIGHT" \? <RoomFeatureArtwork/);
  assert.match(app, /setScreen\("flirt-rooms"\)/);
  assert.match(app, /setScreen\("spotlight"\)/);
  assert.match(flirt, /<RoomFeatureArtwork kind="flirt"/);
  assert.match(spotlight, /<RoomFeatureArtwork kind="spotlight"/);
  assert.match(art, /preserveAspectRatio="xMidYMid slice"/);
  assert.match(art, /accessible=\{false\}/);
  assert.doesNotMatch(art, /https?:\/\/|<Image|fake.*profile/i);
});

test("Spotlight remains creator introductions, not live broadcasting or financial services", () => {
  assert.match(spotlight, /getCreatorDiscovery\(session, 50\)/);
  assert.match(spotlight, /<ProfileAvatar imageUri=\{item.avatarUrl\} fallbackImageUri=\{item.defaultAvatar\?\.assetKey\}/);
  assert.match(spotlight, /item.bio\?\.trim\(\)/);
  assert.match(spotlight, /No creator introduction provided/);
  assert.match(spotlight, /!error && item.presence === "AVAILABLE"/);
  assert.match(spotlight, /requestLock.current/);
  assert.match(spotlight, /await onRequestIntro\(creator, mode\)/);
  assert.match(spotlight, /creator accepts first/);
  assert.match(spotlight, /does not offer investments, returns, or payouts/);
  assert.match(spotlight, /onReport\(item\)/);
  assert.match(spotlight, /onBlock\(item\)/);
  assert.match(spotlight, /item.celebrityApproved === true/);
  assert.match(spotlight, /item.showLocation && item.locationName/);
  assert.doesNotMatch(spotlight, /Join Live|viewerCount|pricePerMinute|\.\.\.demoCreators/);
});

test("both directories use responsive widths and accessible 48pt action rows without stretching portrait images", () => {
  assert.match(flirt, /measuredWidth \|\| width\) >= 760/);
  assert.match(spotlight, /measuredWidth \|\| width\) >= 760/);
  assert.match(spotlight, /numColumns=\{columns\}/);
  assert.match(flirt, /roomWide: \{ width: "48.7%"/);
  assert.match(flirt, /outlineButton: \{ minHeight: sizes.touchTarget/);
  assert.match(spotlight, /action: \{ minHeight: sizes.touchTarget/);
  assert.match(spotlight, /safetyButton: \{ minHeight: sizes.touchTarget/);
});
