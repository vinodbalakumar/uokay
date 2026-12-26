/** Phase 1 cannot serve an image or take UCoins. A future trusted integration must
 * independently prove private ownership/rights, moderation, revocable delivery,
 * atomic purpose-specific debit and current eligibility. Never trust client claims. */
export const CELEBRITY_PHOTO_RUNTIME_READY=false;
export const CELEBRITY_PHOTO_FREE_SLOTS=2;
export const CELEBRITY_PHOTO_NOTICE_VERSION="1";
export const CELEBRITY_PHOTO_NOTICE="Only submit photos you own or have the rights and explicit consent to share. Approved photos occupy stable free or premium slots. You can retire future access to a photo; removal does not promote another premium photo or automatically charge a viewer.";
export type CelebrityPhotoAdult={id:string;status:string;dateOfBirth:Date|null;acceptedTermsAt:Date|null;acceptedPrivacyAt:Date|null;onboardingCompleted:boolean;qaTestAccount:boolean;isDevelopmentSeed:boolean};
export type CelebrityPhotoOwner=CelebrityPhotoAdult & {celebrityApproved:boolean;applicationStatus:string|null};
export type CelebrityPhotoSnapshot={id:string;ownerId:string;privateAssetId:string;consentNoticeVersion:string;consentGrantedAt:Date;moderationStatus:string;approvedOrdinal:number|null;tier:string|null;approvedAt:Date|null;revokedAt:Date|null};
export type CelebrityEntitlementSnapshot={photoId:string;ownerId:string;viewerId:string;spendReference:string;creditsSpent:number;verifiedAt:Date;revokedAt:Date|null};
const validDate=(d:Date|null):d is Date=>!!d&&Number.isFinite(d.getTime());
const uuid=(id:string)=>/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
export function celebrityPhotoAdult(p:CelebrityPhotoAdult|null,now:Date):p is CelebrityPhotoAdult {
  if(!p||!validDate(now)||p.status!=="ACTIVE"||!p.onboardingCompleted||p.qaTestAccount||p.isDevelopmentSeed||!validDate(p.dateOfBirth)||!validDate(p.acceptedTermsAt)||!validDate(p.acceptedPrivacyAt)||p.acceptedTermsAt>now||p.acceptedPrivacyAt>now)return false;
  const year=now.getUTCFullYear()-18,month=now.getUTCMonth(),day=Math.min(now.getUTCDate(),new Date(Date.UTC(year,month+1,0)).getUTCDate());
  return p.dateOfBirth<=new Date(Date.UTC(year,month,day));
}
export function celebrityPhotoOwner(p:CelebrityPhotoOwner|null,now:Date):p is CelebrityPhotoOwner{return celebrityPhotoAdult(p,now)&&p.celebrityApproved===true&&p.applicationStatus==="APPROVED";}
export function celebrityPhotoTier(ordinal:number):"FREE"|"PREMIUM"{if(!Number.isSafeInteger(ordinal)||ordinal<1)throw new Error("Invalid approval ordinal");return ordinal<=CELEBRITY_PHOTO_FREE_SLOTS?"FREE":"PREMIUM";}
export function nextCelebrityPhotoOrdinal(existing:readonly number[]):number{if(existing.some(n=>!Number.isSafeInteger(n)||n<1)||new Set(existing).size!==existing.length)throw new Error("Invalid existing approval slots");const next=Math.max(0,...existing)+1;if(!Number.isSafeInteger(next)||next>2147483647)throw new Error("Photo approval capacity reached");return next;}
export function eligibleCelebrityPhoto(photo:CelebrityPhotoSnapshot|null,owner:CelebrityPhotoOwner,now:Date):photo is CelebrityPhotoSnapshot {
  return celebrityPhotoOwner(owner,now)&&!!photo&&photo.ownerId===owner.id&&uuid(photo.id)&&uuid(photo.privateAssetId)&&photo.consentNoticeVersion===CELEBRITY_PHOTO_NOTICE_VERSION&&validDate(photo.consentGrantedAt)&&photo.consentGrantedAt<=now&&photo.moderationStatus==="APPROVED"&&photo.revokedAt===null&&validDate(photo.approvedAt)&&photo.approvedAt>=photo.consentGrantedAt&&photo.approvedAt<=now&&Number.isSafeInteger(photo.approvedOrdinal)&&photo.approvedOrdinal!>0&&photo.tier===celebrityPhotoTier(photo.approvedOrdinal!);
}
export type CelebrityPhotoAccessCheck={now:Date;owner:CelebrityPhotoOwner|null;viewer:CelebrityPhotoAdult|null;currentSession:boolean;blocked:boolean;photo:CelebrityPhotoSnapshot|null;entitlement:CelebrityEntitlementSnapshot|null;privateAssetVerified:boolean;revocableDeliveryVerified:boolean;purposeSpendVerified:boolean;pricingAndAtomicSpendReady:boolean};
/** Even once integrated, only an exact valid proof can authorize an already unlocked photo. */
export function evaluateCelebrityPhotoAccess(c:CelebrityPhotoAccessCheck):"HIDDEN"|"FREE"|"LOCKED"|"UNLOCKED" {
  const {owner,viewer,now,photo,entitlement:e}=c;
  if(!c.currentSession||c.blocked||!celebrityPhotoOwner(owner,now)||!celebrityPhotoAdult(viewer,now)||viewer.id===owner.id||!eligibleCelebrityPhoto(photo,owner,now)||!c.privateAssetVerified||!c.revocableDeliveryVerified)return "HIDDEN";
  if(photo.tier==="FREE")return "FREE";
  if(e){return e.photoId===photo.id&&e.ownerId===owner.id&&e.viewerId===viewer.id&&e.revokedAt===null&&typeof e.spendReference==="string"&&e.spendReference.length>0&&Number.isSafeInteger(e.creditsSpent)&&e.creditsSpent>0&&validDate(e.verifiedAt)&&e.verifiedAt>=photo.approvedAt!&&e.verifiedAt<=now&&c.purposeSpendVerified?"UNLOCKED":"HIDDEN";}
  return c.pricingAndAtomicSpendReady?"LOCKED":"HIDDEN";
}
export function celebrityPhotoAccess(c:CelebrityPhotoAccessCheck){return CELEBRITY_PHOTO_RUNTIME_READY?evaluateCelebrityPhotoAccess(c):"HIDDEN";}
export function canStartCelebrityPhotoUnlock(c:CelebrityPhotoAccessCheck,explicitConfirmation:boolean){return CELEBRITY_PHOTO_RUNTIME_READY&&explicitConfirmation===true&&evaluateCelebrityPhotoAccess(c)==="LOCKED";}
