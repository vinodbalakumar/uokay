import assert from "node:assert/strict";
import { NEARBY_PAID_REVEAL_RUNTIME_READY, nearbyAdultProfile, nearbyCoarseLocation, privateNearbyScope, activeNearbyConsent, lockedNearbyCard, unavailableNearbyPreview, eligiblePrivateReveal, canReleaseNearbyPrivatePhoto } from "../../apps/api/src/nearby-paid-reveal-policy.ts";
const now=new Date("2026-12-26T03:00:00Z"),earlier=ms=>new Date(now.getTime()-ms),later=ms=>new Date(now.getTime()+ms);
const viewer={id:"viewer",status:"ACTIVE",dateOfBirth:new Date("1990-01-01"),acceptedPrivacyAt:earlier(1),acceptedTermsAt:earlier(1),onboardingCompleted:true,qaTestAccount:false,isDevelopmentSeed:false,
 autoLocationEnabled:true,showLocation:true,locationSource:"DEVICE_GPS",locationIsApproximate:true,locationCountryCode:"IN",locationCity:"Hyderabad",locationState:"Telangana",locationUpdatedAt:earlier(1000),
 gender:"MALE",discoveryPreference:"WOMEN",languages:["Telugu"],interests:["Music"]};
const owner={...viewer,id:"owner",gender:"FEMALE",discoveryPreference:"MEN"};
assert.equal(nearbyAdultProfile(viewer,now),true);
assert.equal(nearbyCoarseLocation(viewer,now),true);
assert.equal(privateNearbyScope(viewer,owner,now,false,{languages:["Telugu"],topics:["Music"]}),"CITY");
assert.equal(privateNearbyScope(viewer,{...owner,locationCity:"Other"},now,false),"STATE");
for(const p of [{id:"viewer"},{status:"SUSPENDED"},{dateOfBirth:new Date("2015-01-01")},{qaTestAccount:true},{isDevelopmentSeed:true},{acceptedPrivacyAt:null},{acceptedTermsAt:null},{onboardingCompleted:false},
 {autoLocationEnabled:false},{showLocation:false},{locationSource:"IP_GEOLOCATION"},{locationIsApproximate:false},{locationCountryCode:"US"},{locationCity:"Other",locationState:"Other"},
 {locationUpdatedAt:earlier(25*3600000)},{locationUpdatedAt:later(1)},{gender:"MALE"},{discoveryPreference:"WOMEN"}])assert.equal(privateNearbyScope(viewer,{...owner,...p},now,false),null,JSON.stringify(p));
assert.equal(privateNearbyScope({...viewer,dateOfBirth:new Date("2015-01-01")},owner,now,false),null);
assert.equal(privateNearbyScope(viewer,owner,now,true),null);
assert.equal(privateNearbyScope(viewer,owner,now,false,{languages:["Spanish"]}),null);
assert.equal(privateNearbyScope(viewer,owner,now,false,{topics:["Sports"]}),null);
const consent={ownerId:"owner",revision:2,noticeVersion:"1",privateAssetId:"11111111-1111-4111-8111-111111111111",grantedAt:earlier(1000),revokedAt:null};
assert.equal(activeNearbyConsent(consent,"owner",now),true);
for(const p of [{revokedAt:now},{ownerId:"other"},{revision:0},{noticeVersion:"0"},{privateAssetId:"https://public.photo"},{grantedAt:later(1)}]) assert.equal(activeNearbyConsent({...consent,...p},"owner",now),false);
const token="A".repeat(43);
const card=lockedNearbyCard(token,"CITY");
assert.deepEqual(card,{cardId:token,matchScope:"CITY",imageState:"LOCKED_PLACEHOLDER",canUnlock:false});
assert.throws(()=>lockedNearbyCard("owner-profile-id","CITY"));
assert.deepEqual(unavailableNearbyPreview(),{status:"UNAVAILABLE",cards:[],canUnlock:false});
const check={viewerId:"viewer",sessionId:"session",now,currentSession:true,currentEligibility:true,consent,
 card:{ownerId:"owner",viewerId:"viewer",viewerSessionId:"session",consentRevision:2,createdAt:earlier(500),expiresAt:later(1000),revokedAt:null},
 entitlement:{ownerId:"owner",viewerId:"viewer",consentRevision:2,creditsSpent:1,verifiedAt:earlier(400),expiresAt:later(2000),revokedAt:null},
 exactPurposeSpendVerified:true,privateAssetVerified:true,revocablePrivateDeliveryVerified:true};
assert.equal(eligiblePrivateReveal(check),true,"hypothetical verified server evidence only");
for(const p of [{viewerId:"other"},{sessionId:"different"},{currentSession:false},{currentEligibility:false},{exactPurposeSpendVerified:false},{privateAssetVerified:false},{revocablePrivateDeliveryVerified:false},{consent:null},{entitlement:null},{card:null}]) assert.equal(eligiblePrivateReveal({...check,...p}),false);
for(const p of [{revokedAt:now},{ownerId:"other"},{viewerId:"other"},{viewerSessionId:"other"},{consentRevision:1},{expiresAt:now},{createdAt:earlier(2000)}])assert.equal(eligiblePrivateReveal({...check,card:{...check.card,...p}}),false);
for(const p of [{revokedAt:now},{viewerId:"other"},{ownerId:"other"},{consentRevision:1},{expiresAt:now},{creditsSpent:0},{verifiedAt:earlier(2000)}])assert.equal(eligiblePrivateReveal({...check,entitlement:{...check.entitlement,...p}}),false);
assert.equal(eligiblePrivateReveal({...check,consent:{...consent,revision:3}}),false);
assert.equal(eligiblePrivateReveal({...check,consent:{...consent,revokedAt:now}}),false);
assert.equal(NEARBY_PAID_REVEAL_RUNTIME_READY,false);
assert.equal(canReleaseNearbyPrivatePhoto(check),false,"hard-OFF even if hypothetical entitlement verified");
console.log("Nearby private preview adult/coarse scope, mutual preference, consent/opaque whitelist and hard-OFF entitlement checks PASS.");
