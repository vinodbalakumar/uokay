import { afterEach,beforeEach,describe,expect,it } from "@jest/globals";
import { SpinService } from "./spin.service.js";
import type { PrismaService } from "./prisma.service.js";

const userId="11111111-1111-4111-8111-111111111111";
const otherId="22222222-2222-4222-8222-222222222222";
const adId="33333333-3333-4333-8333-333333333333";
type Operation={id:string;userId:string;kind:string;key:string;detail:string;delta:number};
type Query={sql?:string;text?:string;values:unknown[]};
function fixture() {
  const operations:Operation[]=[];
  const attempt={id:adId,userId,verifiedAt:null,providerEventId:null,adUnit:"ca-app-pub-3940256099942544/5224354917",expiresAt:new Date(Date.now()+300000)};
  const tx={
    user:{findUnique:async({where}:{where:{id:string}})=>where.id===userId?{phoneE164:"+16786971680",qaTestAccount:true,status:"ACTIVE",acceptedTermsAt:new Date(),acceptedPrivacyAt:new Date()}:null},
    spinAdGrant:{findUnique:async({where}:{where:{id:string}})=>where.id===adId?attempt:null,update:async({data}:{data:{expiresAt:Date}})=>{attempt.expiresAt=data.expiresAt;return attempt;}},
    $queryRaw:async(query:Query)=>{
      const sql=query.sql??query.text??"";
      if(sql.includes("WITH earned AS")){
        const rows=operations.filter(row=>row.userId===query.values[0]);
        return [{available:BigInt(rows.filter(row=>row.kind==="AD_TEST"||row.kind==="SPIN_TEST").reduce((total,row)=>Math.max(0,total+row.delta),0)),ads:BigInt(rows.filter(row=>row.kind==="AD_TEST").length)}];
      }
      if(sql.includes("SELECT id, detail"))return operations.filter(row=>row.userId===query.values[0]&&row.kind===query.values[1]&&row.key===query.values[2]);
      if(sql.includes("FROM spin_ad_grants WHERE id"))return [{granted_at_ms:BigInt(Date.now()-30000),expires_at_ms:BigInt(attempt.expiresAt.getTime())}];
      return [];
    },
    $executeRaw:async(query:Query)=>{
      const [id,owner,kind,key,detail,delta]=query.values as [string,string,string,string,string,number];
      operations.push({id,userId:owner,kind,key,detail,delta});return 1;
    },
  };
  let queue=Promise.resolve();
  const prisma={$transaction:<T>(action:(t:typeof tx)=>Promise<T>)=>{const work=queue.then(()=>action(tx));queue=work.then(()=>undefined,()=>undefined);return work;}};
  return {service:new SpinService(prisma as unknown as PrismaService),operations,attempt};
}
const keys=["NODE_ENV","QA_SPIN_SIMULATION_ENABLED","SPIN_ADMOB_QA_ENABLED"] as const;
const old=keys.map(key=>process.env[key]);
beforeEach(()=>{process.env.NODE_ENV="development";process.env.QA_SPIN_SIMULATION_ENABLED="true";process.env.SPIN_ADMOB_QA_ENABLED="true";});
afterEach(()=>keys.forEach((key,index)=>{const value=old[index];if(value===undefined)delete process.env[key];else process.env[key]=value;}));
describe("segregated nonredeemable QA test spins",()=>{
  it("denies other accounts and production",async()=>{
    const {service}=fixture();
    await expect(service.qaStatus(otherId)).rejects.toMatchObject({response:{code:"QA_SPIN_DISABLED"}});
    process.env.NODE_ENV="production";
    await expect(service.claimQaSpin(userId,"qa-claim-00000001")).rejects.toMatchObject({response:{code:"QA_SPIN_DISABLED"}});
  });
  it("ignores obsolete cart credits, floors old consumed entitlements, and replays only earned video spins",async()=>{
    const {service,operations}=fixture();
    operations.push({id:"legacy-cart",userId,kind:"CART_TEST",key:"legacy",detail:"retired",delta:3});
    operations.push({id:"legacy-spin",userId,kind:"SPIN_TEST",key:"legacy-claim",detail:"A",delta:-1});
    expect((await service.qaStatus(userId)).availableTestSpins).toBe(0);
    await expect(service.claimQaSpin(userId,"qa-claim-0000000")).rejects.toMatchObject({response:{code:"QA_TEST_SPIN_EMPTY"}});
    await service.completeQaAd(userId,adId);
    expect((await service.qaStatus(userId)).availableTestSpins).toBe(1);
    const first=await service.claimQaSpin(userId,"qa-claim-0000001");
    const replay=await service.claimQaSpin(userId,"qa-claim-0000001");
    expect(first.result).toEqual(replay.result);
    expect(replay.testOnly).toBe(true);
    expect(replay.availableTestSpins).toBe(0);
    expect(operations.map(row=>row.delta)).toEqual([3,-1,1,-1]);
  });
  it("native completion assertion creates only a one-time test spin and closes unverified provider attempt",async()=>{
    const {service,attempt,operations}=fixture();
    await Promise.all([service.completeQaAd(userId,adId),service.completeQaAd(userId,adId)]);
    expect(operations).toHaveLength(1);
    expect(operations[0]).toMatchObject({kind:"AD_TEST",detail:"SDK_COMPLETED_UNVERIFIED",delta:1});
    expect((await service.qaStatus(userId)).sampleViewsRemaining).toBe(9);
    expect(attempt.verifiedAt).toBeNull();expect(attempt.providerEventId).toBeNull();
    expect(attempt.expiresAt.getTime()).toBeLessThanOrEqual(Date.now());
  });
  it("rejects cap, empty spins and other owner's attempt",async()=>{
    const {service,operations,attempt}=fixture();
    await expect(service.claimQaSpin(userId,"qa-claim-0000001")).rejects.toMatchObject({response:{code:"QA_TEST_SPIN_EMPTY"}});
    attempt.userId=otherId;
    await expect(service.completeQaAd(userId,adId)).rejects.toMatchObject({response:{code:"SPIN_AD_INVALID_ATTEMPT"}});
    attempt.userId=userId;
    for(let i=0;i<10;i++)operations.push({id:String(i),userId,kind:"AD_TEST",key:String(i),detail:"SDK_COMPLETED_UNVERIFIED",delta:1});
    await expect(service.completeQaAd(userId,adId)).rejects.toMatchObject({response:{code:"SPIN_AD_LIMIT_REACHED"}});
  });
});
