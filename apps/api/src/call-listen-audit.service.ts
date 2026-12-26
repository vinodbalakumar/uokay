import { ConflictException, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { Prisma, type CallListenAuditRequest, type CallListenAuditState } from "@prisma/client";
import type { AdminClaims } from "./admin-auth.guard.js";
import type { UserClaims } from "./current-user.decorator.js";
import { PrismaService } from "./prisma.service.js";
import { CALL_LISTEN_AUDIT_RUNTIME_READY, CALL_LISTEN_AUDIT_NOTICE_VERSION, CALL_LISTEN_AUDIT_PURPOSE, CALL_LISTEN_AUDIT_TTL_MS, eligibleAuditCase, isOpenAuditState, reconcileListenAudit, type CallScope } from "./call-listen-audit-policy.js";

const unavailable = () => new ConflictException({ code: "LISTEN_AUDIT_UNAVAILABLE", message: "Live audio audit is not available." });
const denied = () => new ForbiddenException({ code: "LISTEN_AUDIT_NOT_ALLOWED", message: "This audit request is not available to this account." });
const adult = (dob: Date | null, now: Date) => !!dob && dob <= new Date(Date.UTC(now.getUTCFullYear()-18,now.getUTCMonth(),now.getUTCDate()));
async function loadCall(tx: Prisma.TransactionClient, callId: string, now: Date): Promise<CallScope | null> {
  const call = await tx.callSession.findUnique({ where: { id: callId }, select: { id:true,initiatorId:true,receiverId:true,status:true,provider:true,startedAt:true,endedAt:true,
    initiator:{select:{status:true,dateOfBirth:true}},receiver:{select:{status:true,dateOfBirth:true}} } });
  if (!call) return null;
  return { id:call.id,initiatorId:call.initiatorId,receiverId:call.receiverId,status:call.status,provider:call.provider,startedAt:call.startedAt,endedAt:call.endedAt,
    adultParticipants: call.initiator.status==="ACTIVE" && call.receiver?.status==="ACTIVE" && adult(call.initiator.dateOfBirth,now) && adult(call.receiver.dateOfBirth,now) };
}
async function lockCall(tx: Prisma.TransactionClient, callId: string) {
  await tx.$queryRaw(Prisma.sql`SELECT "id" FROM "call_sessions" WHERE "id"=${callId}::uuid FOR UPDATE`);
}
async function loadReport(tx: Prisma.TransactionClient, reportId: string) {
  await tx.$queryRaw(Prisma.sql`SELECT "id" FROM "safety_reports" WHERE "id"=${reportId}::uuid FOR UPDATE`);
  return tx.safetyReport.findUnique({where:{id:reportId},select:{id:true,reporterId:true,subjectId:true,status:true,category:true,createdAt:true}});
}
async function appendEvent(tx: Prisma.TransactionClient, requestId: string, action: string, actorType: "ADMIN"|"PARTICIPANT"|"SYSTEM", actorId: string | null, now: Date) {
  await tx.callListenAuditEvent.create({data:{requestId,action,actorType,actorId,createdAt:now}});
}
async function transition(tx: Prisma.TransactionClient, request: CallListenAuditRequest, state: CallListenAuditState, actorType: "ADMIN"|"PARTICIPANT"|"SYSTEM", actorId: string|null, now: Date) {
  if (request.state===state || !isOpenAuditState(request.state)) return request;
  const changed=await tx.callListenAuditRequest.update({where:{id:request.id},data:{state,closedAt:isOpenAuditState(state)?null:now}});
  await appendEvent(tx,request.id,state==="CONSENTED"?"BOTH_AFFIRMED":state,actorType,actorId,now);
  return changed;
}
async function activeSession(tx: Prisma.TransactionClient,userId:string,sessionId:string,now:Date) {
  return Boolean(await tx.refreshSession.findFirst({where:{id:sessionId,userId,revokedAt:null,OR:[{expiresAt:null},{expiresAt:{gt:now}}]},select:{id:true}}));
}
async function reconcile(tx: Prisma.TransactionClient, request: CallListenAuditRequest, call: CallScope | null, now:Date) {
  if (!isOpenAuditState(request.state)) return request;
  const [report,admin,affirmations]=await Promise.all([
    loadReport(tx,request.reportId),
    tx.adminAccount.findFirst({where:{id:request.adminId,role:"ADMIN",isActive:true},select:{id:true}}),
    tx.callListenAuditAffirmation.findMany({where:{requestId:request.id}}),
  ]);
  const bound=await Promise.all(affirmations.map(async a=>({...a,activeSession:await activeSession(tx,a.userId,a.sessionId,now)})));
  const next=reconcileListenAudit({request,call,report,assignedAdminActive:!!admin,affirmations:bound,now});
  return transition(tx,request,next,"SYSTEM",null,now);
}
function publicStatus(request: CallListenAuditRequest | null, ownAffirmed=false) {
  // No room/audio token or media activation even after both affirm.
  return { available:CALL_LISTEN_AUDIT_RUNTIME_READY, state:request?.state??"UNAVAILABLE",requestId:request?.id??null,
    expiresAt:request?.expiresAt.toISOString()??null,ownAffirmed,noticeVersion:CALL_LISTEN_AUDIT_NOTICE_VERSION,purpose:CALL_LISTEN_AUDIT_PURPOSE,
    listening:false,recording:false,canListen:false,canOffer:CALL_LISTEN_AUDIT_RUNTIME_READY && request?.state==="PENDING" };
}

@Injectable()
export class CallListenAuditService {
  constructor(private readonly prisma:PrismaService) {}

  adminReadiness(admin: AdminClaims) {
    if(admin.role !== "ADMIN") throw denied();
    // Shared runtime policy remains authoritative. This method reports readiness,
    // never accepts consent, creates an audit case, returns a token, or initiates media.
    return {
      available: CALL_LISTEN_AUDIT_RUNTIME_READY, canOffer:false, canListen:false, listening:false, recording:false,
      scope:"ACTIVE_ONE_TO_ONE_SAFETY_CASE", mediaScope:"AUDIO_ONLY", canPublishAudio:false,
      canPublishVideo:false, canPublishData:false, canSubscribeVideo:false,
      requiresBothConsents:true, requiresVisibleIndicator:true, requiresImmediateRevocation:true,
      noticeVersion:CALL_LISTEN_AUDIT_NOTICE_VERSION, purpose:CALL_LISTEN_AUDIT_PURPOSE,
      consentWindowSeconds:CALL_LISTEN_AUDIT_TTL_MS/1000,
    } as const;
  }

  async request(admin: AdminClaims,callId:string,reportId:string) {
    if(admin.role!=="ADMIN") throw denied();
    // No live solicitation, case data read or persistence before provider/indicator/removal proof.
    if(!CALL_LISTEN_AUDIT_RUNTIME_READY) throw unavailable();
    return this.prisma.$transaction(async tx=>{
      await lockCall(tx,callId);
      const now=new Date();
      const [call,report,assigned]=await Promise.all([loadCall(tx,callId,now),loadReport(tx,reportId),
        tx.adminAccount.findFirst({where:{id:admin.sub,role:"ADMIN",isActive:true},select:{id:true}})]);
      if(!assigned||!eligibleAuditCase(call,report,now)||!call?.receiverId) throw denied();
      const previous=await tx.callListenAuditRequest.findUnique({where:{callId}});
      if(previous) throw new ConflictException({code:"LISTEN_AUDIT_ALREADY_REQUESTED",message:"An audit decision already exists for this call."});
      const row=await tx.callListenAuditRequest.create({data:{callId,reportId,adminId:admin.sub,initiatorId:call.initiatorId,receiverId:call.receiverId,
        noticeVersion:CALL_LISTEN_AUDIT_NOTICE_VERSION,createdAt:now,expiresAt:new Date(now.getTime()+CALL_LISTEN_AUDIT_TTL_MS)}});
      await appendEvent(tx,row.id,"REQUESTED","ADMIN",admin.sub,now);
      return publicStatus(row);
    });
  }

  async participantStatus(actor:UserClaims,callId:string) {
    return this.prisma.$transaction(async tx=>{
      await lockCall(tx,callId);
      const now=new Date();
      const call=await loadCall(tx,callId,now);
      if(!call||![call.initiatorId,call.receiverId].includes(actor.sub))throw new NotFoundException({code:"CALL_NOT_FOUND",message:"Call not found."});
      // Current source never creates records while hard-off. No un-applied table reads here.
      if(!CALL_LISTEN_AUDIT_RUNTIME_READY)return publicStatus(null);
      const row=await tx.callListenAuditRequest.findUnique({where:{callId}});
      if(!row)return publicStatus(null);
      const updated=await reconcile(tx,row,call,now);
      const own=await tx.callListenAuditAffirmation.findUnique({where:{requestId_userId:{requestId:row.id,userId:actor.sub}}});
      return publicStatus(updated,Boolean(own&&own.sessionId===actor.sid&&isOpenAuditState(updated.state)));
    });
  }

  async adminStatus(admin:AdminClaims,callId:string,requestId:string) {
    if(admin.role!=="ADMIN")throw denied();
    if(!CALL_LISTEN_AUDIT_RUNTIME_READY)throw unavailable();
    return this.prisma.$transaction(async tx=>{
      await lockCall(tx,callId);
      const now=new Date();
      const row=await tx.callListenAuditRequest.findFirst({where:{id:requestId,callId,adminId:admin.sub}});
      if(!row)throw denied();
      return publicStatus(await reconcile(tx,row,await loadCall(tx,callId,now),now));
    });
  }

  async decide(actor:UserClaims,callId:string,requestId:string,decision:{accepted:boolean;noticeVersion:string;indicatorAcknowledged:boolean}) {
    if(!CALL_LISTEN_AUDIT_RUNTIME_READY)throw unavailable();
    return this.prisma.$transaction(async tx=>{
      await lockCall(tx,callId);
      const now=new Date();
      const call=await loadCall(tx,callId,now);
      const row=await tx.callListenAuditRequest.findFirst({where:{id:requestId,callId}});
      if(!call||!row||![row.initiatorId,row.receiverId].includes(actor.sub)||
        ![call.initiatorId,call.receiverId].includes(actor.sub)||!await activeSession(tx,actor.sub,actor.sid,now))throw denied();
      const current=await reconcile(tx,row,call,now);
      if(!isOpenAuditState(current.state))return publicStatus(current);
      if(decision.accepted===false)return publicStatus(await transition(tx,current,"DECLINED","PARTICIPANT",actor.sub,now));
      if(decision.accepted!==true||decision.noticeVersion!==CALL_LISTEN_AUDIT_NOTICE_VERSION||decision.indicatorAcknowledged!==true)throw denied();
      const existing=await tx.callListenAuditAffirmation.findUnique({where:{requestId_userId:{requestId,userId:actor.sub}}});
      if(existing) {
        if(existing.sessionId!==actor.sid||existing.noticeVersion!==decision.noticeVersion||!existing.indicatorAcknowledged)throw denied();
      } else {
        await tx.callListenAuditAffirmation.create({data:{requestId,userId:actor.sub,sessionId:actor.sid,noticeVersion:decision.noticeVersion,indicatorAcknowledged:true,affirmedAt:now}});
        await appendEvent(tx,requestId,"AFFIRMED","PARTICIPANT",actor.sub,now);
      }
      return publicStatus(await reconcile(tx,current,call,now),true);
    });
  }

  async revoke(actor:UserClaims,callId:string,requestId:string) {
    // Revocation may be called by the authenticated participant even after
    // session change. It never grants access. Unlike grant it has no ON gate:
    // any existing persisted request must remain withdrawable after disabling.
    return this.prisma.$transaction(async tx=>{
      await lockCall(tx,callId);
      const now=new Date();
      const row=await tx.callListenAuditRequest.findFirst({where:{id:requestId,callId}});
      const call=await loadCall(tx,callId,now);
      if(!call||!row||![row.initiatorId,row.receiverId].includes(actor.sub)||
        ![call.initiatorId,call.receiverId].includes(actor.sub)||!await activeSession(tx,actor.sub,actor.sid,now))throw denied();
      return publicStatus(await transition(tx,row,"REVOKED","PARTICIPANT",actor.sub,now));
    }).catch((error: unknown) => {
      if (typeof error === "object" && error !== null && "code" in error && (error.code === "P2021" || error.code === "P2022")) throw unavailable();
      throw error;
    });
  }
}
