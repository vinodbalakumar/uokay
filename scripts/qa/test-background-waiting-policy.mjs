import assert from "node:assert/strict";
import { validWaitingBinding, waitingRoomOriginFor } from "../../apps/api/src/background-waiting-policy.ts";
const now=100000;
const base={ enabled:true, providerReady:true, deliveryProven:true, now, expectedMode:"AUDIO", receiverId:"u",sessionId:"s",installationId:"i",
 lease:{userId:"u",sessionId:"s",installationId:"i",waitingLeaseId:"w",waitingMode:"AUDIO",waitingTokenHash:"hash",issuedAt:now-50000,expiresAt:now+50000,revokedAt:null},
 registration:{userId:"u",sessionId:"s",installationId:"i",tokenHash:"hash",updatedAt:now-60000,authorized:true,sessionRevoked:false,sessionExpiresAt:now+60000},
 receiver:{waitingLeaseId:"w",waitingMode:"AUDIO",waitingExpiresAt:now-5000,activeAdult:true,manualOnline:true,modeAllowed:true}
};
assert.equal(validWaitingBinding(base),true,"explicit background lease survives expired foreground heartbeat lease only");
for(const p of [{enabled:false},{providerReady:false},{deliveryProven:false},{expectedMode:"VIDEO"},{sessionId:"other"},{installationId:"other"},{receiverId:"other"},{now:NaN}]) assert.equal(validWaitingBinding({...base,...p}),false,JSON.stringify(p));
for(const p of [{revokedAt:now},{waitingLeaseId:"other"},{waitingMode:"VIDEO"},{waitingTokenHash:"other"},{expiresAt:now},{issuedAt:now+1},{expiresAt:now+30*60000}]) assert.equal(validWaitingBinding({...base,lease:{...base.lease,...p}}),false,JSON.stringify(p));
for(const p of [{authorized:false},{sessionRevoked:true},{sessionExpiresAt:now},{tokenHash:"rotated"},{updatedAt:now},{installationId:"other"}]) assert.equal(validWaitingBinding({...base,registration:{...base.registration,...p}}),false,JSON.stringify(p));
for(const p of [{activeAdult:false},{manualOnline:false},{modeAllowed:false},{waitingLeaseId:null},{waitingMode:"VIDEO"},{waitingExpiresAt:null}]) assert.equal(validWaitingBinding({...base,receiver:{...base.receiver,...p}}),false,JSON.stringify(p));
const call={receiverId:"u",receiverWaitingLeaseId:"private-lease",status:"RINGING"};
assert.deepEqual(waitingRoomOriginFor(call,"u"),{waitingRoomOrigin:true});
assert.deepEqual(waitingRoomOriginFor(call,"caller"),{});
assert.deepEqual(waitingRoomOriginFor({...call,status:"ACTIVE"},"u"),{waitingRoomOrigin:true});
assert.deepEqual(waitingRoomOriginFor({...call,status:"ENDED"},"u"),{});
assert.deepEqual(waitingRoomOriginFor({...call,receiverWaitingLeaseId:null},"u"),{});
console.log("Background Waiting Room exact binding, expiry, gate, and receiver-only metadata assertions PASS");
