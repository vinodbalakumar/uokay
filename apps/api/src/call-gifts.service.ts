import { BadRequestException, ConflictException, ForbiddenException, Injectable } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";
import type { CallGiftAvailability, CallGiftReceipt } from "@uokay/contracts";
import { PrismaService } from "./prisma.service.js";
import { qaRtcPairAllowed } from "./qa-rtc-pair.js";
import { configuration } from "./config.js";

export const CALL_GIFT_CATALOG = [{ code: "heart", label: "Heart", emoji: "❤️", credits: 5 }, { code: "clap", label: "Clap", emoji: "👏", credits: 10 }] as const;
const MODE = "QA_NONREDEEMABLE_SAME_UNIT";
const activeTtlMs = 5 * 60_000;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
type Row = { id:string; call_id:string; sender_id:string; recipient_id:string; gift_code:string; sender_points:number; recipient_points:number; receipt_mode:string; created_ms:bigint };
const selection = Prisma.sql`id,call_id,sender_id,recipient_id,gift_code,sender_points,recipient_points,receipt_mode,(extract(epoch from created_at)*1000)::bigint as created_ms`;
function enabled() { return configuration.nodeEnv === "development" && process.env.CALL_GIFT_RECEIPT_MODE === MODE; }
const unavailable = () => new ForbiddenException({code:"CALL_GIFT_UNAVAILABLE",message:"Call gifts are currently unavailable."});
function validId(id:string) { if(!uuid.test(id)) throw new BadRequestException({code:"CALL_GIFT_INVALID",message:"Invalid call or participant."}); }
function view(row:Row):CallGiftReceipt { return {id:row.id,callId:row.call_id,senderId:row.sender_id,recipientId:row.recipient_id,giftCode:row.gift_code,senderPoints:row.sender_points,recipientPoints:row.recipient_points,unit:"DEMO_UCOINS",redeemable:false,createdAt:new Date(Number(row.created_ms)).toISOString()}; }

@Injectable()
export class CallGiftsService {
  constructor(private readonly prisma:PrismaService) {}
  async catalog(userId:string,callId:string):Promise<CallGiftAvailability>{
    validId(callId);
    const call=await this.prisma.callSession.findUnique({where:{id:callId}});
    if(!call || (call.initiatorId!==userId && call.receiverId!==userId))throw unavailable();
    const available=enabled() && call.status==="ACTIVE" && call.provider==="LIVEKIT_LOCAL" && call.lastActivityAt.getTime()>Date.now()-activeTtlMs && await qaRtcPairAllowed(this.prisma,call.initiatorId,call.receiverId);
    return {available,items:CALL_GIFT_CATALOG.map(x=>({...x})),senderUnit:"DEMO_UCOINS",receiptUnit:"DEMO_UCOINS",redeemable:false,payoutAvailable:false};
  }
  async history(userId:string,callId:string):Promise<CallGiftReceipt[]>{
    validId(callId);
    const call=await this.prisma.callSession.findUnique({where:{id:callId},select:{initiatorId:true,receiverId:true}});
    if(!call || (call.initiatorId!==userId && call.receiverId!==userId))throw unavailable();
    const rows=await this.prisma.$queryRaw<Row[]>(Prisma.sql`SELECT ${selection} FROM call_gifts WHERE call_id=${callId}::uuid AND (sender_id=${userId}::uuid OR recipient_id=${userId}::uuid) ORDER BY created_at DESC,id DESC LIMIT 30`);
    return rows.map(view);
  }
  async send(userId:string,callId:string,recipientId:string,giftCode:string,key:string):Promise<CallGiftReceipt>{
    if(!enabled())throw unavailable();
    validId(userId);validId(callId);validId(recipientId);
    const gift=CALL_GIFT_CATALOG.find(x=>x.code===giftCode);
    if(!gift || !/^[a-zA-Z0-9._:-]{8,80}$/.test(key) || userId===recipientId)throw new BadRequestException({code:"CALL_GIFT_INVALID",message:"Choose a valid gift and another participant."});
    try{return await this.prisma.$transaction(async tx=>{
      // Same deterministic user lock order as direct calls; lock call before validation so hangup cannot race a debit.
      await tx.$queryRaw(Prisma.sql`SELECT id FROM users WHERE id IN (${Prisma.join([userId,recipientId].sort())}) ORDER BY id FOR UPDATE`);
      await tx.$queryRaw(Prisma.sql`SELECT id FROM call_sessions WHERE id=${callId}::uuid FOR UPDATE`);
      const call=await tx.callSession.findUnique({where:{id:callId}});
      if(!call || call.status!=="ACTIVE" || call.provider!=="LIVEKIT_LOCAL" || call.lastActivityAt.getTime()<=Date.now()-activeTtlMs || !call.receiverId || !((call.initiatorId===userId&&call.receiverId===recipientId)||(call.receiverId===userId&&call.initiatorId===recipientId)) || !await qaRtcPairAllowed(tx,call.initiatorId,call.receiverId))throw unavailable();
      if(await tx.userBlock.findFirst({where:{OR:[{blockerId:userId,blockedId:recipientId},{blockerId:recipientId,blockedId:userId}]},select:{id:true}}))throw unavailable();
      const [prior]=await tx.$queryRaw<Row[]>(Prisma.sql`SELECT ${selection} FROM call_gifts WHERE sender_id=${userId}::uuid AND idempotency_key=${key}`);
      if(prior){if(prior.call_id!==callId || prior.recipient_id!==recipientId || prior.gift_code!==gift.code || prior.receipt_mode!==MODE)throw new ConflictException({code:"CALL_GIFT_IDEMPOTENCY_CONFLICT",message:"This request was already used."});return view(prior);}
      const [credits,debits]=await Promise.all([tx.ledgerEntry.aggregate({where:{userId,direction:"CREDIT"},_sum:{credits:true}}),tx.ledgerEntry.aggregate({where:{userId,direction:"DEBIT"},_sum:{credits:true}})]);
      if((credits._sum.credits??0)-(debits._sum.credits??0)<gift.credits)throw new ConflictException({code:"CALL_GIFT_INSUFFICIENT_POINTS",message:"Not enough points for this gift."});
      const id=randomUUID();
      const [row]=await tx.$queryRaw<Row[]>(Prisma.sql`INSERT INTO call_gifts(id,call_id,sender_id,recipient_id,idempotency_key,gift_code,sender_points,recipient_points,receipt_mode) VALUES (${id}::uuid,${callId}::uuid,${userId}::uuid,${recipientId}::uuid,${key},${gift.code},${gift.credits},${gift.credits},${MODE}) RETURNING ${selection}`);
      if(!row)throw new Error("Gift receipt not created");
      await tx.ledgerEntry.createMany({data:[{userId,direction:"DEBIT",credits:gift.credits,reason:"CALL_GIFT_SENT",referenceId:id},{userId:recipientId,direction:"CREDIT",credits:gift.credits,reason:"CALL_GIFT_RECEIVED",referenceId:id}]});
      return view(row);
    },{isolationLevel:"Serializable"});}catch(error){if(typeof error==="object"&&error!==null&&"code" in error&&(error.code==="P2034"||error.code==="P2002"||(error.code==="P2010"&&"meta" in error&&typeof error.meta==="object"&&error.meta!==null&&"code" in error.meta&&["40001","23505"].includes(String(error.meta.code)))))throw new ConflictException({code:"CALL_GIFT_RETRY",message:"Gift state changed. Retry with the same request key."});throw error;}
  }
}
