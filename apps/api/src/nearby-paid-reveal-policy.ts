import type { NearbyPaidPreviewCard, NearbyPaidPreviewResponse } from "@uokay/contracts";

/** Never enable solely because client can render a blur: private assets/derivatives,
 * verified purpose-specific billing, refund and revocation delivery need proof. */
export const NEARBY_PAID_REVEAL_RUNTIME_READY = false;
export const NEARBY_REVEAL_NOTICE_VERSION = "1";
export const NEARBY_REVEAL_NOTICE = "Allow eligible nearby adults to discover an anonymous locked preview of a separate private photo you choose. A verified entitlement would allow access to that photo; you can revoke future access at any time. This does not change your public profile or city-sharing preference.";
export const NEARBY_CARD_TTL_MS = 5 * 60_000;
const LOCALITY_MAX_AGE_MS = 24 * 60 * 60_000;
export type NearbyEligibilityProfile = {
  id:string; status:string; dateOfBirth:Date|null; acceptedPrivacyAt:Date|null; acceptedTermsAt:Date|null;
  onboardingCompleted:boolean; qaTestAccount:boolean; isDevelopmentSeed:boolean;
  autoLocationEnabled:boolean; showLocation:boolean; locationSource:string|null; locationIsApproximate:boolean|null;
  locationCountryCode:string|null; locationCity:string|null; locationState:string|null; locationUpdatedAt:Date|null;
  gender:string|null; discoveryPreference:string|null; languages:string[]; interests:string[];
};
export type NearbyRevealConsentSnapshot={ownerId:string;revision:number;noticeVersion:string;privateAssetId:string;grantedAt:Date;revokedAt:Date|null};
const validDate=(d:Date|null)=>!!d&&Number.isFinite(d.getTime());
const normalize=(s:string|null)=>s?.normalize("NFKC").trim().replace(/\s+/g," ").toLocaleLowerCase("en-US")||null;
export function nearbyAdultProfile(p:NearbyEligibilityProfile|null,now:Date):p is NearbyEligibilityProfile {
  const cutoff=new Date(Date.UTC(now.getUTCFullYear()-18,now.getUTCMonth(),now.getUTCDate()));
  return !!p&&p.status==="ACTIVE"&&!p.qaTestAccount&&!p.isDevelopmentSeed&&p.onboardingCompleted&&
    !!p.acceptedPrivacyAt&&!!p.acceptedTermsAt&&!!p.dateOfBirth&&validDate(p.dateOfBirth)&&p.dateOfBirth<=cutoff;
}
export function nearbyCoarseLocation(p:NearbyEligibilityProfile,now:Date):boolean{
  return p.autoLocationEnabled&&p.showLocation&&p.locationSource==="DEVICE_GPS"&&p.locationIsApproximate===true&&
    /^[A-Za-z]{2}$/.test(p.locationCountryCode?.trim()??"")&&!!(normalize(p.locationCity)||normalize(p.locationState))&&
    !!p.locationUpdatedAt&&validDate(p.locationUpdatedAt)&&p.locationUpdatedAt<=now&&p.locationUpdatedAt.getTime()>now.getTime()-LOCALITY_MAX_AGE_MS;
}
function prefers(p:NearbyEligibilityProfile,other:NearbyEligibilityProfile){
  if(!p.gender||!other.gender)return false;
  if(p.discoveryPreference==="EVERYONE")return true;
  if(p.discoveryPreference==="WOMEN")return other.gender==="FEMALE";
  if(p.discoveryPreference==="MEN")return other.gender==="MALE";
  return p.gender==="MALE"?other.gender==="FEMALE":p.gender==="FEMALE"?other.gender==="MALE":false;
}
export function privateNearbyScope(viewer:NearbyEligibilityProfile,owner:NearbyEligibilityProfile,now:Date,blocked:boolean,filters:{languages?:string[];topics?:string[]}={}):"CITY"|"STATE"|null{
  if(viewer.id===owner.id||blocked||!nearbyAdultProfile(viewer,now)||!nearbyAdultProfile(owner,now)||
     !nearbyCoarseLocation(viewer,now)||!nearbyCoarseLocation(owner,now)||!prefers(viewer,owner)||!prefers(owner,viewer)||
     (!!filters.languages?.length&&!filters.languages.some(l=>owner.languages.includes(l)))||
     (!!filters.topics?.length&&!filters.topics.some(t=>owner.interests.includes(t))))return null;
  if(viewer.locationCountryCode!.trim().toUpperCase()!==owner.locationCountryCode!.trim().toUpperCase())return null;
  const vc=normalize(viewer.locationCity),oc=normalize(owner.locationCity),vs=normalize(viewer.locationState),os=normalize(owner.locationState);
  if(vc&&vc===oc&&!(vs&&os&&vs!==os))return "CITY";
  return vs&&vs===os?"STATE":null;
}
export function activeNearbyConsent(c:NearbyRevealConsentSnapshot|null,ownerId:string,now:Date):c is NearbyRevealConsentSnapshot{
  return !!c&&c.ownerId===ownerId&&Number.isSafeInteger(c.revision)&&c.revision>0&&c.noticeVersion===NEARBY_REVEAL_NOTICE_VERSION&&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(c.privateAssetId)&&
    validDate(c.grantedAt)&&c.grantedAt<=now&&c.revokedAt===null;
}
export function lockedNearbyCard(cardId:string,matchScope:"CITY"|"STATE"):NearbyPaidPreviewCard{
  if(!/^[A-Za-z0-9_-]{43}$/.test(cardId))throw new Error("Invalid private preview handle");
  // Explicit whitelist: no profile/asset IDs, names, photo URL, city, bio, distance, hidden fields or client blur.
  return {cardId,matchScope,imageState:"LOCKED_PLACEHOLDER",canUnlock:false};
}
export function unavailableNearbyPreview():NearbyPaidPreviewResponse{
  return {status:"UNAVAILABLE",cards:[],canUnlock:false};
}
export type ServerRevealCheck={
  viewerId:string;sessionId:string;now:Date;currentSession:boolean;currentEligibility:boolean;consent:NearbyRevealConsentSnapshot|null;
  card:{ownerId:string;viewerId:string;viewerSessionId:string;consentRevision:number;createdAt:Date;expiresAt:Date;revokedAt:Date|null}|null;
  entitlement:{ownerId:string;viewerId:string;consentRevision:number;creditsSpent:number;verifiedAt:Date;expiresAt:Date;revokedAt:Date|null}|null;
  exactPurposeSpendVerified:boolean;privateAssetVerified:boolean;revocablePrivateDeliveryVerified:boolean;
};
/** A row alone is not billing proof. Only a future trusted server verifier
 * can supply purpose-specific debit/refund checks and private delivery proof. */
export function eligiblePrivateReveal(check:ServerRevealCheck):boolean{
  const {viewerId,sessionId,now,card,entitlement,consent}=check;
  return !!card&&!!entitlement&&activeNearbyConsent(consent,card.ownerId,now)&&check.currentSession&&check.currentEligibility&&
    check.exactPurposeSpendVerified&&check.privateAssetVerified&&check.revocablePrivateDeliveryVerified&&
    !!viewerId&&!!sessionId&&viewerId!==card.ownerId&&card.viewerId===viewerId&&card.viewerSessionId===sessionId&&card.revokedAt===null&&
    validDate(card.createdAt)&&validDate(card.expiresAt)&&card.createdAt>=consent.grantedAt&&card.createdAt<=now&&card.expiresAt>now&&card.expiresAt.getTime()-card.createdAt.getTime()<=NEARBY_CARD_TTL_MS&&
    card.consentRevision===consent.revision&&entitlement.ownerId===card.ownerId&&entitlement.viewerId===viewerId&&entitlement.consentRevision===consent.revision&&
    entitlement.revokedAt===null&&Number.isSafeInteger(entitlement.creditsSpent)&&entitlement.creditsSpent>0&&validDate(entitlement.verifiedAt)&&validDate(entitlement.expiresAt)&&
    entitlement.verifiedAt>=consent.grantedAt&&entitlement.verifiedAt<=now&&entitlement.expiresAt>now;
}
export function canReleaseNearbyPrivatePhoto(check:ServerRevealCheck):boolean{
  return NEARBY_PAID_REVEAL_RUNTIME_READY&&eligiblePrivateReveal(check);
}
