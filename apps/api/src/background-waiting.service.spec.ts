import { jest } from "@jest/globals";
import type { Prisma, NativePushProvider, NativePushEnvironment } from "@prisma/client";
import type { PrismaService } from "./prisma.service.js";
import type { NativePushDispatcher } from "./native-push.service.js";
import { configuration } from "./config.js";

// Isolate reviewed future proof in this test process only. Production export
// remains hard false; no actual provider or network is contacted.
jest.unstable_mockModule("./background-call-lease.service.js", () => ({
  BACKGROUND_PROVIDER_DELIVERY_PROVEN: true,
  grantBackgroundLease: async()=>{throw new Error("not in waiting test");},
  revokeBackgroundLease: async()=>{throw new Error("not in waiting test");},
  lockBackgroundRecipient: async (tx: Prisma.TransactionClient, _id: string) => tx.$queryRaw`SELECT 1`,
}));
const { grantBackgroundWaiting, readBackgroundWaiting } = await import("./background-waiting.service.js");
const { CallsService } = await import("./calls.service.js");
const caller = "11111111-1111-4111-8111-111111111111";
const receiver = "22222222-2222-4222-8222-222222222222";
const registrationId = "33333333-3333-4333-8333-333333333333";
const waitingId = "44444444-4444-4444-8444-444444444444";
const sessionId = "55555555-5555-4555-8555-555555555555";
const installationId = "66666666-6666-4666-8666-666666666666";
const ready = (_p: NativePushProvider, _e: NativePushEnvironment) => true;

function fixture(opts: { blocked?: boolean; busy?: boolean; revoked?: boolean; wrongToken?: boolean; reauthorized?: boolean; queueFails?: boolean; disconnected?: boolean } = {}) {
  const now = new Date();
  const person = { id: receiver, nickname: "Receiver", gender: "FEMALE", discoveryPreference: "MEN", dateOfBirth: new Date("1990-01-01"),
    status: "ACTIVE", presencePreference: "ONLINE", acceptedPrivacyAt: new Date(), offlineSinceAt: null,
    lastSeenAt: now, audioCallsEnabled: true, videoCallsEnabled: true, languages: ["Telugu"], interests: ["Music"],
    waitingCallLeaseId: waitingId, waitingCallMode: "AUDIO", waitingCallExpiresAt: new Date(now.getTime()+30_000), waitingCallDirectAudioJoin:false };
  const registration = { id: registrationId, userId: receiver, sessionId, installationId, tokenHash: opts.wrongToken ? "rotated" : "hash",
    updatedAt: new Date(now.getTime()+(opts.reauthorized ? 0 : -2000)), authorizedEvents: ["INCOMING_CALL"], provider: "FCM", environment: "DEVELOPMENT", user: person,
    session: { userId: receiver, revokedAt: null, expiresAt: new Date(now.getTime()+60_000) } };
  const binding = { registrationId, userId: receiver, sessionId, installationId, waitingLeaseId: waitingId, waitingMode: "AUDIO",
    waitingTokenHash: "hash", issuedAt: new Date(now.getTime()-1000), expiresAt: new Date(now.getTime()+60_000), revokedAt: opts.revoked ? now : null, registration };
  const committed: unknown[] = [];
  let tentative: unknown[] = [];
  const upsert = jest.fn(async (_: unknown) => binding);
  const revoke = jest.fn(async (_: unknown) => ({ count: 1 }));
  const ringCreate = jest.fn(async (input: { data: { receiverId: string | null; status: string } }) => {
    if(input.data.status === "RINGING") tentative.push(input);
    return { ...input.data, id: input.data.status==="RINGING"?"ring":"queued", provider:"LOCAL_SIMULATION", mode:"AUDIO", startedAt:null, endedAt:null, createdAt:now, receiver:input.data.receiverId?person:null };
  });
  const queueCreate = jest.fn(async (input: unknown) => { if(opts.queueFails) throw new Error("queue failed"); tentative.push(input); return {}; });
  const notify = jest.fn(async (_id: string) => undefined);
  const tx = {
    $queryRaw: async (q: {sql?: string}) => q.sql?.includes("SKIP LOCKED") ? [{id: receiver}] : [],
    nativePushRegistration: { findFirst: async () => registration },
    backgroundCallLease: { findMany: async () => [{ registrationId, userId: receiver }], findUnique: async () => binding, upsert, updateMany: revoke },
    user: { findUnique: async () => ({gender:"MALE",discoveryPreference:"WOMEN"}), findFirst: async (x: {where:{id?:unknown;offlineSinceAt?:unknown};select?:unknown}) => {
      if (x.where.id === caller) return opts.disconnected && x.where.offlineSinceAt === null ? null : { id:caller };
      return null;
    }},
    userBlock: { findMany: async () => [], findFirst: async () => opts.blocked ? {id:"block"} : null },
    callSession: { updateMany: async () => ({count:0}), findMany: async()=>[], findFirst: async (x: {where:{OR?:Array<{initiatorId?:string;receiverId?:string}>}}) =>
      opts.busy && x.where.OR?.some(p=>p.initiatorId===receiver||p.receiverId===receiver)?{id:"busy"}:null, create:ringCreate },
    incomingCallPushDelivery: {create:queueCreate},
  };
  const prisma = {$transaction:async<T>(fn:(t:typeof tx)=>Promise<T>)=>{ tentative=[];try{const result=await fn(tx);committed.push(...tentative);return result;}catch(error){tentative=[];throw error;}}};
  const calls = new CallsService(prisma as unknown as PrismaService,{notifyCommittedIncomingCall:notify,canDeliverIncomingTo:ready} as unknown as NativePushDispatcher);
  return { calls, tx:tx as unknown as Prisma.TransactionClient, binding, registration, committed, upsert, revoke, ringCreate,queueCreate,notify,now };
}

describe("background waiting contract with mocked verified delivery capability", () => {
  const old = { waiting:configuration.backgroundWaitingRoomEnabled,lease:configuration.backgroundIncomingCallLeaseEnabled,push:configuration.nativeIncomingCallPushEnabled,durable:configuration.durableDirectIncomingCallPushEnabled };
  beforeEach(()=>{configuration.backgroundWaitingRoomEnabled=true;configuration.backgroundIncomingCallLeaseEnabled=true;configuration.nativeIncomingCallPushEnabled=true;configuration.durableDirectIncomingCallPushEnabled=true;});
  afterEach(()=>{configuration.backgroundWaitingRoomEnabled=old.waiting;configuration.backgroundIncomingCallLeaseEnabled=old.lease;configuration.nativeIncomingCallPushEnabled=old.push;configuration.durableDirectIncomingCallPushEnabled=old.durable;});
  const prefs={mode:"AUDIO" as const,languages:["Telugu"],interests:["Music"]};
  it("grants one exact installation with capped session deadline, revoking older grants",async()=>{
    const f=fixture();
    const result=await grantBackgroundWaiting(f.tx,receiver,sessionId,waitingId,installationId,registrationId,ready,f.now);
    expect(result).toEqual({id:waitingId,mode:"AUDIO",expiresAt:f.registration.session.expiresAt.toISOString(),backgroundEnabled:true});
    expect(f.revoke).toHaveBeenCalledWith({where:{userId:receiver,revokedAt:null},data:{revokedAt:f.now}});
    expect(f.upsert).toHaveBeenCalledWith(expect.objectContaining({where:{registrationId},create:expect.objectContaining({userId:receiver,sessionId,installationId,waitingLeaseId:waitingId,waitingMode:"AUDIO",waitingTokenHash:"hash"})}));
  });
  it("pairs a background waiting ring and exact outbox row in one transaction, no duplicate dispatch",async()=>{
    const f=fixture();
    await expect(f.calls.startMatch(caller,prefs)).resolves.toMatchObject({status:"RINGING",id:"ring"});
    expect(f.ringCreate).toHaveBeenCalledWith(expect.objectContaining({data:expect.objectContaining({receiverId:receiver,receiverWaitingLeaseId:waitingId,receiverBackgroundRegistrationId:registrationId,status:"RINGING"})}));
    expect(f.queueCreate).toHaveBeenCalledWith(expect.objectContaining({data:expect.objectContaining({callId:"ring",registrationId,recipientUserId:receiver,sessionId,installationId,idempotencyKey:"incoming:ring:"+registrationId})}));
    expect(f.committed).toHaveLength(2);
    expect(f.notify).not.toHaveBeenCalled();
  });
  it("does not leave a committed ring when exact outbox insert fails",async()=>{
    const f=fixture({queueFails:true});
    await expect(f.calls.startMatch(caller,prefs)).rejects.toThrow("queue failed");
    expect(f.committed).toHaveLength(0);
    expect(f.notify).not.toHaveBeenCalled();
  });
  it.each([{blocked:true},{busy:true},{revoked:true},{wrongToken:true},{reauthorized:true}])("does not ring invalid background waiter %j",async(opts)=>{
    const f=fixture(opts);
    await expect(f.calls.startMatch(caller,prefs)).resolves.toMatchObject({status:"QUEUED"});
    expect(f.queueCreate).not.toHaveBeenCalled();
    expect(f.committed).toHaveLength(0);
  });
  it("disconnected caller cannot bypass background admission",async()=>{
    const f=fixture({disconnected:true});
    await expect(f.calls.startMatch(caller,prefs)).rejects.toMatchObject({response:{code:"CALL_NOT_STARTABLE"}});
    expect(f.ringCreate).not.toHaveBeenCalled();
  });
  it("rejects revoked or token-rotated background lease before dispatch/accept",async()=>{
    for(const opts of [{revoked:true},{wrongToken:true},{reauthorized:true}]){
      const f=fixture(opts);
      await expect(readBackgroundWaiting(f.tx,registrationId,"AUDIO",ready,f.now)).resolves.toBeNull();
    }
  });
  it("does not treat a foreground-only direct-audio consent as background join consent",async()=>{
    const f=fixture();
    f.registration.user.waitingCallDirectAudioJoin=true;
    await expect(readBackgroundWaiting(f.tx,registrationId,"AUDIO",ready,f.now)).resolves.toBeNull();
  });
});
