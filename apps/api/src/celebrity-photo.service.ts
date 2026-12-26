import { ForbiddenException, Injectable } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import type { CelebrityPhotoReadiness, CelebrityPhotoConsentReadiness } from "@uokay/contracts";
import type { UserClaims } from "./current-user.decorator.js";
import { PrismaService } from "./prisma.service.js";
import { CELEBRITY_PHOTO_FREE_SLOTS, CELEBRITY_PHOTO_NOTICE, CELEBRITY_PHOTO_NOTICE_VERSION, CELEBRITY_PHOTO_RUNTIME_READY } from "./celebrity-photo-policy.js";
const denied=()=>new ForbiddenException({code:"CELEBRITY_PHOTO_NOT_ALLOWED",message:"This photo operation is unavailable."});
function missingSchema(error:unknown){
  if(!error||typeof error!=="object"||!("code" in error))return false;
  if(error.code==="P2021"||error.code==="P2022")return true;
  const meta=(error as {meta?:{code?:unknown}}).meta;
  return error.code==="P2010"&&meta?.code==="42P01";
}
@Injectable()
export class CelebrityPhotoService{
  constructor(private readonly prisma:PrismaService){}
  /** Constant, no existence oracle, private asset lookup, URLs, thumbnails or invented prices. */
  readiness(_actor:UserClaims,_creatorId:string):CelebrityPhotoReadiness{
    return {status:"UNAVAILABLE",freeSlots:CELEBRITY_PHOTO_FREE_SLOTS,photos:[],canUnlock:CELEBRITY_PHOTO_RUNTIME_READY};
  }
  consent(_actor:UserClaims):CelebrityPhotoConsentReadiness{
    return {available:CELEBRITY_PHOTO_RUNTIME_READY,noticeVersion:CELEBRITY_PHOTO_NOTICE_VERSION,purpose:CELEBRITY_PHOTO_NOTICE};
  }
  /** Even if the integration is OFF, a previously consented owner can retire their own
   * metadata. Revoke only; no claim, debit, refund, reapproval or media delivery. */
  async revoke(actor:UserClaims,photoId:string):Promise<{revocationStored:boolean;available:false}>{
    return this.prisma.$transaction(async tx=>{
      const now=new Date();
      const session=await tx.refreshSession.findFirst({where:{id:actor.sid,userId:actor.sub,revokedAt:null,OR:[{expiresAt:null},{expiresAt:{gt:now}}]},select:{id:true}});
      if(!session)throw denied();
      // Both access metadata and durable entitlements retire in the same transaction.
      // UUIDs use bound parameters; no provider path, file, raw photo or URL returned.
      await tx.$queryRaw(Prisma.sql`SELECT "id" FROM "users" WHERE "id"=${actor.sub}::uuid FOR UPDATE`);
      const retired=await tx.$queryRaw<Array<{id:string}>>(Prisma.sql`UPDATE "celebrity_private_photos" SET "revoked_at"=statement_timestamp() WHERE "id"=${photoId}::uuid AND "owner_id"=${actor.sub}::uuid AND "revoked_at" IS NULL RETURNING "id"`);
      if(retired.length){
        await tx.$executeRaw(Prisma.sql`UPDATE "celebrity_photo_entitlements" SET "revoked_at"=statement_timestamp() WHERE "photo_id"=${photoId}::uuid AND "owner_id"=${actor.sub}::uuid AND "revoked_at" IS NULL`);
      }
      return {revocationStored:retired.length===1,available:false as const};
    },{isolationLevel:"Serializable"}).catch((error:unknown)=>{if(missingSchema(error))return {revocationStored:false,available:false as const};throw error;});
  }
}
