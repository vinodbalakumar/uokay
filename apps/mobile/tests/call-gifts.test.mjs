import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { callGiftItems,canConfirmCallGift,mergeCallGiftReceipts,parsePendingCallGift,validCallGiftReceipt } from "../src/call-gifts.ts";
const catalog={available:true,items:[{code:"heart",label:"Heart",emoji:"❤️",credits:5},{code:"clap",label:"Clap",emoji:"👏",credits:10}],senderUnit:"DEMO_UCOINS",receiptUnit:"DEMO_UCOINS",redeemable:false,payoutAvailable:false};
const receipt={id:"receipt1",callId:"call1",senderId:"a",recipientId:"b",giftCode:"heart",senderPoints:5,recipientPoints:5,unit:"DEMO_UCOINS",redeemable:false,createdAt:"2026-12-24T11:00:00Z"};
test("only exact authorized nonredeemable server catalog permits gift choices",()=>{
 assert.deepEqual(callGiftItems(catalog),catalog.items);
 for(const change of [{available:false},{available:"true"},{redeemable:true},{payoutAvailable:true},{senderUnit:"DIAMONDS"},{items:[catalog.items[0]]},{items:[null,catalog.items[1]]}])assert.deepEqual(callGiftItems({...catalog,...change}),[]);
 assert.deepEqual(callGiftItems({...catalog,items:[{...catalog.items[0],credits:6},catalog.items[1]]}),[]);
 assert.deepEqual(callGiftItems({...catalog,items:[{...catalog.items[0],label:"Paid Heart"},catalog.items[1]]}),[]);
});
test("receipts must be exact call/pair and exact nonredeemable server accounting",()=>{
 assert.equal(validCallGiftReceipt(receipt,"call1","a","b"),true);
 assert.equal(validCallGiftReceipt(receipt,"call1","b","a"),true);
 for(const change of [{id:""},{callId:"other"},{recipientId:"c"},{senderId:"b"},{recipientPoints:0},{recipientPoints:10},{senderPoints:10},{giftCode:"clap"},{unit:"DIAMONDS"},{redeemable:true},{createdAt:null}]) assert.equal(validCallGiftReceipt({...receipt,...change},"call1","a","b"),false);
 assert.equal(validCallGiftReceipt({...receipt,senderId:"a",recipientId:"a"},"call1","a","a"),false);
});
test("pending gift recovery binds recipient, code and replay key",()=>{
 const gift={recipientId:"b",giftCode:"heart",idempotencyKey:"same-uuid-1"};
 assert.deepEqual(parsePendingCallGift(JSON.stringify(gift),"b"),gift);
 for(const change of [{recipientId:"c"},{giftCode:"unknown"},{idempotencyKey:"bad"},{idempotencyKey:null}])assert.throws(()=>parsePendingCallGift(JSON.stringify({...gift,...change}),"b"));
});
test("explicit confirmation checks actual media, balance, storage, selection and pending replay",()=>{
 const input={item:catalog.items[0],pending:null,mediaAvailable:true,storageReady:true,busy:false,balance:5,peerId:"b"};
 assert.equal(canConfirmCallGift(input),true);
 for(const change of [{item:undefined},{item:{...catalog.items[0],credits:1}},{mediaAvailable:false},{storageReady:false},{busy:true},{balance:null},{balance:4},{balance:5.2}])assert.equal(canConfirmCallGift({...input,...change}),false);
 const pending={recipientId:"b",giftCode:"heart",idempotencyKey:"same-uuid-1"};
 assert.equal(canConfirmCallGift({...input,balance:0,pending}),true);
 assert.equal(canConfirmCallGift({...input,item:catalog.items[1],pending}),false);
 assert.equal(canConfirmCallGift({...input,pending:{...pending,recipientId:"c"}}),false);
 assert.equal(canConfirmCallGift({...input,pending,mediaAvailable:false}),false);
});
test("receipt history deduplicates POST/poll races and excludes malformed or out-of-scope gifts",()=>{
 const newer={...receipt,id:"receipt2",giftCode:"clap",senderPoints:10,recipientPoints:10,createdAt:"2026-12-24T11:01:00Z"};
 const invalid={...receipt,id:"bad",recipientPoints:99};
 assert.deepEqual(mergeCallGiftReceipts([newer],[receipt,newer,invalid,{...receipt,callId:"other"}],"call1","a","b"),[newer,receipt]);
 assert.deepEqual(mergeCallGiftReceipts([newer],null,"call1","a","b"),[newer]);
 const rows=Array.from({length:35},(_,i)=>({...receipt,id:`receipt-${String(i).padStart(2,"0")}`}));
 assert.equal(mergeCallGiftReceipts([],rows,"call1","a","b").length,30);
});
test("gift tray remains visible but cannot send when gate is off, and sends only after explicit confirmation",()=>{
 const app=readFileSync(new URL("../App.tsx",import.meta.url),"utf8");
 const tray=readFileSync(new URL("../src/CallGiftTray.tsx",import.meta.url),"utf8");
 const api=readFileSync(new URL("../src/services/api.ts",import.meta.url),"utf8");
 assert.match(app,/call.status === "ACTIVE"[^\n]*<CallGiftTray/);
 assert.doesNotMatch(tray,/if \(items.length === 0\) return null/);
 assert.match(tray,/catalogState === "unavailable"[\s\S]*Gifts unavailable/);
 assert.match(tray,/testID="call-gifts-open"/);
 assert.match(tray,/testID="call-gift-confirm"[\s\S]*disabled=\{!canSend\}/);
 assert.match(tray,/setSelected\(item.code\)/);
 assert.match(tray,/pendingRef.current \?\? \{ recipientId: peerId, giftCode: code, idempotencyKey: randomUUID\(\)/);
 assert.ok(tray.indexOf("await SecureStore.setItemAsync")<tray.indexOf("await sendCallGift"));
 assert.ok(tray.indexOf("validCallGiftReceipt(receipt")<tray.indexOf("await SecureStore.deleteItemAsync"));
 assert.match(tray,/getCallGifts\(sessionRef.current, callId\)/);
 assert.match(tray,/latest.recipientPoints/);
 assert.match(tray,/!mediaRef.current/);
 assert.match(api,/API_ROUTES.call\(callId\) \+ "\/gifts\/catalog"/);
 assert.match(api,/API_ROUTES.call\(callId\) \+ "\/gifts", \{ method: "POST", body: JSON.stringify\(payload\)/);
});
