import { describe, expect, it } from "@jest/globals";
import { canStartCelebrityPhotoUnlock, celebrityPhotoAccess, celebrityPhotoAdult, celebrityPhotoOwner, celebrityPhotoTier, evaluateCelebrityPhotoAccess, nextCelebrityPhotoOrdinal, type CelebrityPhotoAccessCheck } from "./celebrity-photo-policy.js";
const now=new Date("2026-12-26T08:00:00Z");
const earlier=new Date("2026-12-25T08:00:00Z");
const ownerId="d5192b92-d6d8-4f1b-a693-1fc13bb8b5a7",viewerId="9bcba31e-4882-4750-8fe0-75dd335c9247",photoId="796ea74f-c2b5-4847-9943-49f9883a8a77",assetId="ed6f9431-c038-47dd-9e6a-bc9a8b6a12bc";
const adult={id:viewerId,status:"ACTIVE",dateOfBirth:new Date("1990-01-01"),acceptedTermsAt:earlier,acceptedPrivacyAt:earlier,onboardingCompleted:true,qaTestAccount:false,isDevelopmentSeed:false};
const owner={...adult,id:ownerId,celebrityApproved:true,applicationStatus:"APPROVED"};
const photo={id:photoId,ownerId,privateAssetId:assetId,consentNoticeVersion:"1",consentGrantedAt:earlier,moderationStatus:"APPROVED",approvedOrdinal:3,tier:"PREMIUM",approvedAt:earlier,revokedAt:null};
const grant={photoId,ownerId,viewerId,spendReference:"purpose-bound-proof",creditsSpent:12,verifiedAt:earlier,revokedAt:null};
const base:CelebrityPhotoAccessCheck={now,owner,viewer:adult,currentSession:true,blocked:false,photo,entitlement:null,privateAssetVerified:true,revocableDeliveryVerified:true,purposeSpendVerified:true,pricingAndAtomicSpendReady:true};
describe("celebrity photo private access foundation",()=>{
  it("first two approval slots never change tier; retired slots remain occupied",()=>{
    expect([1,2,3,4].map(celebrityPhotoTier)).toEqual(["FREE","FREE","PREMIUM","PREMIUM"]);
    expect(nextCelebrityPhotoOrdinal([1,2,3])).toBe(4);
    expect(nextCelebrityPhotoOrdinal([1,3])).toBe(4); // never turn an existing premium into a free slot
    expect(()=>nextCelebrityPhotoOrdinal([1,1])).toThrow();expect(()=>celebrityPhotoTier(0)).toThrow();
  });
  it("requires real approval and an active non-QA adult with current terms",()=>{
    expect(celebrityPhotoAdult(adult,now)).toBe(true);expect(celebrityPhotoOwner(owner,now)).toBe(true);
    expect(celebrityPhotoOwner({...owner,celebrityApproved:false},now)).toBe(false);
    expect(celebrityPhotoOwner({...owner,applicationStatus:"PENDING"},now)).toBe(false);
    expect(celebrityPhotoAdult({...adult,dateOfBirth:new Date("2009-01-01")},now)).toBe(false);
    for(const changed of [{qaTestAccount:true},{isDevelopmentSeed:true},{onboardingCompleted:false},{status:"BLOCKED"},{acceptedTermsAt:null},{acceptedPrivacyAt:new Date("2030-01-01")}])expect(celebrityPhotoAdult({...adult,...changed},now)).toBe(false);
  });
  it("requires current session, separate private asset verification, revocable delivery, approval, consent and no block",()=>{
    expect(evaluateCelebrityPhotoAccess(base)).toBe("LOCKED");
    const changes=[{currentSession:false},{blocked:true},{privateAssetVerified:false},{revocableDeliveryVerified:false},{owner:{...owner,celebrityApproved:false}},{viewer:{...adult,id:ownerId}},{photo:{...photo,moderationStatus:"PENDING"}},{photo:{...photo,revokedAt:now}},{photo:{...photo,consentNoticeVersion:"old"}},{photo:{...photo,ownerId:viewerId}},{photo:{...photo,tier:"FREE"}}];
    for(const change of changes)expect(evaluateCelebrityPhotoAccess({...base,...change})).toBe("HIDDEN");
  });
  it("free photo needs no debit, a premium one has no retry purchase after durable verified entitlement",()=>{
    expect(evaluateCelebrityPhotoAccess({...base,photo:{...photo,approvedOrdinal:2,tier:"FREE"},pricingAndAtomicSpendReady:false,purposeSpendVerified:false})).toBe("FREE");
    expect(evaluateCelebrityPhotoAccess({...base,entitlement:grant})).toBe("UNLOCKED");
    for(const changed of [{photoId:assetId},{viewerId:ownerId},{ownerId:viewerId},{revokedAt:now},{creditsSpent:0},{verifiedAt:new Date("2026-12-24")}])expect(evaluateCelebrityPhotoAccess({...base,entitlement:{...grant,...changed}})).toBe("HIDDEN");
    expect(evaluateCelebrityPhotoAccess({...base,entitlement:grant,purposeSpendVerified:false})).toBe("HIDDEN");
    expect(evaluateCelebrityPhotoAccess({...base,pricingAndAtomicSpendReady:false})).toBe("HIDDEN");
  });
  it("hard-OFF means no view or unlock even with ideal future proof or explicit gesture",()=>{
    expect(celebrityPhotoAccess(base)).toBe("HIDDEN");expect(celebrityPhotoAccess({...base,entitlement:grant})).toBe("HIDDEN");
    expect(canStartCelebrityPhotoUnlock(base,true)).toBe(false);expect(canStartCelebrityPhotoUnlock(base,false)).toBe(false);
    expect(canStartCelebrityPhotoUnlock({...base,entitlement:grant},true)).toBe(false);
  });
});
