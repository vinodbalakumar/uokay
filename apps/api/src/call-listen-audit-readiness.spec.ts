import type { PrismaService } from "./prisma.service.js";
import { CallListenAuditService } from "./call-listen-audit.service.js";
import type { AdminClaims } from "./admin-auth.guard.js";
import { CALL_LISTEN_AUDIT_NOTICE_VERSION, CALL_LISTEN_AUDIT_RUNTIME_READY, CALL_LISTEN_AUDIT_PURPOSE } from "./call-listen-audit-policy.js";

describe("admin live audio audit readiness",()=>{
  const service=new CallListenAuditService({} as PrismaService);
  const owner={sub:"fixture-admin",role:"ADMIN",typ:"admin"} as AdminClaims;
  it("reads the authoritative policy without calling service or database and never returns a credential",()=>{
    const result=service.adminReadiness(owner);
    expect(result).toMatchObject({available:CALL_LISTEN_AUDIT_RUNTIME_READY,canOffer:false,canListen:false,listening:false,recording:false,
      scope:"ACTIVE_ONE_TO_ONE_SAFETY_CASE",mediaScope:"AUDIO_ONLY",canPublishAudio:false,canPublishVideo:false,canPublishData:false,canSubscribeVideo:false,
      requiresBothConsents:true,requiresVisibleIndicator:true,requiresImmediateRevocation:true,
      purpose:CALL_LISTEN_AUDIT_PURPOSE,noticeVersion:CALL_LISTEN_AUDIT_NOTICE_VERSION});
    expect(result.available).toBe(false);
    expect(Object.keys(result)).not.toContain("token");
    expect(Object.keys(result)).not.toContain("requestId");
  });
  it.each(["SUPPORT","MODERATOR"] as const)("denies %s access",role=>{
    expect(()=>service.adminReadiness({...owner,role})).toThrow("This audit request is not available to this account.");
  });
});
