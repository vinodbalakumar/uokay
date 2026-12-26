import {describe,it,expect,jest} from "@jest/globals";
import type {UserProfile} from "@uokay/contracts";
import {DiscoveryService} from "./discovery.service.js";
import {premiumCapability,verifiedActiveGrant,rankSmartMatches,rankEligibleBoosts,type PremiumDiscoveryAdapter,type VerifiedDiscoveryGrant,type PremiumOffer} from "./premium-discovery-policy.js";
const now=Date.UTC(2026,0,1);
const profile=(id:string,options:Partial<UserProfile>={}):UserProfile=>({id,age:25,online:true,presence:"AVAILABLE",nickname:id,gender:"FEMALE",languages:["Telugu"],interests:["Music"],audioCallsEnabled:true,videoCallsEnabled:false,...options} as UserProfile);
const viewer={gender:"MALE",discoveryPreference:"WOMEN",languages:["Telugu","Hindi"],interests:["Music","Travel"]};
const preferences={gender:"FEMALE",discoveryPreference:"MEN",languages:["Telugu"],interests:["Music"]};
const grant=(ownerId:string,changes:Partial<VerifiedDiscoveryGrant>={}):VerifiedDiscoveryGrant=>({ownerId,feature:"PROFILE_BOOST",source:"VERIFIED_STORE",optedIn:true,revoked:false,startsAt:now-1000,expiresAt:now+60000,...changes});
const offer=(feature:PremiumOffer["feature"]):PremiumOffer=>({feature,productId:"mock-test-sku",currency:"USD",priceMinor:123,durationSeconds:60});

describe("Premium discovery foundation",()=>{
 it("does not advertise offers or entitlements without trusted provider",async()=>{
  expect(await premiumCapability(undefined,"owner","PROFILE_BOOST",now)).toEqual({available:false,offer:null,entitledUntil:null});
  const read=jest.fn();
  const service=new DiscoveryService({user:{findFirst:read}} as never);
  expect(await service.premiumStatus("owner")).toEqual({profileBoost:{available:false,offer:null,entitledUntil:null},smartMatch:{available:false,offer:null,entitledUntil:null}});
  await expect(service.smartMatch("owner",10)).rejects.toMatchObject({response:{code:"SMART_MATCH_UNAVAILABLE"}});
  await expect(service.boostedDiscovery("owner",10)).rejects.toMatchObject({response:{code:"PROFILE_BOOST_UNAVAILABLE"}});
  expect(read).not.toHaveBeenCalled();
 });
 it("fails closed for invalid offer, wrong owner, expired/revoked/overlong/unconsented grants and provider errors",async()=>{
  const adapter:PremiumDiscoveryAdapter={getOffer:async()=>offer("PROFILE_BOOST"),getGrant:async()=>grant("other"),getBoostGrants:async()=>[]};
  expect((await premiumCapability(adapter,"owner","PROFILE_BOOST",now)).entitledUntil).toBeNull();
  for(const changes of [{optedIn:false},{revoked:true},{expiresAt:now-1},{startsAt:now+1},{expiresAt:now+99999999}])expect(verifiedActiveGrant(grant("owner",changes),"owner","PROFILE_BOOST",now)).toBe(false);
  expect((await premiumCapability({...adapter,getOffer:async()=>({...offer("PROFILE_BOOST"),priceMinor:0})},"owner","PROFILE_BOOST",now)).available).toBe(false);
  expect((await premiumCapability({...adapter,getOffer:async()=>{throw Error("unverified");}},"owner","PROFILE_BOOST",now)).available).toBe(false);
 });
 it("ranks real available mutual-language/preferences only and exposes actual reasons, not AI or scores",()=>{
  const best=profile("best",{languages:["Hindi","Telugu"],interests:["Music","Travel"]});
  const actual=rankSmartMatches(viewer,[{profile:profile("weak",{interests:[]}),preferences},{profile:best,preferences},{profile:profile("noLanguage",{languages:["English"]}),preferences},{profile:profile("busy",{presence:"BUSY"}),preferences},{profile:profile("minor",{age:17}),preferences},{profile:profile("notMutual"),preferences:{...preferences,discoveryPreference:"WOMEN"}},{profile:best,preferences}],10);
  expect(actual.map(row=>row.profile.id)).toEqual(["best","weak"]);
  expect(actual[0]?.sharedLanguages).toEqual(["Telugu","Hindi"]);
  expect(actual[0]?.sharedInterests).toEqual(["Music","Travel"]);
  expect(actual[1]?.reason).toBe("SHARED_LANGUAGE");
 });
 it("boosts only opt-in real eligible profiles, one labeled slot in each ten without dropping organic profiles",()=>{
  const candidates=Array.from({length:15},(_,i)=>profile(String(i)));
  const boosted=rankEligibleBoosts([...candidates,profile("busy",{presence:"BUSY"}),profile("offline",{online:false}),profile("minor",{age:17})],[grant("4"),grant("5"),grant("13"),grant("busy"),grant("offline"),grant("missing"),grant("minor"),grant("0",{optedIn:false})],now);
  expect(boosted.map(row=>row.profile.id).sort()).toEqual(candidates.map(row=>row.id).sort());
  expect(boosted.filter(row=>row.promotion).map(row=>row.profile.id)).toEqual(["4","13"]);
  expect(boosted[0]?.promotion).toEqual({kind:"PROFILE_BOOST",expiresAt:new Date(now+60000).toISOString()});
 });
 it("revalidates real recommendations and consent/age/availability, excluding fresh blocks before ranking",async()=>{
  const now=Date.now();
  const adapter:PremiumDiscoveryAdapter={
   getOffer:async(_user,feature)=>offer(feature),getGrant:async(ownerId,feature)=>({ownerId,feature,source:"VERIFIED_STORE",optedIn:true,revoked:false,startsAt:now-1000,expiresAt:now+60000}),getBoostGrants:async()=>[]
  };
  const findFirst=jest.fn(async()=>({...viewer,id:"viewer"}));
  const findMany=jest.fn(async(_args:unknown)=>[{id:"good",...preferences,audioCallsEnabled:true,videoCallsEnabled:false}]);
  const blocked=jest.fn(async()=>[{blockerId:"viewer",blockedId:"blocked"}]);
  const service=new DiscoveryService({user:{findFirst,findMany},userBlock:{findMany:blocked}} as never,adapter);
  service.recommended=jest.fn(async()=>[profile("good"),profile("blocked"),profile("seed"),profile("busy",{presence:"BUSY"})]);
  const result=await service.smartMatch("viewer",10);
  expect(result.map(row=>row.profile.id)).toEqual(["good"]);
  expect(findMany).toHaveBeenCalledWith(expect.objectContaining({where:expect.objectContaining({id:{in:["good","seed"]},status:"ACTIVE",isDevelopmentSeed:false,onboardingCompleted:true,acceptedPrivacyAt:{not:null},dateOfBirth:expect.objectContaining({lte:expect.any(Date)}),initiatedCalls:expect.any(Object),receivedCalls:expect.any(Object)})}));
 });
 it("does not fetch candidates for a configured but unentitled Smart Match user",async()=>{
  const findFirst=jest.fn(async()=>({id:"viewer"}));
  const findMany=jest.fn();
  const adapter:PremiumDiscoveryAdapter={getOffer:async(_user,feature)=>offer(feature),getGrant:async()=>null,getBoostGrants:async()=>[]};
  // getOffer is called with (owner, feature), not client-selected price.
  const service=new DiscoveryService({user:{findFirst,findMany}} as never,adapter);
  await expect(service.smartMatch("viewer",10)).rejects.toMatchObject({response:{code:"SMART_MATCH_ENTITLEMENT_REQUIRED"}});
  expect(findMany).not.toHaveBeenCalled();
 });
});
