import test from "node:test";
import assert from "node:assert/strict";
import { authorizedNativePushEvents, canOpenIncomingCall, createNotificationResponseGate, incomingCallNotificationId, nativePushRegistrationReceipt } from "../src/incoming-call-push-policy.ts";
const id="11111111-1111-4111-8111-111111111111";
const data={event:"INCOMING_CALL",route:"call",callId:id};
const n=(trigger, payload)=>({request:{trigger,content:{data:payload}}});
test("routes only an OS remote call notification with a valid exact call ID",()=>{
  assert.equal(incomingCallNotificationId(n({type:"push"},data)),id);
  assert.equal(incomingCallNotificationId(n({type:"push",payload:{aps:{alert:{}},...data}},undefined)),id);
  for(const payload of [{...data,callId:"bad"},{...data,route:"favourites"},{...data,event:"FAVOURITE_AVAILABLE"},null]) assert.equal(incomingCallNotificationId(n({type:"push"},payload)),null);
  assert.equal(incomingCallNotificationId(n({type:"local"},data)),null);
});
test("never opens a stale, outgoing, terminal, wrong-account or different ringing call",()=>{
  const ring={id,status:"RINGING",direction:"INCOMING"};
  assert.equal(canOpenIncomingCall(id,"a","a",ring),true);
  for(const current of [null,{...ring,id:"other"},{...ring,status:"ACTIVE"},{...ring,direction:"OUTGOING"},{...ring,status:"MISSED"}]) assert.equal(canOpenIncomingCall(id,"a","a",current),false);
  assert.equal(canOpenIncomingCall(id,"a","b",ring),false);
});
test("favorite and incoming notification permissions remain independent",()=>{
  assert.deepEqual(authorizedNativePushEvents(false,false),[]);
  assert.deepEqual(authorizedNativePushEvents(true,false),["FAVOURITE_AVAILABLE"]);
  assert.deepEqual(authorizedNativePushEvents(false,true),["INCOMING_CALL"]);
  assert.deepEqual(authorizedNativePushEvents(true,true),["FAVOURITE_AVAILABLE","INCOMING_CALL"]);
});

test("registration receipt binds exact install and genuine server ID; old server acknowledgment remains usable",()=>{
  const install="183814bf-15ed-4d09-984f-e461d79a7523";
  assert.deepEqual(nativePushRegistrationReceipt({registered:true,registrationId:id},install),{registered:true,installationId:install,registrationId:id});
  assert.deepEqual(nativePushRegistrationReceipt({registered:true},install),{registered:true,installationId:install});
  for(const response of [null,{registered:false},{registered:true,registrationId:"made-up"},{registered:true,registrationId:null}])assert.equal(nativePushRegistrationReceipt(response,install),null);
  assert.equal(nativePushRegistrationReceipt({registered:true,registrationId:id},"unknown"),null);
});
test("a cold-start response may route once after initial session restore, never twice across listener and persisted response",()=>{
  const gate=createNotificationResponseGate(()=>1000);
  const initial=gate.enter(null);assert.equal(initial.clearStored,false);assert.equal(initial.readStored,false);assert.equal(gate.claim(initial,"message"),false);
  gate.leave(initial);
  const ticket=gate.enter("a");assert.equal(ticket.readStored,true);assert.equal(gate.claim(ticket,"message"),true);assert.equal(gate.claim(ticket,"message"),false);
  gate.leave(ticket);
  const refreshed=gate.enter("a");assert.equal(gate.claim(refreshed,"message"),false);assert.equal(gate.claim(ticket,"different"),false);
  assert.equal(gate.claim(refreshed,"new-message"),true);
});
test("logout and account transition invalidate pending callbacks and never read prior account's persisted response",()=>{
  const gate=createNotificationResponseGate(()=>1000);
  const first=gate.enter("a");assert.equal(gate.claim(first,"old-push"),true);
  const logout=gate.enter(null);assert.equal(logout.clearStored,true);assert.equal(gate.current(first),false);
  const userB=gate.enter("b");assert.equal(userB.readStored,false);assert.equal(userB.clearStored,true);assert.equal(gate.claim(userB,"old-push"),false);
  assert.equal(gate.claim(first,"another"),false);assert.equal(gate.claim(userB,"new-push"),true);
  gate.leave(userB);assert.equal(gate.current(userB),false);
});
