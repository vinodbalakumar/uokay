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
