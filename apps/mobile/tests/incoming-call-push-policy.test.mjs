import test from "node:test";
import assert from "node:assert/strict";
import { authorizedNativePushEvents, canOpenIncomingCall, incomingCallNotificationId } from "../src/incoming-call-push-policy.ts";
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
