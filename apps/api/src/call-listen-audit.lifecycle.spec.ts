import { jest } from "@jest/globals";
import type { CallListenAuditRequest, CallListenAuditAffirmation, CallListenAuditState } from "@prisma/client";
import type { PrismaService } from "./prisma.service.js";
import type { AdminClaims } from "./admin-auth.guard.js";
import type { UserClaims } from "./current-user.decorator.js";

// Unit-only future workflow exercise. Actual provider capability is never
// enabled; real hard-off tests run in a separate suite without this mock.
const policy=await import("./call-listen-audit-policy.js");
jest.unstable_mockModule("./call-listen-audit-policy.js",()=>({...policy,CALL_LISTEN_AUDIT_RUNTIME_READY:true}));
const {CallListenAuditService}=await import("./call-listen-audit.service.js");
const admin:AdminClaims={sub:"admin",role:"ADMIN",typ:"admin"};
const first:UserClaims={sub:"one",sid:"s1",typ:"user"};
const second:UserClaims={sub:"two",sid:"s2",typ:"user"};
const accepted={accepted:true,indicatorAcknowledged:true,noticeVersion:"1"};

function fixture(){
  const now=Date.now();
  const call={id:"call",status:"ACTIVE",provider:"LIVEKIT_LOCAL",initiatorId:first.sub,receiverId:second.sub,startedAt:new Date(now-9000),endedAt:null as Date|null,
    initiator:{status:"ACTIVE",dateOfBirth:new Date("1990-01-01")},receiver:{status:"ACTIVE",dateOfBirth:new Date("1990-01-01")}};
  const report={id:"report",reporterId:first.sub,subjectId:second.sub,status:"REVIEWING",category:"HARASSMENT",createdAt:new Date(now-5000)};
  const sessions=new Map([[first.sid,first.sub],[second.sid,second.sub]]);
  let request:CallListenAuditRequest|null=null;
  const affirmations:CallListenAuditAffirmation[]=[];
  const events:Array<{requestId:string;action:string;actorType:string;actorId:string|null;createdAt:Date}>=[];
  let adminActive=true;
  type CreateRequest=Omit<CallListenAuditRequest,"id"|"state"|"closedAt">;
  const tx={
    $queryRaw:async()=>[],
    callSession:{findUnique:async({where}:{where:{id:string}})=>where.id===call.id?call:null},
    safetyReport:{findUnique:async({where}:{where:{id:string}})=>where.id===report.id?report:null},
    adminAccount:{findFirst:async({where}:{where:{id:string}})=>adminActive&&where.id===admin.sub?{id:admin.sub}:null},
    refreshSession:{findFirst:async({where}:{where:{id:string;userId:string}})=>sessions.get(where.id)===where.userId?{id:where.id}:null},
    callListenAuditRequest:{
      findUnique:async({where}:{where:{callId:string}})=>request?.callId===where.callId?request:null,
      findFirst:async({where}:{where:{id:string;callId:string;adminId?:string}})=>request&&request.id===where.id&&request.callId===where.callId&&(!where.adminId||where.adminId===request.adminId)?request:null,
      create:async({data}:{data:CreateRequest})=>request={...data,id:"req",state:"PENDING",closedAt:null},
      update:async({data}:{data:{state:CallListenAuditState;closedAt:Date|null}})=>request={...request!,...data},
    },
    callListenAuditAffirmation:{
      findMany:async()=>affirmations.slice(),
      findUnique:async({where}:{where:{requestId_userId:{requestId:string;userId:string}}})=>affirmations.find(a=>a.requestId===where.requestId_userId.requestId&&a.userId===where.requestId_userId.userId)??null,
      create:async({data}:{data:CallListenAuditAffirmation})=>{affirmations.push(data);return data;},
    },
    callListenAuditEvent:{create:async({data}:{data:typeof events[number]})=>{events.push(data);return data;}},
  };
  const prisma={$transaction:async<T>(fn:(value:typeof tx)=>Promise<T>)=>fn(tx)};
  return {service:new CallListenAuditService(prisma as unknown as PrismaService),call,report,sessions,affirmations,events,request:()=>request!,disableAdmin:()=>{adminActive=false;}};
}
function noMedia(result:unknown){
  expect(result).toMatchObject({listening:false,recording:false,canListen:false});
  expect(JSON.stringify(result)).not.toMatch(/token|credential|sessionId|reporterId|subjectId|private message|password|otp/i);
}

describe("durable case-scoped listen audit candidate with test-only proof",()=>{
  it("requires exact active adult call and exact current safety case owned by this role",async()=>{
    for(const invalid of ["role","different case","old case","closed case","underage","inactive call","wrong pair","admin inactive"]){
      const f=fixture();let actor=admin,reportId="report";
      if(invalid==="role")actor={...admin,role:"MODERATOR"};
      if(invalid==="different case")reportId="other";
      if(invalid==="old case")f.report.createdAt=new Date(Date.now()-60000);
      if(invalid==="closed case")f.report.status="RESOLVED";
      if(invalid==="underage")f.call.receiver.dateOfBirth=new Date();
      if(invalid==="inactive call")f.call.status="RINGING";
      if(invalid==="wrong pair")f.report.subjectId="third";
      if(invalid==="admin inactive")f.disableAdmin();
      await expect(f.service.request(actor,"call",reportId)).rejects.toMatchObject({response:{code:"LISTEN_AUDIT_NOT_ALLOWED"}});
      expect(f.events).toHaveLength(0);
    }
  });
  it("requires both distinct current participants and keeps authorization no-media",async()=>{
    const f=fixture();
    const created=await f.service.request(admin,"call","report");noMedia(created);
    expect(created).toMatchObject({state:"PENDING",requestId:"req"});
    expect(f.request()).toMatchObject({adminId:admin.sub,reportId:"report",callId:"call",initiatorId:"one",receiverId:"two"});
    await expect(f.service.request(admin,"call","report")).rejects.toMatchObject({response:{code:"LISTEN_AUDIT_ALREADY_REQUESTED"}});
    await expect(f.service.adminStatus({...admin,sub:"another"},"call","req")).rejects.toMatchObject({response:{code:"LISTEN_AUDIT_NOT_ALLOWED"}});
    await expect(f.service.participantStatus({sub:"outsider",sid:"outsider",typ:"user"},"call")).rejects.toMatchObject({response:{code:"CALL_NOT_FOUND"}});
    await expect(f.service.decide({...first,sid:second.sid},"call","req",accepted)).rejects.toMatchObject({response:{code:"LISTEN_AUDIT_NOT_ALLOWED"}});
    await expect(f.service.decide(first,"call","req",{...accepted,indicatorAcknowledged:false})).rejects.toMatchObject({response:{code:"LISTEN_AUDIT_NOT_ALLOWED"}});
    await expect(f.service.decide(first,"call","req",{...accepted,noticeVersion:"0"})).rejects.toMatchObject({response:{code:"LISTEN_AUDIT_NOT_ALLOWED"}});
    const one=await f.service.decide(first,"call","req",accepted);noMedia(one);
    expect(one).toMatchObject({state:"PENDING",ownAffirmed:true});
    const peer=await f.service.participantStatus(second,"call");noMedia(peer);
    expect(peer).toMatchObject({state:"PENDING",ownAffirmed:false});
    await f.service.decide(first,"call","req",accepted);
    expect(f.affirmations).toHaveLength(1);
    const both=await f.service.decide(second,"call","req",accepted);noMedia(both);
    expect(both).toMatchObject({state:"CONSENTED",ownAffirmed:true});
    expect(f.affirmations.map(a=>[a.userId,a.sessionId])).toEqual([["one","s1"],["two","s2"]]);
    expect(f.events.map(e=>e.action)).toEqual(["REQUESTED","AFFIRMED","AFFIRMED","BOTH_AFFIRMED"]);
    for(const e of f.events)expect(Object.keys(e).sort()).toEqual(["action","actorId","actorType","createdAt","requestId"]);
  });
  it("decline is terminal and cannot be reversed in the same call",async()=>{
    const f=fixture();await f.service.request(admin,"call","report");
    const declined=await f.service.decide(first,"call","req",{...accepted,accepted:false,indicatorAcknowledged:false});
    expect(declined.state).toBe("DECLINED");
    expect((await f.service.decide(second,"call","req",accepted)).state).toBe("DECLINED");
    expect(f.affirmations).toHaveLength(0);
    expect(f.events.map(e=>e.action)).toEqual(["REQUESTED","DECLINED"]);
  });
  it("withdrawal from new authenticated session is terminal even after paired consent",async()=>{
    const f=fixture();await f.service.request(admin,"call","report");
    await f.service.decide(first,"call","req",accepted);await f.service.decide(second,"call","req",accepted);
    f.sessions.delete(first.sid);f.sessions.set("s3",first.sub);
    const result=await f.service.revoke({...first,sid:"s3"},"call","req");noMedia(result);
    expect(result.state).toBe("REVOKED");
    expect((await f.service.decide(second,"call","req",accepted)).state).toBe("REVOKED");
    expect(f.events.at(-1)?.action).toBe("REVOKED");
  });
  it.each(["EXPIRED","CALL_ENDED","CASE_CLOSED","SESSION_INVALID"] as const)("reconciles %s into durable terminal state",async state=>{
    const f=fixture();await f.service.request(admin,"call","report");await f.service.decide(first,"call","req",accepted);
    if(state==="EXPIRED")f.request().expiresAt=new Date(Date.now()-1);
    if(state==="CALL_ENDED"){f.call.status="ENDED";f.call.endedAt=new Date();}
    if(state==="CASE_CLOSED")f.report.status="DISMISSED";
    if(state==="SESSION_INVALID")f.sessions.delete(first.sid);
    const result=await f.service.participantStatus(second,"call");noMedia(result);
    expect(result.state).toBe(state);
    expect(f.events.at(-1)?.action).toBe(state);
    expect(f.request().closedAt).not.toBeNull();
    expect((await f.service.decide(second,"call","req",accepted)).state).toBe(state);
  });
});
