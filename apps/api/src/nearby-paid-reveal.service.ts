import { createHash, randomBytes } from "node:crypto";
import { ConflictException, ForbiddenException, Inject, Injectable, Optional } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import type { NearbyPaidPreviewResponse } from "@uokay/contracts";
import type { UserClaims } from "./current-user.decorator.js";
import { PrismaService } from "./prisma.service.js";
import { activeNearbyConsent, lockedNearbyCard, nearbyAdultProfile, nearbyCoarseLocation, privateNearbyScope, unavailableNearbyPreview, NEARBY_CARD_TTL_MS, NEARBY_PAID_REVEAL_RUNTIME_READY, NEARBY_REVEAL_NOTICE, NEARBY_REVEAL_NOTICE_VERSION } from "./nearby-paid-reveal-policy.js";

export const NEARBY_PRIVATE_ASSET_VERIFIER=Symbol("NEARBY_PRIVATE_ASSET_VERIFIER");
/** Trusted server integration only. No implementation installed: a client
 * UUID or claimed blur is never sufficient proof of private asset ownership. */
export interface NearbyPrivateAssetVerifier{
  inspect(ownerId:string,assetId:string):Promise<{ownerId:string;assetId:string;privateAcl:boolean;notPublicAvatar:boolean;metadataStripped:boolean;serverDerivativeVerified:boolean}|null>;
}
const selection={
  id:true,status:true,dateOfBirth:true,acceptedPrivacyAt:true,acceptedTermsAt:true,onboardingCompleted:true,
  qaTestAccount:true,isDevelopmentSeed:true,autoLocationEnabled:true,showLocation:true,
  locationSource:true,locationIsApproximate:true,locationCountryCode:true,locationCity:true,locationState:true,locationUpdatedAt:true,
  gender:true,discoveryPreference:true,languages:true,interests:true,
} satisfies Prisma.UserSelect;
const unavailable=()=>new ConflictException({code:"NEARBY_REVEAL_UNAVAILABLE",message:"Private nearby reveals are not available."});
const denied=()=>new ForbiddenException({code:"NEARBY_REVEAL_NOT_ALLOWED",message:"This private reveal option is not available."});
const hash=(token:string)=>createHash("sha256").update(token).digest("hex");
async function activeSession(tx:Prisma.TransactionClient,actor:UserClaims,now:Date){
  return !!await tx.refreshSession.findFirst({where:{id:actor.sid,userId:actor.sub,revokedAt:null,OR:[{expiresAt:null},{expiresAt:{gt:now}}]},select:{id:true}});
}
async function lockOwner(tx:Prisma.TransactionClient,ownerId:string){
  await tx.$queryRaw(Prisma.sql`SELECT "id" FROM "users" WHERE "id"=${ownerId}::uuid FOR UPDATE`);
}
function missingSchema(error:unknown){
  return typeof error==="object"&&error!==null&&"code" in error&&(error.code==="P2021"||error.code==="P2022");
}
function publicConsent(enabled:boolean){
  return {available:NEARBY_PAID_REVEAL_RUNTIME_READY,enabled,noticeVersion:NEARBY_REVEAL_NOTICE_VERSION,purpose:NEARBY_REVEAL_NOTICE};
}

@Injectable()
export class NearbyPaidRevealService{
  constructor(private readonly prisma:PrismaService,@Optional() @Inject(NEARBY_PRIVATE_ASSET_VERIFIER) private readonly assets?:NearbyPrivateAssetVerifier){}
  private async verifiedPrivateAsset(ownerId:string,assetId:string){
    const asset=await this.assets?.inspect(ownerId,assetId);
    return !!asset&&asset.ownerId===ownerId&&asset.assetId===assetId&&asset.privateAcl&&asset.notPublicAvatar&&asset.metadataStripped&&asset.serverDerivativeVerified;
  }

  async consent(actor:UserClaims){
    if(!NEARBY_PAID_REVEAL_RUNTIME_READY)return publicConsent(false);
    const now=new Date();
    const row=await this.prisma.nearbyRevealConsent.findUnique({where:{ownerId:actor.sub}});
    return publicConsent(activeNearbyConsent(row,actor.sub,now));
  }

  async grant(actor:UserClaims,input:{accepted:boolean;noticeVersion:string;privateAssetId:string}){
    // Current runtime returns before any DB write or asset lookup.
    if(!NEARBY_PAID_REVEAL_RUNTIME_READY||!this.assets)throw unavailable();
    if(input.accepted!==true||input.noticeVersion!==NEARBY_REVEAL_NOTICE_VERSION||
       !await this.verifiedPrivateAsset(actor.sub,input.privateAssetId))throw denied();
    return this.prisma.$transaction(async tx=>{
      await lockOwner(tx,actor.sub);
      const now=new Date();
      const owner=await tx.user.findUnique({where:{id:actor.sub},select:selection});
      if(!nearbyAdultProfile(owner,now)||!await activeSession(tx,actor,now))throw denied();
      const old=await tx.nearbyRevealConsent.findUnique({where:{ownerId:actor.sub}});
      if(activeNearbyConsent(old,actor.sub,now)&&old.privateAssetId===input.privateAssetId)return publicConsent(true);
      // Consent is separate; never modify city sharing, public avatar or ordinary discovery.
      const revision=(old?.revision??0)+1;
      const binding={revision,noticeVersion:input.noticeVersion,privateAssetId:input.privateAssetId,grantedAt:now,revokedAt:null};
      await tx.nearbyRevealConsent.upsert({where:{ownerId:actor.sub},create:{ownerId:actor.sub,...binding},update:binding});
      await tx.nearbyRevealCard.updateMany({where:{ownerId:actor.sub,revokedAt:null},data:{revokedAt:now}});
      await tx.nearbyRevealEntitlement.updateMany({where:{ownerId:actor.sub,revokedAt:null},data:{revokedAt:now}});
      return publicConsent(true);
    });
  }

  async revoke(actor:UserClaims){
    // Never rely on ON gate for owner withdrawal after a future rollout.
    // Missing tables before migration do not imply that any revocation was stored.
    return this.prisma.$transaction(async tx=>{
      await lockOwner(tx,actor.sub);
      const now=new Date();
      if(!await activeSession(tx,actor,now))throw denied();
      const updated=await tx.nearbyRevealConsent.updateMany({where:{ownerId:actor.sub,revokedAt:null},data:{revokedAt:now,revision:{increment:1}}});
      await tx.nearbyRevealCard.updateMany({where:{ownerId:actor.sub,revokedAt:null},data:{revokedAt:now}});
      await tx.nearbyRevealEntitlement.updateMany({where:{ownerId:actor.sub,revokedAt:null},data:{revokedAt:now}});
      // Revocation is access control only; no unapproved debit/refund.
      return {...publicConsent(false),revocationStored:updated.count>0};
    }).catch((error:unknown)=>{if(missingSchema(error))return {...publicConsent(false),revocationStored:false};throw error;});
  }

  async list(actor:UserClaims,limit:number,filters:{languages?:string[];topics?:string[]}):Promise<NearbyPaidPreviewResponse>{
    if(!NEARBY_PAID_REVEAL_RUNTIME_READY||!this.assets)return unavailableNearbyPreview();
    const now=new Date();
    const viewer=await this.prisma.user.findUnique({where:{id:actor.sub},select:selection});
    if(!nearbyAdultProfile(viewer,now)||!nearbyCoarseLocation(viewer,now)||!await activeSession(this.prisma,actor,now))return {status:"LOCATION_REQUIRED",cards:[],canUnlock:false};
    const relationships=await this.prisma.userBlock.findMany({where:{OR:[{blockerId:actor.sub},{blockedId:actor.sub}]},select:{blockerId:true,blockedId:true}});
    const excluded=new Set([actor.sub,...relationships.flatMap(r=>[r.blockerId,r.blockedId])]);
    const candidates=await this.prisma.nearbyRevealConsent.findMany({where:{ownerId:{notIn:[...excluded]},revokedAt:null,noticeVersion:NEARBY_REVEAL_NOTICE_VERSION,
      owner:{status:"ACTIVE",showLocation:true,autoLocationEnabled:true,locationSource:"DEVICE_GPS",locationIsApproximate:true,locationCountryCode:{equals:viewer.locationCountryCode!.trim(),mode:"insensitive"} }},
      orderBy:{grantedAt:"desc"},take:100,include:{owner:{select:selection}}});
    const verified: Array<{ownerId:string;revision:number;scope:"CITY"|"STATE"}>=[];
    const bounded=Math.min(25,Math.max(1,limit));
    for(const candidate of candidates){
      const scope=privateNearbyScope(viewer,candidate.owner,now,excluded.has(candidate.ownerId),filters);
      if(!scope||!activeNearbyConsent(candidate,candidate.ownerId,now)||!await this.verifiedPrivateAsset(candidate.ownerId,candidate.privateAssetId))continue;
      verified.push({ownerId:candidate.ownerId,revision:candidate.revision,scope});
      if(verified.length>=bounded)break;
    }
    return this.prisma.$transaction<NearbyPaidPreviewResponse>(async tx=>{
      // One current page of handles per viewer session, nothing identifying a target.
      const ids=[...new Set([actor.sub,...verified.map(c=>c.ownerId)])].sort();
      await tx.$queryRaw(Prisma.sql`SELECT "id" FROM "users" WHERE "id" IN (${Prisma.join(ids.map(id=>Prisma.sql`${id}::uuid`))}) ORDER BY "id" FOR UPDATE`);
      const fresh=new Date();
      const currentViewer=await tx.user.findUnique({where:{id:actor.sub},select:selection});
      if(!nearbyAdultProfile(currentViewer,fresh)||!nearbyCoarseLocation(currentViewer,fresh))return {status:"LOCATION_REQUIRED",cards:[],canUnlock:false};
      if(!await activeSession(tx,actor,fresh))throw denied();
      await tx.nearbyRevealCard.deleteMany({where:{viewerId:actor.sub,viewerSessionId:actor.sid}});
      const cards:NearbyPaidPreviewResponse["cards"]=[];
      for(const candidate of verified){
        const [consent,currentOwner,blocked]=await Promise.all([
          tx.nearbyRevealConsent.findUnique({where:{ownerId:candidate.ownerId}}),
          tx.user.findUnique({where:{id:candidate.ownerId},select:selection}),
          tx.userBlock.findFirst({where:{OR:[{blockerId:actor.sub,blockedId:candidate.ownerId},{blockerId:candidate.ownerId,blockedId:actor.sub}]},select:{id:true}}),
        ]);
        if(!activeNearbyConsent(consent,candidate.ownerId,fresh)||consent.revision!==candidate.revision||!currentOwner)continue;
        const scope=privateNearbyScope(currentViewer,currentOwner,fresh,!!blocked,filters);
        if(!scope)continue;
        const token=randomBytes(32).toString("base64url");
        await tx.nearbyRevealCard.create({data:{tokenHash:hash(token),ownerId:candidate.ownerId,viewerId:actor.sub,viewerSessionId:actor.sid,consentRevision:candidate.revision,
          matchScope:scope,createdAt:fresh,expiresAt:new Date(fresh.getTime()+NEARBY_CARD_TTL_MS)}});
        cards.push(lockedNearbyCard(token,scope));
      }
      return {status:cards.length?"READY":"NO_MATCHES",cards,canUnlock:false};
    });
  }

  async reveal(_actor:UserClaims,_cardId:string):Promise<never>{
    // No spend, entitlement creation, photo read, profile lookup, or token
    // delivery exists until the approved billing+private-image integrations.
    throw unavailable();
  }
}
