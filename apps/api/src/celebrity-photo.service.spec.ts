import { describe, expect, it, jest } from "@jest/globals";
import { CelebrityPhotoService } from "./celebrity-photo.service.js";
import type { PrismaService } from "./prisma.service.js";
import type { UserClaims } from "./current-user.decorator.js";
const owner="d5192b92-d6d8-4f1b-a693-1fc13bb8b5a7",photo="796ea74f-c2b5-4847-9943-49f9883a8a77",session="9bcba31e-4882-4750-8fe0-75dd335c9247";
const actor={sub:owner,sid:session} as UserClaims;
function fixture(retire=true,active=true){
  const sql:string[]=[],values:unknown[][]=[];
  const query=jest.fn(async (q:{sql:string;values:unknown[]})=>{sql.push(q.sql);values.push(q.values);return q.sql.includes("RETURNING")&&retire?[{id:photo}]:[]});
  const execute=jest.fn(async (q:{sql:string;values:unknown[]})=>{sql.push(q.sql);values.push(q.values);return 1});
  const tx={refreshSession:{findFirst:jest.fn(async()=>active?{id:session}:null)},$queryRaw:query,$executeRaw:execute};
  const transaction=jest.fn(async(callback:(t:typeof tx)=>Promise<unknown>,_:unknown)=>callback(tx));
  return {service:new CelebrityPhotoService({$transaction:transaction} as unknown as PrismaService),transaction,sql,values,execute,query};
}
describe("CelebrityPhotoService hard-off operations",()=>{
  it("readiness discloses no existence, photo identity, reference or price and performs no DB access",()=>{
    const {service,transaction}=fixture();
    expect(service.readiness(actor,owner)).toEqual({status:"UNAVAILABLE",freeSlots:2,photos:[],canUnlock:false});
    expect(service.consent(actor)).toMatchObject({available:false,noticeVersion:"1"});expect(transaction).not.toHaveBeenCalled();
  });
  it("authenticated owner withdrawal retires photo and matching entitlement atomically",async()=>{
    const {service,transaction,sql,values}=fixture();
    await expect(service.revoke(actor,photo)).resolves.toEqual({revocationStored:true,available:false});
    expect(transaction).toHaveBeenCalledWith(expect.any(Function),{isolationLevel:"Serializable"});
    expect(sql[1]).toContain('"owner_id"=');expect(sql[2]).toContain('"photo_id"=');expect(values[1]).toEqual([photo,owner]);expect(values[2]).toEqual([photo,owner]);
    expect(sql.join(" ")).not.toMatch(/ledger|credit|INSERT|DELETE FROM/i);
  });
  it("foreign/absent or already retired identity returns false without touching another viewer and invalid session denies",async()=>{
    const empty=fixture(false);await expect(empty.service.revoke(actor,photo)).resolves.toEqual({revocationStored:false,available:false});expect(empty.execute).not.toHaveBeenCalled();
    const revoked=fixture(true,false);await expect(revoked.service.revoke(actor,photo)).rejects.toMatchObject({response:{code:"CELEBRITY_PHOTO_NOT_ALLOWED"}});expect(revoked.query).not.toHaveBeenCalled();
  });
});
