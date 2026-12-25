import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { GROUP_LIVE_ROOM_CATEGORY, liveRadioRooms, liveRadioLanguages, liveRadioColumnCount } from "../src/group-live-room.ts";
const radio = { id: "radio", category: "RADIO", status: "LIVE", provider: "LIVEKIT_LOCAL", language: "Telugu", listenerCount: 0 };
const other = { ...radio, id: "other", category: "CONNECT_ROOMS", language: "Spanish" };
const flirt = { ...radio, id: "flirt", category: "FLIRT_LOUNGE_18_PLUS", language: "French" };
const source = readFileSync(new URL("../App.tsx", import.meta.url), "utf8");
const ui = readFileSync(new URL("../src/GroupLiveRoom.tsx", import.meta.url), "utf8");
test("Group accepts only real verified live radio rooms", () => {
  assert.equal(GROUP_LIVE_ROOM_CATEGORY, "RADIO");
  assert.deepEqual(liveRadioRooms([radio, other, flirt, { ...radio, id: "ended", status: "ENDED" }, { ...radio, id: "fake", provider: "LOCAL_SIMULATION" }]), [radio]);
  assert.deepEqual(liveRadioRooms([], "all"), []);
});
test("language selection uses case-insensitive actual backend room or profile language data", () => {
  assert.deepEqual(liveRadioRooms([radio], " telugu "), [radio]);
  assert.deepEqual(liveRadioRooms([radio], "Hindi"), []);
  assert.deepEqual(liveRadioLanguages([radio, other, flirt], ["English", "telugu"], "Hindi"), ["all", "English", "telugu", "Hindi"]);
});
test("Group route includes a single Live Room screen, original brand header and no extra categories", () => {
  const group = source.slice(source.indexOf("const roomsPage ="), source.indexOf("const flirtRoomsPage ="));
  assert.match(group, /GroupLiveRoom/); assert.match(group, /UOkayLogo/); assert.match(group, /groups-open-wallet/);
  assert.doesNotMatch(group, /FLIRT_LOUNGE|CONNECT_ROOMS|createRoom|roomCreateOpen/);
  assert.match(source, /rooms: roomsPage, "flirt-rooms": flirtRoomsPage/);
});
test("Live Room browse uses real service, genuine host and listener labels, and no automatic join or capture", () => {
  assert.match(ui, /getLiveRooms\(sessionRef\.current, language === "all" \? undefined : language, GROUP_LIVE_ROOM_CATEGORY\)/);
  assert.match(ui, /room\.host\.nickname/); assert.match(ui, /room\.listenerCount/); assert.match(ui, /Free audio · no gifts/);
  assert.match(ui, /onPress=\{onOpen\}/); assert.doesNotMatch(ui, /joinLiveRoom|requestRecordingPermissions|setMicrophoneEnabled|RoomGifts/);
  assert.match(ui, /No live rooms right now/); assert.match(ui, /Rooms unavailable/);
});

test("Radio cards use a measured responsive layout and preserve one column at large font sizes", () => {
  assert.equal(liveRadioColumnCount(288, 1), 1);
  assert.equal(liveRadioColumnCount(390, 1), 1);
  assert.equal(liveRadioColumnCount(659, 1), 1);
  assert.equal(liveRadioColumnCount(660, 1), 2);
  assert.equal(liveRadioColumnCount(728, 1.2), 2);
  assert.equal(liveRadioColumnCount(728, 1.3), 1);
  assert.equal(liveRadioColumnCount(728, NaN), 1);
  assert.equal(liveRadioColumnCount(NaN, 1), 1);
  assert.match(ui, /onLayout=\{event => setContentWidth\(event\.nativeEvent\.layout\.width\)\}/);
  assert.match(ui, /liveRadioColumnCount\(contentWidth, fontScale\)/);
  assert.match(ui, /testID="group-radio-refresh"/);
  assert.match(ui, /testID="group-radio-join"/);
  assert.match(ui, /minHeight: sizes\.touchTarget/);
});
test("Radio-only room detail uses server roles, explicit mutations and audio-only media", () => {
  const detail = readFileSync(new URL("../src/RadioRoomDetail.tsx", import.meta.url), "utf8");
  assert.match(detail, /room\.participants\.find\(participant => participant\.user\.id === session\.user\.id\)/);
  assert.match(detail, /room\.provider === "LIVEKIT_LOCAL"/);
  assert.match(detail, /!me && !mediaAvailable/);
  assert.match(detail, /roomLive && mediaAvailable && me \? <LiveMediaRoom[^>]*initialMode="AUDIO"/);
  assert.match(detail, /<RadioAction label="Join as listener"[^>]*onPress=\{onJoin\}/);
  assert.match(detail, /<RadioAction label="End room"[^>]*onPress=\{onEnd\}/);
  assert.match(detail, /<RadioAction label="Leave room"[^>]*onPress=\{onLeave\}/);
  assert.match(detail, /<RoomChat[^>]*isMember=\{Boolean\(me\)\}[^>]*roomLive=\{roomLive\}/);
  assert.match(detail, /room\.listenerCount/);
  assert.match(detail, /Free audio · no gifts/);
  assert.doesNotMatch(detail, /RoomGifts|sendGift|requestRecordingPermissions|setMicrophoneEnabled|initialMode="VIDEO"/);
});
