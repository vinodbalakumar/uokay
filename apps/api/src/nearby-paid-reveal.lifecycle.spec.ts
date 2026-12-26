import { jest } from "@jest/globals";
import { createHash } from "node:crypto";
import type { PrismaService } from "./prisma.service.js";
import type { UserClaims } from "./current-user.decorator.js";
import type { NearbyRevealConsent } from "@prisma/client";
const policy=await import("./nearby-paid-reveal-policy.js");
// Test-only capability branch: no real adapter, photo, wallet or debit methods.
jest.unstable_mockModule("./nearby-paid-reveal-policy.js",()=>({...policy,NEARBY_PAID_REVEAL_RUNTIME_READY:true}));
const {NearbyPaidRevealService}=await import("./nearby-paid-reveal.service.js");
const viewer:UserClaims={sub:"viewer",sid:"view-session",typ:"user"};
const owner:UserClaims={sub:"owner",sid:"owner-session",typ:"user"};
const assetId="11111111-1111-4111-8111-111111111111";
const optIn={accepted:true,noticeVersion:"1",privateAssetId:assetId};
type CardStored={tokenHash:string;ownerId:string;viewerId:string;viewerSessionId:string;consentRevision:number;matchScope:string;createdAt:Date;expiresAt:Date;revokedAt?:Date|null};
function fixture(opts:{underage?:boolean;seed?:boolean;blocked?:boolean;lateBlock?:boolean;wrongAsset?:boolean;publicAsset?:boolean;missingDerivative?:boolean;mutualMismatch?:boolean}={}){
  const now=new Date();
  const basic={status:"ACTIVE",dateOfBirth:new Date("1990-01-01"),acceptedTermsAt:now,acceptedPrivacyAt:now,onboardingCompleted:true,qaTestAccount:false,isDevelopmentSeed:false,
    autoLocationEnabled:true,showLocation:true,locationSource:"DEVICE_GPS",locationIsApproximate:true,locationCountryCode:"IN",locationCity:"Hyderabad",locationState:"Telangana",locationUpdatedAt:now,
    languages:["Telugu"],interests:["Music"],avatarUrl:"https://public/avatar",nickname:"PRIVATE-NAME",bio:"PRIVATE-BIO"};
  const v={...basic,id:viewer.sub,gender:"MALE",discoveryPreference:"WOMEN"};
  const o={...basic,id:owner.sub,gender:"FEMALE",discoveryPreference:opts.mutualMismatch?"WOMEN":"MEN",dateOfBirth:opts.underage?new Date():basic.dateOfBirth,qaTestAccount:opts.seed??false};
  let consent:NearbyRevealConsent|null=null;
  const cards:CardStored[]=[];
  const entitlements:{ownerId:string;revokedAt:Date|null}[]=[{ownerId:owner.sub,revokedAt:null}]; // synthetic preexisting durable metadata only, not a spend
  const consentWrite=jest.fn(async({create,update}:{create:NearbyRevealConsent;update:Partial<NearbyRevealConsent>})=>consent=consent?{...consent,...update}:create);
  const handleWrite=jest.fn(async({data}:{data:CardStored})=>{cards.push(data);return data;});
  const tx={
    $queryRaw:async()=>[],
    refreshSession:{findFirst:async({where}:{where:{id:string;userId:string}})=>[viewer,owner].some(a=>a.sub===where.userId&&a.sid===where.id)?{id:where.id}:null},
    user:{findUnique:async({where}:{where:{id:string}})=>where.id===viewer.sub?v:where.id===owner.sub?o:null},
    userBlock:{findMany:async()=>opts.blocked?[{blockerId:owner.sub,blockedId:viewer.sub}]:[],findFirst:async()=>opts.lateBlock?{id:"block"}:null},
    nearbyRevealConsent:{
      findUnique:async({where}:{where:{ownerId:string}})=>consent?.ownerId===where.ownerId?consent:null,
      upsert:consentWrite,
      findMany:async()=>consent?[{...consent,owner:o}]:[],
      updateMany:async({where,data}:{where:{ownerId:string};data:{revokedAt:Date;revision:{increment:number}}})=>{
        if(consent&&consent.ownerId===where.ownerId&&!consent.revokedAt){consent={...consent,revokedAt:data.revokedAt,revision:consent.revision+data.revision.increment};return {count:1};}
        return {count:0};
      }
    },
    nearbyRevealCard:{
      create:handleWrite,
      deleteMany:async({where}:{where:{viewerId:string}})=>{for(let i=cards.length-1;i>=0;i--){if(cards[i]?.viewerId===where.viewerId)cards.splice(i,1);}return{count:0};},
      updateMany:async({where,data}:{where:{ownerId:string};data:{revokedAt:Date}})=>{for(const c of cards)if(c.ownerId===where.ownerId&&!c.revokedAt)c.revokedAt=data.revokedAt;return{count:0};}
    },
    nearbyRevealEntitlement:{
      updateMany:async({where,data}:{where:{ownerId:string};data:{revokedAt:Date}})=>{for(const e of entitlements)if(e.ownerId===where.ownerId&&!e.revokedAt)e.revokedAt=data.revokedAt;return{count:1};}
    },
  };
  const prisma={...tx,$transaction:async<T>(fn:(value:typeof tx)=>Promise<T>)=>fn(tx)};
  const inspect=jest.fn(async(who:string,id:string)=>({ownerId:opts.wrongAsset?"other":who,assetId:id,privateAcl:true,notPublicAvatar:!opts.publicAsset,metadataStripped:true,serverDerivativeVerified:!opts.missingDerivative}));
  const service=new NearbyPaidRevealService(prisma as unknown as PrismaService,{inspect});
  const enroll=()=>service.grant(owner,optIn);
  return{service,consent:()=>consent,consentWrite,cards,handleWrite,inspect,entitlements,enroll,owner:o};
}

describe("Separate private Nearby feature with test-only capability branch",()=>{
  it("requires explicit notice, separate owned private asset; no public avatar or seed",async()=>{
    for(const opts of [{wrongAsset:true},{publicAsset:true},{missingDerivative:true},{underage:true},{seed:true}]){
      const f=fixture(opts);
      await expect(f.enroll()).rejects.toMatchObject({response:{code:"NEARBY_REVEAL_NOT_ALLOWED"}});
      expect(f.consentWrite).not.toHaveBeenCalled();
    }
    const f=fixture();
    await expect(f.service.grant(owner,{...optIn,accepted:false})).rejects.toMatchObject({response:{code:"NEARBY_REVEAL_NOT_ALLOWED"}});
    await expect(f.service.grant(owner,{...optIn,noticeVersion:"0"})).rejects.toMatchObject({response:{code:"NEARBY_REVEAL_NOT_ALLOWED"}});
    await expect(f.service.grant({...owner,sid:"wrong"},optIn)).rejects.toMatchObject({response:{code:"NEARBY_REVEAL_NOT_ALLOWED"}});
    expect(f.consentWrite).not.toHaveBeenCalled();
  });
  it("stores exactly scoped consent, idempotent same asset and no public preference changes",async()=>{
    const f=fixture();
    await expect(f.enroll()).resolves.toMatchObject({enabled:true});
    expect(f.consent()).toMatchObject({ownerId:owner.sub,privateAssetId:assetId,revision:1,revokedAt:null});
    await f.enroll();
    expect(f.consentWrite).toHaveBeenCalledTimes(1);
    expect(f.owner).toMatchObject({showLocation:true,avatarUrl:"https://public/avatar"});
    expect(await f.service.consent(owner)).toMatchObject({enabled:true});
    expect(await f.service.consent(viewer)).toMatchObject({enabled:false});
  });
  it("returns ONLY opaque placeholder card, hashed at rest; reveal still forbidden",async()=>{
    const f=fixture();await f.enroll();
    const result=await f.service.list(viewer,25,{languages:["Telugu"],topics:["Music"]});
    expect(result.status).toBe("READY");
    expect(Object.keys(result).sort()).toEqual(["canUnlock","cards","status"]);
    expect(result.canUnlock).toBe(false);
    expect(result.cards).toHaveLength(1);
    const card=result.cards[0]!;
    expect(Object.keys(card).sort()).toEqual(["canUnlock","cardId","imageState","matchScope"]);
    expect(card).toMatchObject({imageState:"LOCKED_PLACEHOLDER",canUnlock:false,matchScope:"CITY"});
    expect(card.cardId).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(JSON.stringify(result)).not.toMatch(/owner|viewer|Hyderabad|PRIVATE|avatar|http|assetId|session|bio|location|distance/i);
    expect(f.cards[0]).toMatchObject({tokenHash:createHash("sha256").update(card.cardId).digest("hex"),ownerId:owner.sub,viewerId:viewer.sub,viewerSessionId:viewer.sid,consentRevision:1});
    expect(JSON.stringify(f.cards)).not.toContain(card.cardId);
    await expect(f.service.reveal(viewer,card.cardId)).rejects.toMatchObject({response:{code:"NEARBY_REVEAL_UNAVAILABLE"}});
    const next=await f.service.list(viewer,25,{});
    expect(next.cards[0]?.cardId).not.toBe(card.cardId);
    expect(f.cards).toHaveLength(1);
  });
  it.each([{blocked:true},{lateBlock:true},{mutualMismatch:true}])("excludes ineligible locked cards %j",async opts=>{
    const f=fixture(opts);await f.enroll();
    await expect(f.service.list(viewer,25,{})).resolves.toMatchObject({status:"NO_MATCHES",cards:[],canUnlock:false});
    expect(f.handleWrite).not.toHaveBeenCalled();
  });
  it("withdrawal revokes every handle and prior entitlement immediately; future reads no cards",async()=>{
    const f=fixture();await f.enroll();await f.service.list(viewer,25,{});
    f.entitlements.push({ownerId:owner.sub,revokedAt:null}); // synthetic future verified metadata after grant
    const result=await f.service.revoke(owner);
    expect(result).toMatchObject({enabled:false,revocationStored:true});
    expect(f.consent()).toMatchObject({revision:2,revokedAt:expect.any(Date)});
    expect(f.cards[0]?.revokedAt).toBeInstanceOf(Date);
    expect(f.entitlements.at(-1)?.revokedAt).toBeInstanceOf(Date);
    expect(await f.service.list(viewer,25,{})).toMatchObject({status:"NO_MATCHES",cards:[]});
    expect(await f.service.revoke(owner)).toMatchObject({revocationStored:false});
    expect(f.consent()?.revision).toBe(2);
  });
});
