import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { lockedNearbyCards, nearbyDeckIndex, NEARBY_PAID_PREVIEW_PATH } from "../src/nearby-paid-preview.ts";

const first={cardId:"a".repeat(43),matchScope:"CITY",imageState:"LOCKED_PLACEHOLDER",canUnlock:false};
const second={...first,cardId:"b".repeat(43),matchScope:"STATE"};
const response={status:"READY",cards:[first,second],canUnlock:false};
const screen=readFileSync(new URL("../src/NearbyFriendsScreen.tsx",import.meta.url),"utf8");
const deck=readFileSync(new URL("../src/NearbyRevealCarousel.tsx",import.meta.url),"utf8");
const api=readFileSync(new URL("../src/services/api.ts",import.meta.url),"utf8");
const app=readFileSync(new URL("../App.tsx",import.meta.url),"utf8");

test("hard-off, error, empty, missing flags and unknown states never render a paid preview",()=>{
  for(const value of [null,{},undefined,{status:"UNAVAILABLE",cards:[],canUnlock:false},
    {status:"LOCATION_REQUIRED",cards:[first],canUnlock:false},{status:"NO_MATCHES",cards:[first],canUnlock:false},
    {...response,status:"UNKNOWN"},{...response,cards:[]},{...response,canUnlock:true},
    {status:"READY",cards:[first]}])assert.deepEqual(lockedNearbyCards(value),[]);
});
test("only server READY with opaque placeholder cards can be rendered",()=>{
  const parsed=lockedNearbyCards(response);assert.deepEqual(parsed,[first,second]);
  assert.notEqual(parsed,response.cards);assert.notEqual(parsed[0],first);
  assert.equal(NEARBY_PAID_PREVIEW_PATH,"/api/v1/discovery/nearby-paid-preview");
});
test("unexpected identifying fields including URLs invalidate the entire deck",()=>{
  for(const field of ["avatarUrl","photo","profileId","userId","nickname","bio","location","distance","url","price","profile","coordinate","age"]) {
    assert.deepEqual(lockedNearbyCards({...response,cards:[first,{...second,[field]:"untrusted"}]}),[]);
    assert.deepEqual(lockedNearbyCards({...response,[field]:"untrusted"}),[]);
  }
});
test("unsafe token, scope, paid state, image state, duplicate or oversized decks fail closed",()=>{
  for(const card of [{...first,cardId:"profile-1"},{...first,cardId:"?"+"a".repeat(42)},{...first,matchScope:"EXACT"},{...first,imageState:"UNBLURRED"},{...first,canUnlock:true}]) {
    assert.deepEqual(lockedNearbyCards({...response,cards:[card]}),[]);
  }
  assert.deepEqual(lockedNearbyCards({...response,cards:[first,first]}),[]);
  assert.deepEqual(lockedNearbyCards({...response,cards:Array.from({length:26},(_,i)=>({...first,cardId:String(i).padStart(43,"a")}))}),[]);
});
test("horizontal page arithmetic clamps offsets and respects invalid widths",()=>{
  for(const [offset,width,count,expected] of [[-100,320,3,0],[0,320,3,0],[320,320,3,1],[640,320,3,2],[900,320,3,2],[10,0,3,0],[NaN,320,3,0]]) {
    assert.equal(nearbyDeckIndex(offset,width,count),expected);
  }
});
test("only a server-authenticated GET can feed the deck, no raw response retained or purchase/reveal action",()=>{
  const method=api.slice(api.indexOf("export async function getNearbyPaidPreview"),api.indexOf("export function getOfflineRecommended"));
  assert.match(method,/lockedNearbyCards\(await request<unknown>\(NEARBY_PAID_PREVIEW_PATH/);
  assert.match(method,/accessToken\(session\)/);assert.match(method,/Cache-Control":"no-store"/);
  assert.doesNotMatch(method,/POST|PUT|DELETE|cardId/);
  assert.match(deck,/resolvedSession\.current!==session/);assert.match(deck,/controller\.abort\(\)/);
  assert.match(deck,/cards\.length===0\)return null/);assert.match(deck,/horizontal pagingEnabled/);
  assert.match(deck,/nearby-reveal-previous/);assert.match(deck,/nearby-reveal-next/);
  assert.match(deck,/sizes\.touchTarget/);assert.match(deck,/no-hide-descendants/);
  assert.match(deck,/Generic placeholder\. Profile reveal is not available yet\./);
  assert.doesNotMatch(deck,/Image source|ProfileAvatar|imageUri|avatarUrl|\.cardId|onUnlock|onReveal|onPurchase/);
  assert.match(screen,/<NearbyRevealSection key=\{props\.revealSession\.user\.id\}/);
  assert.match(app,/revealSession=\{screen === "friends" && appIsForeground \? session : null\}/);
});
