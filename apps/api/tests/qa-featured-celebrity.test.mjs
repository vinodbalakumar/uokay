import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import test from "node:test";

// Run with node --experimental-strip-types --test. No real credentials, DB or Nest bootstrap.
const fixture = "data:text/javascript," + encodeURIComponent(`
  export const configuration = { nodeEnv: "development", qaOtpCredentialsFile: "fixture", qaOtpOwnerAdminId: "owner" };
  export const bindings = [];
  export async function readQaOtpCredentials() {
    if (configuration.qaOtpCredentialsFile !== "fixture") throw Error("unavailable");
    return bindings;
  }
  export class ForbiddenException extends Error {}
`);
const hooks = registerHooks({
  resolve(specifier, context, next) {
    if (["./config.js", "./qa-otp-credentials.js", "@nestjs/common"].includes(specifier))
      return { shortCircuit: true, url: fixture };
    return next(specifier.startsWith("./") ? specifier.replace(/\.js$/, ".ts") : specifier, context);
  },
});
const { configuration, bindings } = await import(fixture);
const { getQaOtpAdminTarget } = await import("../src/qa-otp-admin-authorization.ts");
const { qaFeaturedTarget, getQaFeaturedCelebrities, mergeFeaturedProfiles } = await import("../src/qa-featured-celebrity.ts");
hooks.deregister();

function setup() {
  process.env.NODE_ENV = "development";
  process.env.QA_FEATURED_CELEBRITY_ENABLED = "true";
  configuration.qaOtpCredentialsFile = "fixture";
  const accounts = ["1680", "1681", "1682"].map(suffix => ({
    id: "id-" + suffix, phoneE164: getQaOtpAdminTarget(suffix).phoneE164, nickname: "QA",
    status: "ACTIVE", dateOfBirth: new Date("1990-01-01"), qaTestAccount: true,
    isDevelopmentSeed: false, acceptedTermsAt: new Date(), acceptedPrivacyAt: new Date(),
    featuredCelebrityQa: true, celebrityApproved: false, showLocation: false,
    initiatedCalls: [], receivedCalls: [], languages: [], lastSeenAt: new Date(),
  }));
  bindings.splice(0, bindings.length, ...accounts.map(({id, phoneE164}) => ({userId:id, phoneE164})));
  const [first, second, viewer] = accounts;
  const blocks = [];
  const db = {
    user: { findUnique: async ({where}) => accounts.find(a => a.id === where.id || a.phoneE164 === where.phoneE164) },
    userBlock: { findFirst: async ({where}) => blocks.find(([from,to]) =>
      where.OR.some(b => b.blockerId === from && b.blockedId === to)) },
    creatorFollow: { findUnique: async ({where}) => where.followerId_creatorId.creatorId === second.id ? {followerId:viewer.id} : null },
  };
  const list = (id = viewer.id) => getQaFeaturedCelebrities(db, id);
  return { first, second, viewer, list, blocks };
}

test("designation permits exactly two bound accounts and only the configured owner", async () => {
  const {first,second,viewer} = setup();
  for (const account of [first,second]) {
    assert.equal(await qaFeaturedTarget(account,"owner"),true);
    assert.equal(await qaFeaturedTarget(account,"other"),false);
  }
  assert.equal(await qaFeaturedTarget(viewer,"owner"),false);
  const impostor = {...second, phoneE164: "+14155551681"};
  bindings[1].phoneE164 = impostor.phoneE164;
  assert.equal(await qaFeaturedTarget(impostor,"owner"),false);
});

test("both appear once, no room, private binding, location or production designation", async () => {
  const {first,second,list} = setup();
  second.receivedCalls.push({id:"active"});
  const results = await list();
  assert.deepEqual(results.map(p=>p.id),[first.id,second.id]);
  assert.equal(results[1].isFollowing,true);
  assert.equal(results[1].presence,"BUSY");
  for (const p of results) {
    assert.equal(p.liveRoom,null);
    assert.equal(p.celebrityApproved,false);
    assert.equal(p.featuredCelebrity,true);
    assert.equal(p.followUnavailable,true);
    assert.equal(p.publicCountryCode,null);
    assert.equal("phoneE164" in p,false);
    assert.equal("qaTemporary" in p,false);
  }
});

test("revocation, self, either block direction and production designation suppress QA promotion", async () => {
  const {first,second,viewer,list,blocks} = setup();
  assert.deepEqual((await list(first.id)).map(p=>p.id),[second.id]);
  blocks.push([first.id,viewer.id],[viewer.id,second.id]);
  assert.deepEqual(await list(),[]);
  blocks.length = 0;
  second.featuredCelebrityQa = false;
  assert.deepEqual((await list()).map(p=>p.id),[first.id]);
  first.celebrityApproved = true;
  assert.deepEqual(await list(),[]);
  assert.equal(await qaFeaturedTarget(first,"owner"),false);
});

test("adult, active, explicit QA, consent and non-seed checks apply to both sides", async () => {
  for (const patch of [{status:"SUSPENDED"},{dateOfBirth:null},{dateOfBirth:new Date()},
    {qaTestAccount:false},{acceptedTermsAt:null},{acceptedPrivacyAt:null},{isDevelopmentSeed:true}]) {
    const {first,second,viewer,list} = setup();
    Object.assign(second,patch);
    assert.equal(await qaFeaturedTarget(second,"owner"),false);
    assert.deepEqual((await list()).map(p=>p.id),[first.id]);
    Object.assign(viewer,patch);
    assert.deepEqual(await list(),[]);
  }
});

test("missing or mismatched binding, enrollment, disabled and production fail closed", async () => {
  const {second,list} = setup();
  bindings[1].enrollment = true;
  assert.equal(await qaFeaturedTarget(second,"owner"),false);
  bindings[2].userId = "someone-else";
  assert.deepEqual(await list(),[]);
  for (const mode of ["missing","off","production"]) {
    setup();
    if (mode === "missing") configuration.qaOtpCredentialsFile = "missing";
    if (mode === "off") delete process.env.QA_FEATURED_CELEBRITY_ENABLED;
    if (mode === "production") process.env.NODE_ENV = "production";
    assert.deepEqual(await list(),[]);
    assert.equal(await qaFeaturedTarget(second,"owner"),false);
  }
});

test("merging retains genuine room, normal ordering, exclusions and limit", async () => {
  const {list} = setup();
  const [a,b] = await list();
  const ordinary = {id:"ordinary"};
  const genuine = {id:b.id, liveRoom:{id:"verified"}, qaTemporary:true};
  const profiles = [ordinary,genuine];
  assert.deepEqual(mergeFeaturedProfiles(profiles,[a,b],new Set(),3),[a,{...genuine,featuredCelebrity:true},ordinary]);
  assert.deepEqual(mergeFeaturedProfiles(profiles,[a,b],new Set([a.id]),1),[{...genuine,featuredCelebrity:true}]);
  assert.deepEqual(mergeFeaturedProfiles(profiles,[],new Set(),3),profiles);
});

test("admin QA path uses the owner guard, guarded transition and audit without public approval", () => {
  const source = readFileSync(new URL("../src/admin.controller.ts", import.meta.url),"utf8");
  const path = source.slice(source.indexOf("if (qaFeatured)"),source.indexOf("if (body.approved &&",source.indexOf("if (qaFeatured)")));
  assert.match(path,/qaFeaturedTarget\(user, admin.sub\)[\s\S]*updatedAt:user.updatedAt[\s\S]*data:\{featuredCelebrityQa:body.approved\}/);
  assert.match(path,/adminAuditLog.create[\s\S]*QA_FEATURED_CELEBRITY_APPROVED[\s\S]*QA_FEATURED_CELEBRITY_REVOKED/);
  assert.doesNotMatch(path,/data:\{celebrityApproved/);
});
