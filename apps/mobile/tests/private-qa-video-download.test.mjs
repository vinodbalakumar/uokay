import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { prepareVerifiedPrivateMedia } from "../src/private-qa-video-download.ts";
import { fetchWithSessionRefresh } from "../src/session-http.ts";

const contents = new Uint8Array([11,22,33,44]);
const sha = (data) => createHash("sha256").update(data).digest("hex").toUpperCase();
const metadata = { bytes: 4, contentType: "video/mp4", sha256: sha(contents) };
const headers = { "content-length": "4", "content-type": "video/mp4", etag: `"${metadata.sha256}"` };
function fixture() {
  let created = 0, removed = 0, written = 0;
  const files = [];
  return { get created(){ return created; }, get removed(){ return removed; }, get written(){ return written; }, files,
    create(){
      const file = { uri: `file:///private/qa-test-${++created}.mp4`, data: null, deleted: false };
      files.push(file);
      return {
        uri: file.uri,
        async write(data){ file.data = data.slice(); ++written; },
        size: () => file.data?.length ?? 0,
        sha256: async () => sha(file.data),
        release(){ if (!file.deleted) { file.deleted = true; ++removed; } },
      };
    },
  };
}
const ok = (data=contents, customHeaders=headers) => new Response(data,{status:200,headers:customHeaders});

test("an expired bearer is refreshed once before verified local playback; a second watch creates a new file", async () => {
  const disk=fixture(), used=[];
  let refreshes=0;
  const fetchAttempt = async token => { used.push(token); return token==="expired" ? new Response("denied",{status:401}) : ok(); };
  const refresh = async()=>{refreshes++;return {accessToken:"renewed"};};
  const firstResponse=await fetchWithSessionRefresh(fetchAttempt,"expired",refresh);
  const first=await prepareVerifiedPrivateMedia(firstResponse,metadata,()=>disk.create());
  assert.deepEqual(used,["expired","renewed"]); assert.equal(refreshes,1);
  assert.equal(first.uri,"file:///private/qa-test-1.mp4");
  first.release(); first.release(); assert.equal(disk.removed,1);
  const next=await prepareVerifiedPrivateMedia(await fetchAttempt("renewed"),metadata,()=>disk.create());
  assert.notEqual(next.uri,first.uri); assert.equal(disk.created,2);
  next.release(); assert.equal(disk.removed,2);
});

test("persistent unauthorized, forbidden, partial and wrong metadata responses never create a file", async () => {
  const disk=fixture();
  const denied=await fetchWithSessionRefresh(async()=>new Response("denied",{status:401}),"expired",async()=>null);
  for (const response of [denied,new Response("denied",{status:403}),new Response(contents,{status:206,headers}),
    ok(contents,{...headers,"content-length":"5"}),ok(contents,{...headers,etag:'"wrong"'}),ok(contents,{...headers,"content-type":"text/html"})]) {
    await assert.rejects(prepareVerifiedPrivateMedia(response,metadata,()=>disk.create()),/could not be downloaded safely/);
  }
  assert.equal(disk.created,0);
});

test("truncated or oversized response rejected before cache creation",async()=>{
  const disk=fixture();
  await assert.rejects(prepareVerifiedPrivateMedia(ok(new Uint8Array([1,2,3])),metadata,()=>disk.create()));
  await assert.rejects(prepareVerifiedPrivateMedia(ok(new Uint8Array([1,2,3,4,5])),metadata,()=>disk.create()));
  assert.equal(disk.created,0);
});

test("wrong file digest is deleted and cannot reach native player",async()=>{
  const disk=fixture();
  await assert.rejects(prepareVerifiedPrivateMedia(ok(new Uint8Array([4,3,2,1])),metadata,()=>disk.create()));
  assert.equal(disk.created,1); assert.equal(disk.written,1); assert.equal(disk.removed,1);
});

test("abort before request body or during file write yields no playable media",async()=>{
  const disk=fixture(), cancelled=new AbortController();
  cancelled.abort();
  await assert.rejects(prepareVerifiedPrivateMedia(ok(),metadata,()=>disk.create(),cancelled.signal));
  assert.equal(disk.created,0);
  const duringWrite=new AbortController();
  await assert.rejects(prepareVerifiedPrivateMedia(ok(),metadata,()=>{
    const file=disk.create();
    return {...file,write:async data=>{await file.write(data); duringWrite.abort();}};
  },duringWrite.signal));
  assert.equal(disk.created,1); assert.equal(disk.removed,1);
});
