import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { validateEvidence,isPublicIpv4,RTC_HOST,TURN_HOST,IMAGE } from "./preflight.mjs";
const now = Date.parse("2026-12-24T22:00:00Z");
const blank = JSON.parse(readFileSync(new URL("./evidence.example.json",import.meta.url),"utf8"));
const synthetic = () => ({
  ...structuredClone(blank), ownerApprovalRef:"synthetic fixture only", hostApproved:true,
  hostIsIsolatedVps:true, publicIpv4:"1.2.3.4", rtcHostname:RTC_HOST, turnHostname:TURN_HOST, image:IMAGE,
  dnsOnly:true,dns:{rtcA:["1.2.3.4"],turnA:["1.2.3.4"],rtcAAAA:[],turnAAAA:[]},
  observedAt:new Date(now-1000).toISOString(), checks:Object.fromEntries(Object.keys(blank.checks).map(k=>[k,true])),
});
test("shipped template cannot authorize activation",()=>assert.equal(validateEvidence(blank,now).valid,false));
test("synthetic shape only, no network",()=>assert.deepEqual(validateEvidence(synthetic(),now),{valid:true,errors:[]}));
test("reject all scoped non-public ranges",()=>{
  for (const ip of ["","127.0.0.1","10.4.3.2","100.64.0.1","172.31.9.9","192.168.0.200","169.254.1.2","192.0.2.1","198.51.100.2","203.0.113.7","224.0.0.1","255.255.255.255","::1","2606:4700::1"]) assert.equal(isPublicIpv4(ip),false,ip);
});
test("reject DNS proxy/mismatch/IPv6",()=>{
  for(const mutate of [v=>v.dnsOnly=false,v=>v.dns.rtcA=["192.168.0.200"],v=>v.dns.turnA=[],v=>v.dns.rtcAAAA=["::1"],v=>v.turnHostname="wrong.example"]){const v=synthetic();mutate(v);assert.equal(validateEvidence(v,now).valid,false)}
});
test("reject missing readiness, stale evidence, broad flags, unapproved host",()=>{
  for(const mutate of [v=>delete v.checks.turnTlsVerified,v=>v.checks.iceUdpVerified=false,v=>v.observedAt="2026-12-20T00:00Z",v=>v.observedAt="2027-01-01T00:00Z",v=>v.flags.qaPairEnabled=true,v=>delete v.flags.publicMediaEnabled,v=>v.hostApproved=false,v=>v.ownerApprovalRef="",v=>v.image="latest"]){const v=synthetic();mutate(v);assert.equal(validateEvidence(v,now).valid,false)}
});
