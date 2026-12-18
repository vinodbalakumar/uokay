import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { API_ROUTES } from "@uokay/contracts";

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
  assert.match(apiSource, /export function getCreatorDiscovery\(session: AuthSession, limit = 20\)/);
  assert.match(apiSource, /request<CreatorDiscoveryProfile\[]>\(`\$\{API_ROUTES\.creatorDiscovery\}\$\{query\}`/);
  assert.match(apiSource, /Math\.max\(1, Math\.min\(50, Math\.floor\(limit\)\)\)/);
});

test("creator application approval is not presented as identity verification", () => {
  assert.match(creatorScreen, /Application approved · not identity verified/);
  assert.doesNotMatch(creatorScreen, /verified badge|identity verified creator/i);
});

test("creator live badges and viewer counts come from the authenticated LiveKit-backed API", () => {
  assert.match(creatorScreen, /LIVE \{item\.liveRoom\.mediaMode\}/);
  assert.match(creatorScreen, /\{item\.liveRoom\.viewerCount\} watching · local LiveKit/);
  assert.match(creatorScreen, /Join Live/);
  assert.doesNotMatch(creatorScreen, /TEXT ROOM PREVIEW|members · chat only/);
});

test("available call actions remain visible when a creator also has a live broadcast", () => {
  const roomAndActionSource = /\{item\.liveRoom \? <View style=\{styles\.roomRow\}>[\s\S]*?<\/View> : null\}[\s\S]*?\{modes\.length && onCall \?/;
  assert.match(creatorScreen, roomAndActionSource);
  assert.ok(creatorScreen.includes("item.age}</Text>"));
  assert.ok(!creatorScreen.includes("item.age}+"));
});
