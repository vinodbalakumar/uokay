import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { callGiftItems,parsePendingCallGift,validCallGiftReceipt } from "../src/call-gifts.ts";
const catalog={available:true,items:[{code:"heart",label:"Heart",emoji:"❤️",credits:5},{code:"clap",label:"Clap",emoji:"👏",credits:10}],senderUnit:"DEMO_UCOINS",receiptUnit:"DEMO_UCOINS",redeemable:false,payoutAvailable:false};
const receipt={id:"receipt1",callId:"call1",senderId:"a",recipientId:"b",giftCode:"heart",senderPoints:5,recipientPoints:5,unit:"DEMO_UCOINS",redeemable:false,createdAt:"2026-12-24T11:00:00Z"};
test("only exact authorized server catalog permits gift choices",()=>{
 assert.deepEqual(callGiftItems(catalog),catalog.items);
 for(const change of [{available:false},{redeemable:true},{payoutAvailable:true},{senderUnit:"DIAMONDS"},{items:[catalog.items[0]]}])assert.deepEqual(callGiftItems({...catalog,...change}),[]);
 assert.deepEqual(callGiftItems({...catalog,items:[{...catalog.items[0],credits:6},catalog.items[1]]}),[]);
});
test("receipts must be exact call/pair and nonredeemable server accounting",()=>{
 assert.equal(validCallGiftReceipt(receipt,"call1","a","b"),true);
 assert.equal(validCallGiftReceipt(receipt,"call1","b","a"),true);
 for(const change of [{callId:"other"},{recipientId:"c"},{senderId:"b"},{recipientPoints:0},{unit:"DIAMONDS"},{redeemable:true}])assert.equal(validCallGiftReceipt({...receipt,...change},"call1","a","b"),false);
});
test("pending gift recovery binds recipient, code and replay key",()=>{
 const gift={recipientId:"b",giftCode:"heart",idempotencyKey:"same-uuid-1"};
 assert.deepEqual(parsePendingCallGift(JSON.stringify(gift),"b"),gift);
 for(const change of [{recipientId:"c"},{giftCode:"unknown"},{idempotencyKey:"bad"}])assert.throws(()=>parsePendingCallGift(JSON.stringify({...gift,...change}),"b"));
});
test("gift tray is active-call only, uses server availability and same durable key, real receipt display",()=>{
 const app=readFileSync(new URL("../App.tsx",import.meta.url),"utf8");
 const tray=readFileSync(new URL("../src/CallGiftTray.tsx",import.meta.url),"utf8");
 const api=readFileSync(new URL("../src/services/api.ts",import.meta.url),"utf8");
 assert.match(app,/call.status === "ACTIVE" && session && call.participant && call.participant.id !== session.user.id \? <CallGiftTray/);
 assert.match(tray,/if \(items.length === 0\) return null/);
 assert.match(tray,/pendingRef.current \?\? \{ recipientId: peerId, giftCode: code, idempotencyKey: randomUUID\(\)/);
 assert.ok(tray.indexOf("await SecureStore.setItemAsync")<tray.indexOf("await sendCallGift"));
 assert.ok(tray.indexOf("validCallGiftReceipt(receipt")<tray.indexOf("await SecureStore.deleteItemAsync"));
 assert.match(tray,/getCallGifts\(sessionRef.current, callId\)/);
 assert.match(tray,/latest.recipientPoints/);
 assert.match(api,/API_ROUTES.call\(callId\) \+ "\/gifts\/catalog"/);
 assert.match(api,/API_ROUTES.call\(callId\) \+ "\/gifts", \{ method: "POST", body: JSON.stringify\(payload\)/);
});
