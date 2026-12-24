import { afterEach, beforeEach, describe, expect, it, jest } from "@jest/globals";
import { SpinService } from "./spin.service.js";
import type { PrismaService } from "./prisma.service.js";

const userId = "d5192b92-d6d8-4f1b-a693-1fc13bb8b5a7";
const otherId = "c5192b92-d6d8-4f1b-a693-1fc13bb8b5a7";
const qaUser = { phoneE164: "+16786971680", qaTestAccount: true, status: "ACTIVE", acceptedTermsAt: new Date(), acceptedPrivacyAt: new Date() };
const envKeys = ["NODE_ENV","QA_SPIN_SIMULATION_ENABLED","SPIN_ADMOB_QA_ENABLED","QA_SPIN_AD_ANALYTICS_ENABLED"] as const;
const oldEnv = envKeys.map(key => process.env[key]);
type Grant = { id:string; userId:string; idempotencyKey:string; adUnit:null; grantedAt:Date; expiresAt:Date; verifiedAt:null; providerEventId:null };
type Operation = { id:string; userId:string; kind:string; key:string; detail:string; delta:number; createdAt:number };
type Query = { sql:string; values:unknown[] };

function fixture() {
  const grants: Grant[] = [];
  const operations: Operation[] = [];
  const tx = {
    user: { findUnique: jest.fn(async ({where}: {where:{id:string}}) => where.id === userId ? qaUser : null) },
    spinAdGrant: {
      findUnique: jest.fn(async ({where}: {where:{id?:string;userId_idempotencyKey?:{userId:string;idempotencyKey:string}}}) => grants.find(g => where.id ? g.id === where.id : g.userId === where.userId_idempotencyKey?.userId && g.idempotencyKey === where.userId_idempotencyKey?.idempotencyKey) ?? null),
      count: jest.fn(async () => grants.filter(g=>g.grantedAt.getTime() >= Date.now()-3_600_000).length),
      updateMany: jest.fn(async ({where:{id,userId:owner},data:{expiresAt}}: {where:{id?:string;userId:string};data:{expiresAt:Date}}) => {
        const matches=grants.filter(g=>g.userId===owner&&(!id||g.id===id)&&g.expiresAt.getTime()>Date.now());
        matches.forEach(g=>{g.expiresAt=expiresAt;});
        return {count:matches.length};
      }),
      create: jest.fn(async ({data}: {data:Omit<Grant,"id"|"verifiedAt"|"providerEventId">}) => {
        const grant={...data,id:`attempt-${grants.length+1}`,verifiedAt:null,providerEventId:null};
        grants.push(grant); return grant;
      }),
      update: jest.fn(async ({where,data}: {where:{id:string};data:{expiresAt:Date}}) => {
        const grant=grants.find(g=>g.id===where.id)!; grant.expiresAt=data.expiresAt; return grant;
      }),
    },
    $queryRaw: jest.fn(async (query:Query) => {
      if(query.sql.includes("WITH earned AS")) {
        const ordered=operations.filter(row=>row.userId===query.values[0]&&(row.kind==="AD_TEST"||row.kind==="SPIN_TEST"));
        return [{available:BigInt(ordered.reduce((sum,row)=>Math.max(0,sum+row.delta),0)),ads:BigInt(ordered.filter(row=>row.kind==="AD_TEST"&&row.createdAt>=Date.now()-86_400_000).length)}];
      }
      if(query.sql.includes("SELECT id, detail")) return operations.filter(op=>op.userId===query.values[0]&&op.kind===query.values[1]&&op.key===query.values[2]);
      if(query.sql.includes("SELECT count(*) AS count FROM spin_ad_grants"))
        return [{count:BigInt(grants.filter(g=>g.userId===query.values[0]&&g.grantedAt.getTime()>=Date.now()-3600000&&g.grantedAt.getTime()<=Date.now()).length)}];
      if(query.sql.includes("INSERT INTO spin_ad_grants")) {
        const [id,owner,key,lifetime]=query.values as [string,string,string,number];
        const grant={id,userId:owner,idempotencyKey:key,adUnit:null,grantedAt:new Date(),expiresAt:new Date(Date.now()+lifetime),verifiedAt:null,providerEventId:null};
        grants.push(grant); return [{id,expires_at_ms:BigInt(grant.expiresAt.getTime())}];
      }
      if(query.sql.includes("FROM spin_ad_grants WHERE id")) {
        const grant=grants.find(g=>g.id===query.values[0]); return grant ? [{granted_at_ms:BigInt(grant.grantedAt.getTime()),expires_at_ms:BigInt(grant.expiresAt.getTime()),now_ms:BigInt(Date.now())}] : [];
      }
      return [{id:userId}];
    }),
    $executeRaw: jest.fn(async (query:Query) => {
      if(query.sql.includes("UPDATE spin_ad_grants")) {
        const matches=grants.filter(g=>query.sql.includes("WHERE id") ? g.id===query.values[0]&&(!query.values[1]||g.userId===query.values[1]) : g.userId===query.values[0]);
        matches.forEach(g=>{g.expiresAt=new Date();}); return matches.length;
      }
      const [id,owner,kind,key,detail,delta]=query.values as [string,string,string,string,string,number];
      operations.push({id,userId:owner,kind,key,detail,delta,createdAt:Date.now()}); return 1;
    }),
  };
  let queue=Promise.resolve();
  const prisma = { $transaction: <T>(work:(value:typeof tx)=>Promise<T>) => { const pending=queue.then(()=>work(tx)); queue=pending.then(()=>undefined,()=>undefined); return pending; } };
  return { service: new SpinService(prisma as unknown as PrismaService), tx, grants, operations };
}

describe("private QA video spin reward and repeat playback", () => {
  beforeEach(() => {
    jest.useFakeTimers({now:new Date("2026-12-24T03:00:00Z")});
    process.env.NODE_ENV = "development";
    process.env.QA_SPIN_SIMULATION_ENABLED = "true";
    process.env.SPIN_ADMOB_QA_ENABLED = "false";
    process.env.QA_SPIN_AD_ANALYTICS_ENABLED = "false";
  });
  afterEach(() => {
    jest.useRealTimers();
    envKeys.forEach((key,index)=>{const value=oldEnv[index];if(value===undefined)delete process.env[key];else process.env[key]=value;});
  });

  it("starts a private QA attempt without needing AdMob; same HTTP key replays the same grant", async () => {
    const { service, tx, grants } = fixture();
    const [first, replay]=await Promise.all([service.startQaVideo(userId,"qa-start-request-01"),service.startQaVideo(userId,"qa-start-request-01")]);
    expect(first).toEqual(replay);
    expect(grants).toHaveLength(1);
    expect(tx.$queryRaw).toHaveBeenCalledWith(expect.objectContaining({sql:expect.stringContaining("statement_timestamp()+?*interval"),values:[first.id,userId,"qa-video:qa-start-request-01",900000]}));
  });

  it("first completed video grants one spin; replay does not increment, and second video works", async () => {
    const { service, operations } = fixture();
    const first=await service.startQaVideo(userId,"qa-start-request-01");
    await expect(service.completeQaVideo(userId,first.id)).rejects.toMatchObject({response:{code:"QA_VIDEO_NOT_COMPLETE"}});
    jest.advanceTimersByTime(165_000);
    const [a,b]=await Promise.all([service.completeQaVideo(userId,first.id),service.completeQaVideo(userId,first.id)]);
    expect(a).toMatchObject({testOnly:true,availableTestSpins:1,sampleViewsRemaining:9});
    expect(a).toEqual(b);
    const second=await service.startQaVideo(userId,"qa-start-request-02");
    expect(second.id).not.toBe(first.id);
    jest.advanceTimersByTime(165_000);
    await expect(service.completeQaVideo(userId,second.id)).resolves.toMatchObject({availableTestSpins:2,sampleViewsRemaining:8});
    expect(operations.map(o=>o.kind)).toEqual(["AD_TEST","AD_TEST"]);
  });

  it("deliberate new watch supersedes abandoned attempt; old callback cannot credit a spin", async () => {
    const { service, operations, grants } = fixture();
    const abandoned=await service.startQaVideo(userId,"qa-start-request-01");
    const next=await service.startQaVideo(userId,"qa-start-request-02");
    expect(grants[0]?.expiresAt.getTime()).toBeLessThanOrEqual(Date.now());
    await expect(service.completeQaVideo(userId,abandoned.id)).rejects.toMatchObject({response:{code:"SPIN_AD_INVALID_ATTEMPT"}});
    await expect(service.completeQaVideo(otherId,next.id)).rejects.toMatchObject({response:{code:"QA_SPIN_DISABLED"}});
    jest.advanceTimersByTime(165_000);
    await expect(service.completeQaVideo(userId,next.id)).resolves.toMatchObject({availableTestSpins:1,sampleViewsRemaining:9});
    expect(operations).toHaveLength(1);
  });

  it("rejects a legacy Phoenix-offset future grant, then replaces it with a database-clock attempt", async () => {
    const { service, grants, operations } = fixture();
    const old=await service.startQaVideo(userId,"qa-start-request-01");
    grants[0]!.grantedAt=new Date(Date.now()+7*3600000);
    grants[0]!.expiresAt=new Date(Date.now()+7*3600000+900000);
    jest.advanceTimersByTime(240000);
    await expect(service.completeQaVideo(userId,old.id)).rejects.toMatchObject({response:{code:"SPIN_AD_INVALID_ATTEMPT"}});
    await expect(service.startQaVideo(userId,"qa-start-request-01")).rejects.toMatchObject({response:{code:"SPIN_AD_INVALID_ATTEMPT"}});
    const fresh=await service.startQaVideo(userId,"qa-start-request-02");
    expect(new Date(fresh.expiresAt).getTime()-Date.now()).toBe(900000);
    jest.advanceTimersByTime(159999);
    await expect(service.completeQaVideo(userId,fresh.id)).rejects.toMatchObject({response:{code:"QA_VIDEO_NOT_COMPLETE"}});
    jest.advanceTimersByTime(1);
    await expect(service.completeQaVideo(userId,fresh.id)).resolves.toMatchObject({availableTestSpins:1});
    expect(operations).toHaveLength(1);
  });

  it("cancel cannot credit, and a new attempt starts immediately", async () => {
    const { service, operations } = fixture();
    const first=await service.startQaVideo(userId,"qa-start-request-01");
    await service.cancelQaVideo(userId,first.id);
    await expect(service.completeQaVideo(userId,first.id)).rejects.toMatchObject({response:{code:"SPIN_AD_INVALID_ATTEMPT"}});
    const next=await service.startQaVideo(userId,"qa-start-request-02");
    expect(next.id).not.toBe(first.id);
    expect(operations).toHaveLength(0);
  });

  it("server cap counts ten completed events in rolling 24 hours and restores views only after the window", async () => {
    const {service}=fixture();
    for(let index=0;index<10;index++){
      const attempt=await service.startQaVideo(userId,`qa-start-request-${index.toString().padStart(2,"0")}`);
      jest.advanceTimersByTime(165_000);
      await service.completeQaVideo(userId,attempt.id);
    }
    await expect(service.qaStatus(userId)).resolves.toMatchObject({availableTestSpins:10,sampleViewsRemaining:0});
    await expect(service.startQaVideo(userId,"qa-start-request-11")).rejects.toMatchObject({response:{code:"SPIN_AD_LIMIT_REACHED"}});
    jest.advanceTimersByTime(86_400_001);
    await expect(service.qaStatus(userId)).resolves.toMatchObject({availableTestSpins:10,sampleViewsRemaining:10});
  });
});
