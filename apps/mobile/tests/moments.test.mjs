import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { momentsApi, momentsEnabled, callMode } from "../src/services/moments.ts";

const origin = "http://127.0.0.1:8080";
const item = { id: randomUUID(), creatorId: randomUUID(), kind:"PREMIUM", priceUCoins:5, locked:true };
const granted = { ...item, locked:false };
function harness() {
  const log = [], responses = [];
  const controller = new AbortController();
  const api = momentsApi(true,"synthetic",origin,"qa", async (url, init) => {
    log.push({ url, init });
    const response = responses.shift();
    assert(response);
    return { url, status:200, redirected:false, json:async () => ({ data:response.data }), ...response };
  }, controller.signal);
  return { api, log, responses, controller };
}

test("QA only and pinned to loopback or Android emulator host", () => {
  assert(momentsEnabled(true,"synthetic",origin));
  assert(momentsEnabled(true,"synthetic","http://10.0.2.2:8080"));
  assert(!momentsEnabled(false,"synthetic",origin));
  assert(!momentsEnabled(true,undefined,origin));
  for (const bad of ["https://example.com",origin+"/path",origin+"@example.com",origin+"0"])
    assert(!momentsEnabled(true,"synthetic",bad));
});

test("reject invalid price, path, kind, duplicate IDs and locked free cards", async () => {
  const { api, responses, log } = harness();
  for (const change of [{priceUCoins:1},{id:"../full"},{kind:"NEW"},{kind:"FREE",priceUCoins:0}]) {
    responses.push({data:{stories:[],posts:[{...item,...change}]}});
    await assert.rejects(api.list());
  }
  responses.push({data:{stories:[],posts:[item,item]}});
  await assert.rejects(api.list());
  await assert.rejects(api.media({...item,id:"//example.com"}));
  assert.equal(log.length,5);
});

test("locked preview stays private until matching entitlement and survives server refresh", async () => {
  const { api, responses, log } = harness();
  const png = new Uint8Array(80);
  png.set([137,80,78,71,13,10,26,10,0,0,0,13,73,72,68,82,0,0,0,64,0,0,0,64]);
  const image = {headers:new Headers({"content-type":"image/png","content-length":"80","cache-control":"private, no-store"}),
    arrayBuffer:async () => png.buffer};
  responses.push({data:{stories:[],posts:[{...item,url:"https://example.com",latitude:3}]}},image,
    {status:400},{data:{...granted,id:randomUUID()}},{data:item},{data:granted},image,{data:{stories:[],posts:[granted]}});
  const locked = (await api.list()).posts[0];
  assert.deepEqual(locked,item);
  assert.match(await api.media(locked), /^data:image\/png;base64,/);
  assert.equal(log[1].url,origin+"/api/v1/feed/"+item.id+"/preview");
  for (let i=0;i<3;i++) await assert.rejects(api.unlock(locked));
  assert(log.every(r=>!r.url.endsWith("/full")));
  const result = await api.unlock(locked);
  assert.equal(log.at(-1).init.body,"{}");
  await api.media(result);
  assert(log.at(-1).url.endsWith("/full"));
  assert.deepEqual((await api.list()).posts,[granted]);
  assert(log.every(r=>r.init.headers.Authorization==="Bearer qa" && r.init.redirect==="error"));
});

test("redirect, invalid PNG, no cache protection, expired and signed out fail closed", async () => {
  const {api,responses,controller} = harness();
  for (const bad of [{redirected:true},{status:404},{headers:new Headers()},
    {headers:new Headers({"content-type":"image/png","content-length":"80","cache-control":"no-store"}),arrayBuffer:async()=>new ArrayBuffer(80)}]) {
    responses.push(bad);
    await assert.rejects(api.media(granted));
  }
  controller.abort();
  responses.push({data:{stories:[],posts:[granted]}});
  await assert.rejects(api.list());
});

test("reports reference the post and blocks reference the creator", async () => {
  const {api,responses,log} = harness();
  responses.push({data:{received:true}},{data:{blocked:true}});
  await api.report(item.id);
  await api.block(item.creatorId);
  assert.equal(log[0].url,origin+"/api/v1/feed/"+item.id+"/report");
  assert.equal(log[1].url,origin+"/api/v1/safety/blocks/"+item.creatorId);
});

test("call requires exact available mode, presence and enabled preference", () => {
  const p={online:true,presence:"AVAILABLE",callAvailability:"VIDEO",videoCallsEnabled:true};
  assert.equal(callMode(p),"VIDEO");
  assert.equal(callMode({...p,callAvailability:"AUDIO",audioCallsEnabled:true}),"AUDIO");
  for (const change of [{online:false},{presence:"BUSY"},{presence:"UNKNOWN"},{videoCallsEnabled:false},{callAvailability:null}])
    assert.equal(callMode({...p,...change}),null);
  assert.equal(callMode(),null);
});

test("UI keeps consent, session teardown and native media isolation", () => {
  const source=readFileSync(new URL("../src/MomentsScreen.tsx",import.meta.url),"utf8");
  assert.match(source,/Unlock for 5 UCoins \(QA only\)/);
  assert.match(source,/Alert.alert\(title, detail,[\s\S]*Use|Use 5 UCoins[\s\S]*Alert.alert\(title, detail,[\s\S]*await api.unlock/);
  assert.match(source,/controller.abort\(\)/);
  assert.match(source,/feed.session !== session/);
  assert.doesNotMatch(source,/AsyncStorage|SecureStore|blurRadius|avatarUrl/);
});
