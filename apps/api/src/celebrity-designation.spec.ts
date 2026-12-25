import { AdminController } from "./admin.controller.js";
import { toUserProfile } from "./users.js";
import { canManageCelebrityDesignation } from "./admin-authorization.js";

const id="00000000-0000-4000-8000-000000000001";
const adminId="00000000-0000-4000-8000-000000000002";
const activeUser={ id, celebrityApproved:false, status:"ACTIVE", qaTestAccount:false, isDevelopmentSeed:false, dateOfBirth:new Date("1990-01-01"), acceptedPrivacyAt:new Date("2025-01-01"), acceptedTermsAt:new Date("2025-01-01"), updatedAt:new Date("2026-01-01") };
function fixture(overrides: Record<string,unknown> = {}, updateCount=1) {
  const user={...activeUser,...overrides};
  const updates=jest.fn(async (_args: any)=>({count:updateCount}));
  const audit=jest.fn(async (_args: any)=>({}));
  const tx={user:{findUnique:jest.fn(async()=>user),updateMany:updates},adminAuditLog:{create:audit}};
  const transact=jest.fn(async (fn: any)=>fn(tx));
  const controller=new AdminController({$transaction:transact} as any,{} as any,{} as any);
  return {controller, updates, audit, transact};
}
const admin={sub:adminId,typ:"admin" as const,role:"ADMIN" as const};
describe("separate celebrity designation",()=>{
  it("only ADMIN has designation permission; generic MODERATOR/SUPPORT rejected before DB",async()=>{
    expect(canManageCelebrityDesignation("ADMIN")).toBe(true);
    for (const role of ["MODERATOR","SUPPORT"] as const) {
      const f=fixture(); expect(canManageCelebrityDesignation(role)).toBe(false);
      await expect(f.controller.designateCelebrity({...admin,role},id,{approved:true,reason:"Reviewed eligibility"})).rejects.toMatchObject({status:403});
      expect(f.transact).not.toHaveBeenCalled();
    }
  });
  it("requires explicit boolean and non-empty private review rationale",async()=>{
    const f=fixture();
    await expect(f.controller.designateCelebrity(admin,id,{approved:true,reason:"  "})).rejects.toThrow();
    await expect(f.controller.designateCelebrity(admin,id,{approved:"true",reason:"Reviewed eligibility"} as any)).rejects.toThrow();
    expect(f.transact).not.toHaveBeenCalled();
  });
  it("only explicit approval changes classification and writes a private reason atomically",async()=>{
    const f=fixture();
    await expect(f.controller.designateCelebrity(admin,id,{approved:true,reason:"Reviewed documented public role"})).resolves.toEqual({data:{id,celebrityApproved:true,changed:true}});
    expect(f.updates).toHaveBeenCalledWith({where:{id,celebrityApproved:false,updatedAt:activeUser.updatedAt},data:{celebrityApproved:true}});
    expect(f.audit).toHaveBeenCalledWith({data:{adminId,action:"CELEBRITY_APPROVED",targetType:"User",targetId:id,metadata:{previous:false,approved:true,reason:"Reviewed documented public role"}}});
    expect(f.transact).toHaveBeenCalledWith(expect.any(Function),{isolationLevel:"Serializable"});
  });
  it("rejects ineligible accounts including QA, seed, minor, unconsented, suspended",async()=>{
    for(const u of [{qaTestAccount:true},{isDevelopmentSeed:true},{dateOfBirth:new Date("2020-01-01")},{dateOfBirth:null},{acceptedPrivacyAt:null},{acceptedTermsAt:null},{status:"SUSPENDED"}]){
      const f=fixture(u);await expect(f.controller.designateCelebrity(admin,id,{approved:true,reason:"Reviewed eligibility"})).rejects.toThrow();
      expect(f.updates).not.toHaveBeenCalled();expect(f.audit).not.toHaveBeenCalled();
    }
  });
  it("revokes even suspended classification, no-op repeat creates no duplicate audit",async()=>{
    const f=fixture({celebrityApproved:true,status:"SUSPENDED"});
    await expect(f.controller.designateCelebrity(admin,id,{approved:false,reason:"Designation revoked"})).resolves.toEqual({data:{id,celebrityApproved:false,changed:true}});
    expect(f.audit).toHaveBeenCalledWith(expect.objectContaining({data:expect.objectContaining({action:"CELEBRITY_REVOKED"})}));
    const repeated=fixture({celebrityApproved:false});
    await expect(repeated.controller.designateCelebrity(admin,id,{approved:false,reason:"Designation revoked"})).resolves.toEqual({data:{id,celebrityApproved:false,changed:false}});
    expect(repeated.updates).not.toHaveBeenCalled();expect(repeated.audit).not.toHaveBeenCalled();
  });
  it("concurrent update rejects and never emits a false audit",async()=>{
    const f=fixture({},0);await expect(f.controller.designateCelebrity(admin,id,{approved:true,reason:"Reviewed eligibility"})).rejects.toThrow();
    expect(f.audit).not.toHaveBeenCalled();
  });
  it("public serialization exposes only explicit boolean, not review metadata or approved creator inference",()=>{
    const base={id,nickname:"Fixture",dateOfBirth:null,avatarUrl:null,bio:null,languages:[],interests:[],lastSeenAt:null,callAvailability:null,gender:null,audioCallsEnabled:false,videoCallsEnabled:false,defaultAvatarId:null,creatorApplication:{status:"APPROVED"},reason:"Private internal review"};
    expect(toUserProfile(base)).toMatchObject({celebrityApproved:false});
    expect(toUserProfile({...base,celebrityApproved:false})).toMatchObject({celebrityApproved:false});
    const designated=toUserProfile({...base,celebrityApproved:true});
    expect(designated.celebrityApproved).toBe(true);
    expect(designated).not.toHaveProperty("reason");expect(designated).not.toHaveProperty("creatorApplication");
  });
});
