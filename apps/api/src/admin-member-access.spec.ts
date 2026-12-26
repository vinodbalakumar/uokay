import { jest } from "@jest/globals";
import type { PrismaService } from "./prisma.service.js";
import type { PublicSupportService } from "./public-support.service.js";
import type { AdminPasswordService } from "./admin-password.service.js";
import type { AdminClaims } from "./admin-auth.guard.js";
jest.unstable_mockModule("./admin-auth.guard.js",()=>({AdminAuthGuard:class{}}));
jest.unstable_mockModule("./admin-auth.service.js",()=>({AdminAuthService:class{}}));
jest.unstable_mockModule("./prisma.service.js",()=>({PrismaService:class{}}));
const {AdminController}=await import("./admin.controller.js");
const admin:AdminClaims={sub:"00000000-0000-4000-8000-000000000001",typ:"admin",role:"ADMIN"};
const id="00000000-0000-4000-8000-000000000002";
function fixture(current: "ACTIVE"|"SUSPENDED"|"DELETION_PENDING") {
  const updatedAt=new Date("2026-12-25T12:00:00Z");
  let status=current;
  const updateMany=jest.fn(async (input:{data:{status:"ACTIVE"|"SUSPENDED"}})=>{status=input.data.status;return {count:1};});
  const revoke=jest.fn(async (..._args:unknown[])=>({count:2}));
  const audit=jest.fn(async (..._args:unknown[])=>({}));
  const db={user:{findUnique:async()=>({id,status,updatedAt}),findUniqueOrThrow:async()=>({id,status,updatedAt}),updateMany},
    refreshSession:{updateMany:revoke},adminAuditLog:{create:audit}};
  const tx=jest.fn(async (run:(value:typeof db)=>Promise<unknown>)=>run(db));
  const controller=new AdminController({...db,$transaction:tx} as unknown as PrismaService,{} as PublicSupportService,{} as AdminPasswordService);
  return {controller,updateMany,revoke,audit,tx};
}
describe("reviewed member access",()=>{
  it("prevents SUPPORT and stale confirmations without revoke or audit mutation",async()=>{
    const f=fixture("SUSPENDED");
    await expect(f.controller.updateUserAccess({...admin,role:"SUPPORT"},id,{status:"ACTIVE"})).rejects.toMatchObject({status:403});
    expect(f.tx).not.toHaveBeenCalled();
    await expect(f.controller.updateUserAccess(admin,id,{status:"SUSPENDED",expectedStatus:"ACTIVE"})).rejects.toMatchObject({status:409});
    expect(f.updateMany).not.toHaveBeenCalled();expect(f.revoke).not.toHaveBeenCalled();expect(f.audit).not.toHaveBeenCalled();
  });
  it("suspends, revokes active sessions and audits exact transition/count",async()=>{
    const f=fixture("ACTIVE");
    expect((await f.controller.updateUserAccess(admin,id,{status:"SUSPENDED",expectedStatus:"ACTIVE"})).data).toMatchObject({id,status:"SUSPENDED",revokedSessions:2});
    expect(f.revoke).toHaveBeenCalledWith(expect.objectContaining({where:{userId:id,revokedAt:null}}));
    expect(f.audit).toHaveBeenCalledWith({data:expect.objectContaining({action:"USER_SUSPENDED",metadata:{previousStatus:"ACTIVE",status:"SUSPENDED",revokedSessions:2}})});
  });
  it("legacy request still restores access, never restores old sessions; deletion pending is protected",async()=>{
    const f=fixture("SUSPENDED");
    expect((await f.controller.updateUserAccess(admin,id,{status:"ACTIVE"})).data).toMatchObject({status:"ACTIVE",revokedSessions:0});
    expect(f.revoke).not.toHaveBeenCalled();
    const deleting=fixture("DELETION_PENDING");
    await expect(deleting.controller.updateUserAccess(admin,id,{status:"ACTIVE"})).rejects.toMatchObject({status:409});
    expect(deleting.updateMany).not.toHaveBeenCalled();
  });
});
