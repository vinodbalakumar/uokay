import type { PrismaService } from "./prisma.service.js";
import { CallListenAuditService } from "./call-listen-audit.service.js";
import type { AdminClaims } from "./admin-auth.guard.js";
const admin = {sub:"admin",role:"ADMIN",typ:"admin"} as AdminClaims;
describe("call listen audit hard off",()=>{
  const deniedPrisma={} as PrismaService;
  it("does not solicit participants or access a case even for an authorized admin",async()=>{
    await expect(new CallListenAuditService(deniedPrisma).request(admin,"call","report")).rejects.toMatchObject({response:{code:"LISTEN_AUDIT_UNAVAILABLE"}});
  });
  it.each(["SUPPORT","MODERATOR"] as const)("refuses non-ADMIN role %s before DB",async role=>{
    await expect(new CallListenAuditService(deniedPrisma).request({...admin,role},"call","report")).rejects.toMatchObject({response:{code:"LISTEN_AUDIT_NOT_ALLOWED"}});
  });
  it("does not grant participant consent when capability OFF",async()=>{
    await expect(new CallListenAuditService(deniedPrisma).decide({sub:"one",sid:"sid",typ:"user"},"call","req",{accepted:true,noticeVersion:"1",indicatorAcknowledged:true})).rejects.toMatchObject({response:{code:"LISTEN_AUDIT_UNAVAILABLE"}});
  });
});

describe("participant-visible hard-off status",()=>{
  const call={id:"call",initiatorId:"one",receiverId:"two",status:"ACTIVE",provider:"LIVEKIT_LOCAL",startedAt:new Date(),endedAt:null,
    initiator:{status:"ACTIVE",dateOfBirth:new Date("1990-01-01")},receiver:{status:"ACTIVE",dateOfBirth:new Date("1990-01-01")}};
  const tx={$queryRaw:async()=>[],callSession:{findUnique:async()=>call}};
  // No audit request tables or provider dependencies installed: hard-off
  // status cannot solicit, read private cases, issue tokens or start media.
  const service=new CallListenAuditService({$transaction:async<T>(fn:(x:typeof tx)=>Promise<T>)=>fn(tx)} as unknown as PrismaService);
  it("returns explicit unavailable status to participant without audit data access",async()=>{
    const status=await service.participantStatus({sub:"two",sid:"sid",typ:"user"},"call");
    expect(status).toMatchObject({available:false,state:"UNAVAILABLE",requestId:null,canOffer:false,canListen:false,listening:false,recording:false});
    expect(JSON.stringify(status)).not.toMatch(/token|sessionId|reportId|adminId|credential|otp/i);
  });
  it("does not show any status to an unrelated account",async()=>{
    await expect(service.participantStatus({sub:"outsider",sid:"sid",typ:"user"},"call")).rejects.toMatchObject({response:{code:"CALL_NOT_FOUND"}});
  });
});