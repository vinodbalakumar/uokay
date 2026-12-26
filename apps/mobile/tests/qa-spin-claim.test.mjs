import test from "node:test";
import assert from "node:assert/strict";
import {executeQaSpinClaim,readQaSpinClaim,qaSpinClaimStorageKey} from "../src/qa-spin-claim.ts";
function fixture() {
  const values=new Map();
  const store={getItemAsync: async k=>values.get(k)??null,setItemAsync:async(k,v)=>{values.set(k,v)},deleteItemAsync:async k=>{values.delete(k)}};
  return {store,values};
}
test("failed response, existing legacy key, and zero remaining retry reuse same claim receipt",async()=>{
 const {store,values}=fixture();
 const calls=[];
 values.set(qaSpinClaimStorageKey("qa-user"),JSON.stringify({key:"legacy-request",detail:"test-animation"}));
 let receipts=0;
 const claim=async key=>{calls.push(key);if(calls.length===1){receipts++;throw Error("response lost")}return {testOnly:true,result:{id:"one",segment:"A"}}};
 const run=()=>executeQaSpinClaim(store,"qa-user",()=>"fresh-request",claim,r=>r.testOnly&&Boolean(r.result));
 await assert.rejects(run(),/response lost/);
 assert.equal(await readQaSpinClaim(store,"qa-user"),"legacy-request");
 await run();
 assert.deepEqual(calls,["legacy-request","legacy-request"]);
 assert.equal(receipts,1);
 assert.equal(await readQaSpinClaim(store,"qa-user"),null);
});
test("unconfirmed claim keeps key; successful receipt retires key; storage is per account",async()=>{
 const {store}=fixture();
 await assert.rejects(executeQaSpinClaim(store,"a",()=>"first",async()=>({testOnly:false}),r=>r.testOnly),/result unavailable/);
 assert.equal(await readQaSpinClaim(store,"a"),"first");
 assert.equal(await readQaSpinClaim(store,"b"),null);
 await executeQaSpinClaim(store,"a",()=>"wrong",async key=>{assert.equal(key,"first");return {testOnly:true}},r=>r.testOnly);
 assert.equal(await readQaSpinClaim(store,"a"),null);
});

test("authoritative empty entitlement clears the QA key, ambiguous failure keeps it",async()=>{
  const {store}=fixture();
  await assert.rejects(executeQaSpinClaim(store,"a",()=>"old",async()=>{throw {code:"QA_TEST_SPIN_EMPTY",statusCode:409}},()=>true));
  assert.equal(await readQaSpinClaim(store,"a"),null);
  await assert.rejects(executeQaSpinClaim(store,"a",()=>"retry",async()=>{throw {code:"QA_TEST_SPIN_EMPTY",statusCode:503}},()=>true));
  assert.equal(await readQaSpinClaim(store,"a"),"retry");
});
