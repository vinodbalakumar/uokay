import type { UserProfile } from "@uokay/contracts";

/** No provider, feature price, grant issuer or checkout is registered by this foundation. */
export const VERIFIED_PREMIUM_DISCOVERY = Symbol("VERIFIED_PREMIUM_DISCOVERY");
export type DiscoveryPremiumFeature = "PROFILE_BOOST" | "SMART_MATCH";
export type PremiumOffer = { feature:DiscoveryPremiumFeature; productId:string; currency:string; priceMinor:number; durationSeconds:number };
export type VerifiedDiscoveryGrant = {
 feature:DiscoveryPremiumFeature; ownerId:string; source:"VERIFIED_STORE"; optedIn:boolean;
 startsAt:number; expiresAt:number; revoked:boolean;
};
/** Trusted backend adapter only. Never implement this with client claims or demo credit balance. */
export interface PremiumDiscoveryAdapter {
 getOffer(userId:string,feature:DiscoveryPremiumFeature):Promise<PremiumOffer|null>;
 getGrant(userId:string,feature:DiscoveryPremiumFeature):Promise<VerifiedDiscoveryGrant|null>;
 getBoostGrants(eligibleIds:readonly string[]):Promise<VerifiedDiscoveryGrant[]>;
}
export type PremiumCapability={available:boolean;offer:PremiumOffer|null;entitledUntil:string|null};
const maximumDuration = { PROFILE_BOOST:30*60, SMART_MATCH:30*24*60*60 };
export function validPremiumOffer(offer:PremiumOffer|null|undefined,feature:DiscoveryPremiumFeature):offer is PremiumOffer{
 return !!offer&&offer.feature===feature&&typeof offer.productId==="string"&&offer.productId.trim().length>0&&
 /^[A-Z]{3}$/.test(offer.currency)&&Number.isSafeInteger(offer.priceMinor)&&offer.priceMinor>0&&
 Number.isSafeInteger(offer.durationSeconds)&&offer.durationSeconds>0&&offer.durationSeconds<=maximumDuration[feature];
}
export function verifiedActiveGrant(grant:VerifiedDiscoveryGrant|null|undefined,ownerId:string,feature:DiscoveryPremiumFeature,now:number){
 return !!grant&&grant.source==="VERIFIED_STORE"&&grant.feature===feature&&grant.ownerId===ownerId&&grant.optedIn===true&&grant.revoked===false&&
 Number.isSafeInteger(grant.startsAt)&&Number.isSafeInteger(grant.expiresAt)&&grant.startsAt<=now&&grant.expiresAt>now&&
 grant.expiresAt-grant.startsAt<=maximumDuration[feature]*1000;
}
const unavailable=():PremiumCapability=>({available:false,offer:null,entitledUntil:null});
export async function premiumCapability(adapter:PremiumDiscoveryAdapter|undefined,userId:string,feature:DiscoveryPremiumFeature,now=Date.now()):Promise<PremiumCapability>{
 if(!adapter)return unavailable();
 try{
  const [offer,grant]=await Promise.all([adapter.getOffer(userId,feature),adapter.getGrant(userId,feature)]);
  if(!validPremiumOffer(offer,feature))return unavailable();
  return {available:true,offer,entitledUntil:verifiedActiveGrant(grant,userId,feature,now)?new Date(grant!.expiresAt).toISOString():null};
 }catch{return unavailable();}
}
export type DiscoveryPreferenceSnapshot = {
 gender?:string|null; discoveryPreference?:string|null; languages:readonly string[]; interests:readonly string[];
};
function preferenceAccepts(viewer:DiscoveryPreferenceSnapshot,candidate:DiscoveryPreferenceSnapshot){
 if(viewer.discoveryPreference==="EVERYONE")return true;
 if(viewer.discoveryPreference==="WOMEN")return candidate.gender==="FEMALE";
 if(viewer.discoveryPreference==="MEN")return candidate.gender==="MALE";
 if(viewer.gender==="MALE")return candidate.gender==="FEMALE";
 if(viewer.gender==="FEMALE")return candidate.gender==="MALE";
 return false;
}
export function mutuallyPreferred(viewer:DiscoveryPreferenceSnapshot,candidate:DiscoveryPreferenceSnapshot){
 return preferenceAccepts(viewer,candidate)&&preferenceAccepts(candidate,viewer);
}
function commonValues(left:readonly string[],right:readonly string[]){
 const choices=new Set(right.map(value=>value.trim().toLocaleLowerCase("en-US")));
 return [...new Map(left.filter(value=>value.trim()&&choices.has(value.trim().toLocaleLowerCase("en-US"))).map(value=>[value.trim().toLocaleLowerCase("en-US"),value.trim()])).values()].slice(0,5);
}
export function genuinelyAvailable(profile:UserProfile){
 return profile.online===true&&profile.presence==="AVAILABLE"&&typeof profile.age==="number"&&profile.age>=18&&(profile.audioCallsEnabled||profile.videoCallsEnabled);
}
export type SafeSmartMatch={profile:UserProfile; sharedLanguages:string[]; sharedInterests:string[]; reason:"SHARED_LANGUAGE"|"SHARED_LANGUAGE_AND_INTERESTS"};
/** Only server-filtered profiles may enter here. Boost grants never affect Smart Match quality. */
export function rankSmartMatches(viewer:DiscoveryPreferenceSnapshot,candidates:readonly {profile:UserProfile;preferences:DiscoveryPreferenceSnapshot}[],limit:number):SafeSmartMatch[]{
 const seen=new Set<string>();
 const scored:SafeSmartMatch[]=[];
 for(const {profile,preferences} of candidates){
  if(seen.has(profile.id)||!genuinelyAvailable(profile)||!mutuallyPreferred(viewer,preferences))continue;
  seen.add(profile.id);
  const sharedLanguages=commonValues(viewer.languages,profile.languages);
  // No shared language means a weaker connection; do not label it a Smart Match.
  if(!sharedLanguages.length)continue;
  const sharedInterests=commonValues(viewer.interests,profile.interests);
  scored.push({profile,sharedLanguages,sharedInterests,reason:sharedInterests.length?"SHARED_LANGUAGE_AND_INTERESTS":"SHARED_LANGUAGE"});
 }
 return scored.sort((a,b)=>b.sharedLanguages.length-a.sharedLanguages.length||b.sharedInterests.length-a.sharedInterests.length).slice(0,Math.max(0,Math.min(limit,25)));
}
export type BoostResult={profile:UserProfile;promotion:null|{kind:"PROFILE_BOOST";expiresAt:string}};
/** One clearly labeled boost per ten eligible profiles; never remove organic profiles or grant priority over eligibility. */
export function rankEligibleBoosts(candidates:readonly UserProfile[],grants:readonly VerifiedDiscoveryGrant[],now=Date.now()):BoostResult[]{
 const deduped=[...new Map(candidates.filter(genuinelyAvailable).map(profile=>[profile.id,profile])).values()];
 const grantByOwner=new Map(grants.filter(grant=>verifiedActiveGrant(grant,grant.ownerId,"PROFILE_BOOST",now)).map(grant=>[grant.ownerId,grant]));
 const promoted=new Set<string>();
 const result:BoostResult[]=[];
 // Only reorder inside ten-profile windows; one bounded slot, no synthetic or dropped profile.
 for(let start=0;start<deduped.length;start+=10){
  const window=deduped.slice(start,start+10);
  const index=window.findIndex(profile=>grantByOwner.has(profile.id)&&!promoted.has(profile.id));
  if(index>=0){
   const profile=window.splice(index,1)[0]!;promoted.add(profile.id);
   result.push({profile,promotion:{kind:"PROFILE_BOOST",expiresAt:new Date(grantByOwner.get(profile.id)!.expiresAt).toISOString()}});
  }
  result.push(...window.map(profile=>({profile,promotion:null})));
 }
 return result;
}
