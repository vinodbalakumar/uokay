import type { Prisma } from "@prisma/client";
import type { CreatorDiscoveryProfile } from "@uokay/contracts";
import { configuration } from "./config.js";
import { eligibleQaDemoAccount, qaDemoEnabled } from "./qa-demo-eligibility.js";
import { getQaOtpAdminTarget } from "./qa-otp-admin-authorization.js";
import { readQaOtpCredentials } from "./qa-otp-credentials.js";
import { calculateAge, publicCreatorCountryCode, toUserProfile } from "./users.js";

type BoundAccount = { id:string; phoneE164:string; qaTestAccount:boolean; status:string; acceptedTermsAt:Date|null; acceptedPrivacyAt:Date|null; dateOfBirth:Date|null; isDevelopmentSeed:boolean; featuredCelebrityQa?:boolean };
const eligible = (account: BoundAccount) => eligibleQaDemoAccount(account) && !account.isDevelopmentSeed && !!account.dateOfBirth && calculateAge(account.dateOfBirth) >= 18;
export function qaFeaturedEnabled() {
  return configuration.nodeEnv === "development" && qaDemoEnabled("QA_FEATURED_CELEBRITY_ENABLED") && !!configuration.qaOtpCredentialsFile && !!configuration.qaOtpOwnerAdminId;
}
async function bound(account: BoundAccount) {
  if (!eligible(account)) return false;
  try { return (await readQaOtpCredentials(configuration.qaOtpCredentialsFile)).some(row => row.enrollment !== true && row.userId === account.id && row.phoneE164 === account.phoneE164); }
  catch { return false; }
}
export async function qaFeaturedTarget(account: BoundAccount, adminId: string) {
  return qaFeaturedEnabled() && adminId === configuration.qaOtpOwnerAdminId && account.phoneE164 === getQaOtpAdminTarget("1680")?.phoneE164 && await bound(account);
}
export async function getQaFeaturedCelebrity(db: Pick<Prisma.TransactionClient,"user"|"userBlock"|"creatorFollow">, viewerId:string): Promise<CreatorDiscoveryProfile|null> {
  if(!qaFeaturedEnabled()) return null;
  const phone=getQaOtpAdminTarget("1680")?.phoneE164;
  if(!phone) return null;
  const viewer=await db.user.findUnique({where:{id:viewerId}});
  if(!viewer || !(await bound(viewer))) return null;
  const target=await db.user.findUnique({where:{phoneE164:phone},include:{
    defaultAvatar:true,
    initiatedCalls:{where:{status:{in:["QUEUED","RINGING","ACTIVE"]}},select:{id:true}},
    receivedCalls:{where:{status:{in:["QUEUED","RINGING","ACTIVE"]}},select:{id:true}},
  }});
  if(!target || target.id === viewerId || target.featuredCelebrityQa !== true || target.celebrityApproved || !(await bound(target))) return null;
  if(await db.userBlock.findFirst({where:{OR:[{blockerId:viewerId,blockedId:target.id},{blockerId:target.id,blockedId:viewerId}]},select:{id:true}}))return null;
  // No automatic room or creator application. A designation alone is not live media.
  return {...toUserProfile(target),publicCountryCode:publicCreatorCountryCode(target),featuredCelebrity:true,displayName:target.nickname,isFollowing:!!await db.creatorFollow.findUnique({where:{followerId_creatorId:{followerId:viewerId,creatorId:target.id}},select:{followerId:true}}),liveRoom:null};
}
