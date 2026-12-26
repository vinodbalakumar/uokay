import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { API_ROUTES } from "@uokay/contracts";
import { creatorCallModes, creatorCountry, filterCreatorCountry, connectRoomRows, directoryResponseCurrent, filterCreatorDirectory, connectRoomGuests, connectRoomSpeakerCapacity, connectRoomColumns } from "../src/creator-discovery-view.ts";

const apiSource = await readFile(new URL("../src/services/api.ts", import.meta.url), "utf8");
const creatorScreen = await readFile(new URL("../src/CelebrityConnectScreen.tsx", import.meta.url), "utf8");

test("creator discovery route is shared with the API contract", () => {
  assert.equal(API_ROUTES.creatorDiscovery, "/api/v1/creators/discover");
  assert.equal(API_ROUTES.creatorFollow("creator/1"), "/api/v1/creators/creator%2F1/follow");
});

test("mobile follow actions use the authenticated typed API route", () => {
  assert.match(apiSource, /export function followCreator\(session: AuthSession, creatorId: string\)/);
  assert.match(apiSource, /export function unfollowCreator\(session: AuthSession, creatorId: string\)/);
  assert.match(apiSource, /request<CreatorFollowResult>\(API_ROUTES\.creatorFollow\(creatorId\), \{ method: "POST" \}/);
  assert.match(apiSource, /request<CreatorFollowResult>\(API_ROUTES\.creatorFollow\(creatorId\), \{ method: "DELETE" \}/);
});

test("mobile creator discovery uses the typed authenticated endpoint and bounds the limit", () => {
  assert.match(apiSource, /CreatorDiscoveryProfile/);
  assert.match(apiSource, /export function getCreatorDiscovery\(session: AuthSession, limit = 20, signal\?: AbortSignal\)/);
  assert.match(apiSource, /request<CreatorDiscoveryProfile\[]>\(`\$\{API_ROUTES\.creatorDiscovery\}\$\{query\}`/);
  assert.match(apiSource, /Math\.max\(1, Math\.min\(25, Math\.floor\(limit\)\)\)/);
});

test("Spotlight and all creator discovery callers respect the server limit", async () => {
  const server = await readFile(new URL("../../api/src/discovery-query.ts", import.meta.url), "utf8");
  const controller = await readFile(new URL("../../api/src/creators.controller.ts", import.meta.url), "utf8");
  const spotlight = await readFile(new URL("../src/CreatorSpotlightScreen.tsx", import.meta.url), "utf8");
  const max = Number(server.match(/MAX_DISCOVERY_PAGE_SIZE = (\d+)/)?.[1]);
  const clientMax = Number(apiSource.match(/Math\.max\(1, Math\.min\((\d+), Math\.floor\(limit\)\)\)/)?.[1]);
  const spotlightLimit = Number(spotlight.match(/getCreatorDiscovery\(session, (\d+)\)/)?.[1]);
  assert.match(controller, /discover\(user.sub, parseDiscoveryLimit\(limit\)\)/);
  assert.equal(clientMax, max);
  assert.ok(spotlightLimit >= 1 && spotlightLimit <= max);
});

test("creator application approval is not presented as identity verification", () => {
  assert.match(creatorScreen, /Application approved · not identity verified/);
  assert.match(creatorScreen, /item\.celebrityApproved === true \? <View accessibilityLabel="Administrator-approved celebrity, not identity verification"/);
  assert.doesNotMatch(creatorScreen, /item\.featuredCelebrity === true \|\| item\.celebrityApproved/);
  assert.match(creatorScreen, /Temporary QA creator access/);
  assert.doesNotMatch(creatorScreen, /verified badge|identity verified creator/i);
});

test("creator live badges and viewer counts come from the authenticated LiveKit-backed API", () => {
  assert.match(creatorScreen, /LIVE \{item\.liveRoom\.mediaMode\}/);
  assert.match(creatorScreen, /\{item\.liveRoom\.viewerCount\} watching/);
  assert.match(creatorScreen, /item\.liveRoom && onJoinRoom && discoveryAvailable/);
  assert.match(creatorScreen, /Join Live/);
  assert.doesNotMatch(creatorScreen, /local LiveKit|TEXT ROOM PREVIEW|members · chat only/);
});

test("available call actions remain visible when a creator also has a live broadcast", () => {
  const roomAndActionSource = /\{item\.liveRoom && discoveryAvailable \? <View style=\{styles\.roomRow\}>[\s\S]*?\{discoveryAvailable && modes\.length > 0 && onCall \?/;
  assert.match(creatorScreen, roomAndActionSource);
  assert.match(creatorScreen, /typeof item\.age === "number"/);
  assert.match(creatorScreen, /The creator must accept your call/);
  assert.match(creatorScreen, /onPress=\{\(\) => onCall\(item, mode\)\}/);
});

test("the responsive directory keeps all call and follow targets accessible", () => {
  assert.match(creatorScreen, /useWindowDimensions\(\)/);
  assert.match(creatorScreen, /numColumns=\{columns\}/);
  assert.match(creatorScreen, /columnWrapperStyle=\{columns === 2/);
  assert.match(creatorScreen, /follow: \{[^\n]*minHeight: sizes\.touchTarget/);
  assert.match(creatorScreen, /join: \{[^\n]*minHeight: sizes\.touchTarget/);
  assert.match(creatorScreen, /call: \{[^\n]*minHeight: sizes\.touchTarget/);
  assert.match(creatorScreen, /followCreator\(session, creator.id\)/);
  assert.match(creatorScreen, /unfollowCreator\(session, creator.id\)/);
  assert.match(creatorScreen, /followLocks\.current\.has\(creator.id\)/);
});

const liveRoom = { id: "room", title: "Music session", mediaMode: "VIDEO", viewerCount: 0, language: "Telugu" };
const profiles = [
  { id: "1", displayName: "Nila", languages: ["Telugu"], showLocation: false, locationName: "Hyderabad", presence: "AVAILABLE", isFollowing: true, liveRoom, audioCallsEnabled: true, videoCallsEnabled: true },
  { id: "2", displayName: "Dev", languages: ["English"], showLocation: true, locationName: "Phoenix", presence: "OFFLINE", isFollowing: false, liveRoom: null, audioCallsEnabled: true, videoCallsEnabled: true },
  { id: "3", displayName: "Mira", languages: ["Hindi"], showLocation: false, locationName: null, presence: "AVAILABLE", isFollowing: false, liveRoom: null, audioCallsEnabled: true, videoCallsEnabled: false },
];
const ids = items => items.map(item => item.id);

test("actual public creator directory filters and query compose; private location is not searchable", () => {
  assert.deepEqual(ids(filterCreatorDirectory(profiles, "ALL", "")), ["1", "2", "3"]);
  assert.deepEqual(ids(filterCreatorDirectory(profiles, "LIVE", "")), ["1"]);
  assert.deepEqual(ids(filterCreatorDirectory(profiles, "AVAILABLE", "")), ["1", "3"]);
  assert.deepEqual(ids(filterCreatorDirectory(profiles, "FOLLOWING", "")), ["1"]);
  assert.deepEqual(ids(filterCreatorDirectory(profiles, "ALL", "NILA telugu")), ["1"]);
  assert.deepEqual(ids(filterCreatorDirectory(profiles, "ALL", "Phoenix")), ["2"]);
  assert.deepEqual(ids(filterCreatorDirectory(profiles, "ALL", "Hyderabad")), []);
  assert.deepEqual(ids(filterCreatorDirectory(profiles, "LIVE", "English")), []);
  assert.deepEqual(filterCreatorDirectory([], "LIVE", ""), []);
});

test("actual creator availability and requested modes remain independent of live or badge state", () => {
  assert.deepEqual(creatorCallModes(profiles[0]), ["AUDIO", "VIDEO"]);
  assert.deepEqual(creatorCallModes(profiles[1]), []);
  assert.deepEqual(creatorCallModes(profiles[2]), ["AUDIO"]);
  assert.deepEqual(creatorCallModes({ ...profiles[1], celebrityApproved: true, liveRoom }), []);
  for (const presence of ["BUSY", "DO_NOT_DISTURB", "AWAY", "OFFLINE", "UNKNOWN"]) {
    assert.deepEqual(creatorCallModes({ ...profiles[0], presence }), []);
  }
});

test("country grouping only uses the explicitly shared coarse code; older or hidden responses unavailable",()=>{
 const rows=[{...profiles[0],publicCountryCode:"IN"},{...profiles[1],publicCountryCode:"US"},{...profiles[2],showLocation:true,publicCountryCode:"+91"}];
 assert.deepEqual(rows.map(creatorCountry),["unknown","US","unknown"]);
 assert.deepEqual(ids(filterCreatorCountry(rows,"US")),["2"]);
 assert.deepEqual(ids(filterCreatorCountry(rows,"unknown")),["1","3"]);
 assert.equal(creatorCountry(profiles[1]),"unknown");
});
test("directory results reject stale account, generation and follow mutation revisions",()=>{
 const request={scope:1,sequence:2,token:"session-a"};
 assert.equal(directoryResponseCurrent(request,{...request}),true);
 for(const current of [{...request,scope:2},{...request,sequence:3},{...request,token:"session-b"}])assert.equal(directoryResponseCurrent(request,current),false);
});
test("connect directory excludes other categories and ended rooms while keeping its language",()=>{
 const room={id:"connect",category:"CONNECT_ROOMS",status:"LIVE",language:"Telugu"};
 const data=[room,{...room,id:"english",language:"English"},{...room,id:"flirt",category:"FLIRT_LOUNGE_18_PLUS"},{...room,id:"ended",status:"ENDED"}];
 assert.deepEqual(ids(connectRoomRows(data)),["connect","english"]);
 assert.deepEqual(ids(connectRoomRows(data,"Telugu")),["connect"]);
});
test("room back preserves its original directory and profile details do not place a call",async()=>{
 const app=await readFile(new URL("../App.tsx",import.meta.url),"utf8");
 const directory=await readFile(new URL("../src/ConnectRoomDirectory.tsx",import.meta.url),"utf8");
 assert.match(directory,/getLiveRooms\(target,undefined,'CONNECT_ROOMS',activeController.signal\)/);
 assert.match(app,/roomReturnRef.current=screen; const request=/);
 assert.match(app,/setScreen\(roomReturnRef.current\)/);
 assert.match(creatorScreen,/onPress=\{\(\)=>setDetailId\(item.id\)\}/);
 assert.match(creatorScreen,/setDetailId\(null\);return true/);
});

test("Connect reference layout uses two real guest seats, overflow on a legacy server and responsive columns",async()=>{
 const speakers=[{role:"HOST",user:{id:"host"},joinedAt:"1"},{role:"LISTENER",user:{id:"listener"},joinedAt:"2"},{role:"SPEAKER",user:{id:"a"},joinedAt:"3"},{role:"SPEAKER",user:{id:"b"},joinedAt:"4"},{role:"SPEAKER",user:{id:"c"},joinedAt:"5"}];
 assert.deepEqual(connectRoomGuests(speakers,"host").map(p=>p.user.id),["a","b","c"]);
 assert.equal(connectRoomSpeakerCapacity(3),3); assert.equal(connectRoomSpeakerCapacity(undefined),6); assert.equal(connectRoomSpeakerCapacity(6),6);
 assert.equal(connectRoomColumns(280,1),1);assert.equal(connectRoomColumns(330,1),2);assert.equal(connectRoomColumns(700,1.5),1);
 const directory=await readFile(new URL("../src/ConnectRoomDirectory.tsx",import.meta.url),"utf8");
 const stage=await readFile(new URL("../src/ConnectRoomDetail.tsx",import.meta.url),"utf8");
 const app=await readFile(new URL("../App.tsx",import.meta.url),"utf8");
 assert.match(directory,/connectRoomGuests\(room.speakers,room.host.id\).slice\(0,2\)/);
 assert.match(directory,/variant="portrait"/); assert.match(directory,/>Join Room<\/Text>/);
 assert.match(stage,/const slots=\[guests\[0\]\?\?null,guests\[1\]\?\?null\]/);
 assert.match(stage,/const overflow=guests.slice\(2\)/);
 assert.match(stage,/room.speakerCapacity/);assert.match(stage,/maxSpeakers=\{capacity\} waitlist mediaReady=\{media\}/);
 assert.match(stage,/room.provider==="LIVEKIT_LOCAL"/);assert.match(stage,/Room chat · Audio unavailable/);
 assert.match(stage,/getMemberFollow\(session,room.host.id\)/);
 assert.match(stage,/<RoomChat[^>]*isMember=\{Boolean\(member\)\}/);assert.match(stage,/<Modal visible=\{exit\}/);
 assert.match(stage,/if\(host\)onEnd\(\);else onLeave\(\)/);
 assert.doesNotMatch(stage,/RoomGifts|sendGift|priority|rankings|timer|pricePerMinute|Unlock/i);
 assert.match(app,/activeRoom.category === "CONNECT_ROOMS" && session \? <ConnectRoomDetail/);
 assert.match(app,/roomCategoryPage = session \? <ConnectRoomDirectory/);
});

test("Celebrity Connect puts country choices before search and uses the approved profile image with a real avatar overlap", () => {
  const header = creatorScreen.slice(creatorScreen.indexOf("const header ="), creatorScreen.indexOf("const empty ="));
  assert.match(header,/Celebrity Connect[\s\S]*celebrity-countries[\s\S]*celebrity-search/);
  assert.doesNotMatch(header,/celebrity-connect\.jpg|styles\.hero/);
  assert.match(creatorScreen,/resolveAvatarImageSource\(avatarUrl\)/);
  assert.match(creatorScreen,/CreatorCover avatarUrl=\{item\.avatarUrl\}/);
  assert.doesNotMatch(creatorScreen,/blurRadius|followerCount/);
  assert.match(creatorScreen,/overlap: \{ marginTop: -50/);
});

test("QA preview does not grant a public badge, gallery, Follow privilege or a live indicator", () => {
  assert.match(creatorScreen,/!isQaOnly && item\.celebrityApproved === true/);
  assert.match(creatorScreen,/!detail\.featuredCelebrity && detail\.celebrityApproved/);
  assert.match(creatorScreen,/item\.followUnavailable && !item\.isFollowing/);
  assert.match(creatorScreen,/discoveryAvailable && item\.liveRoom \? <View style=\{styles.coverLive\}/);
  assert.match(creatorScreen,/const statusText = presenceLabel\(item.presence\)/);
});

test("creator profile has its own About view and Back retains country, search and category", () => {
  const profile = creatorScreen.slice(creatorScreen.indexOf("if (detailId) return"),creatorScreen.indexOf('testID="celebrity-directory"'));
  assert.match(profile,/celebrity-profile[\s\S]*Back to creators[\s\S]*setDetailId\(null\)/);
  assert.doesNotMatch(profile,/setCountry|setFilter|setQuery|onCall\(/);
  assert.match(creatorScreen,/inProfile \? <View style=\{styles.about\}>[\s\S]*>About</);
});

test("personal call controls state missing rates per mode and cannot inherit random pricing", () => {
  const controls = creatorScreen.slice(creatorScreen.indexOf("modes.map(mode"),creatorScreen.indexOf("The creator must accept your call"));
  assert.match(controls,/Audio Call[\s\S]*Video Call[\s\S]*Rate unavailable/);
  assert.doesNotMatch(controls,/ratesPerMinute|randomConnect|UCoins|unlock/i);
});
