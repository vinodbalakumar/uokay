import assert from "node:assert/strict";
import { permitsBackgroundDirectCall, planBackgroundCallDelivery, BACKGROUND_CALL_MAX_LEASE_MS } from "../../apps/api/src/background-call-eligibility.ts";
const now = 100000;
const base = {
  enabled: true, providerDeliveryProven: true, providerReady: true,
  directKnownPeer: true, callerForegroundEligible: true, blocked: false, busy: false,
  receiverActiveAdult: true, modeEnabled: true, presenceAllowsIncoming: true, now,
  receiverId: "receiver",
  lease: { explicitOptIn: true, userId: "receiver", sessionId: "session", installationId: "install", issuedAt: now-1, expiresAt: now+20000 },
  registration: { userId: "receiver", sessionId: "session", installationId: "install", incomingAuthorized: true, sessionRevoked: false, sessionExpiresAt: now+30000, updatedAt: now },
};
assert.equal(permitsBackgroundDirectCall(base), true);
for (const key of ["enabled", "providerDeliveryProven", "providerReady", "directKnownPeer", "callerForegroundEligible", "receiverActiveAdult", "modeEnabled", "presenceAllowsIncoming"]) {
  assert.equal(permitsBackgroundDirectCall({...base,[key]:false}),false,key);
}
for (const key of ["blocked","busy"]) assert.equal(permitsBackgroundDirectCall({...base,[key]:true}),false,key);
for (const patch of [{lease:null},{registration:null}]) assert.equal(permitsBackgroundDirectCall({...base,...patch}),false);
for (const p of [{explicitOptIn:false},{sessionId:"other"},{installationId:"other"},{userId:"other"},{expiresAt:now},{issuedAt:now+1},{expiresAt:now+BACKGROUND_CALL_MAX_LEASE_MS}]) assert.equal(permitsBackgroundDirectCall({...base,lease:{...base.lease,...p}}),false);
for (const p of [{incomingAuthorized:false},{sessionRevoked:true},{sessionExpiresAt:now},{sessionId:"other"},{installationId:"other"},{userId:"other"},{updatedAt:now-2}]) assert.equal(permitsBackgroundDirectCall({...base,registration:{...base.registration,...p}}),false);
const call = {id:"call",receiverId:"receiver",status:"RINGING",createdAt:now-100};
const row=planBackgroundCallDelivery(base,call,"reg");
assert.equal(row.idempotencyKey,"incoming:call:reg");
assert.equal(row.expiresAt.getTime(),now+20000);
assert.equal(planBackgroundCallDelivery(base,{...call,status:"ACTIVE"},"reg"),null);
assert.equal(planBackgroundCallDelivery(base,{...call,receiverId:"other"},"reg"),null);
assert.equal(planBackgroundCallDelivery(base,{...call,createdAt:now-30000},"reg"),null);
assert.equal(planBackgroundCallDelivery({...base,providerDeliveryProven:false},call,"reg"),null);
console.log("Background-call lease and queue planner: all assertions passed; no network, database or provider calls.");
