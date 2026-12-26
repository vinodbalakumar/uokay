import { CallsService,randomReceiverModeAvailability,callModeAvailability } from "./calls.service.js";
import type { PrismaService } from "./prisma.service.js";

const owner="d5192b92-d6d8-4f1b-a693-1fc13bb8b5a7";
const other="9bcba31e-4882-4750-8fe0-75dd335c9247";
type LeaseRow={waitingCallLeaseId:string|null;waitingCallMode:"AUDIO"|"VIDEO"|null;waitingCallExpiresAt:Date|null};
function fixture(){
  const saved={audioCallsEnabled:false,videoCallsEnabled:true};
  const empty=():LeaseRow=>({waitingCallLeaseId:null,waitingCallMode:null,waitingCallExpiresAt:null});
  const rows=new Map<string,LeaseRow>([[owner,empty()],[other,empty()]]);
  let online=true,busy=false;
  const writes:unknown[]=[];
  const tx={
    $queryRaw:async()=>[],
    callSession:{findFirst:async()=>busy?{id:"busy"}:null,create:async()=>{throw new Error("Waiting must never create or accept a call");}},
    user:{
      findFirst:async(args:{where:{id:string;waitingCallLeaseId?:string;waitingCallExpiresAt?:{gt:Date};status?:string;acceptedPrivacyAt?:unknown;offlineSinceAt?:unknown}})=>{
        const row=rows.get(args.where.id);
        if(!row)return null;
        if(args.where.status){expect(args.where.acceptedPrivacyAt).toEqual({not:null});expect(args.where.offlineSinceAt).toBeNull();return online?{id:args.where.id}:null;}
        if(row.waitingCallLeaseId!==args.where.waitingCallLeaseId||!row.waitingCallExpiresAt||row.waitingCallExpiresAt<=args.where.waitingCallExpiresAt!.gt)return null;
        return row;
      },
      update:async(args:{where:{id:string};data:Partial<LeaseRow>})=>{writes.push(args.data);Object.assign(rows.get(args.where.id)!,args.data);},
      updateMany:async(args:{where:{id:string;waitingCallLeaseId:string};data:Partial<LeaseRow>})=>{
        const row=rows.get(args.where.id)!;
        if(row.waitingCallLeaseId!==args.where.waitingCallLeaseId)return {count:0};
        writes.push(args.data);Object.assign(row,args.data);return {count:1};
      }
    }
  };
  const prisma={$transaction:async<T>(callback:(value:typeof tx)=>Promise<T>)=>callback(tx)};
  return {service:new CallsService(prisma as unknown as PrismaService),rows,saved,writes,setOnline:(value:boolean)=>{online=value;},setBusy:(value:boolean)=>{busy=value;}};
}

describe("incoming random waiting lease",()=>{
  it("joins and renews only explicit mode with short TTL; no saved preference writes or call",async()=>{
    const f=fixture();
    const joined=await f.service.joinWaitingRoom(owner,"AUDIO");
    expect(joined.mode).toBe("AUDIO");
    expect(Date.parse(joined.expiresAt)-Date.now()).toBeGreaterThan(40000);
    expect(Date.parse(joined.expiresAt)-Date.now()).toBeLessThanOrEqual(45000);
    const renewed=await f.service.renewWaitingRoom(owner,joined.id);
    expect(renewed.id).toBe(joined.id);expect(renewed.mode).toBe("AUDIO");
    expect(f.saved).toEqual({audioCallsEnabled:false,videoCallsEnabled:true});
    for(const write of f.writes)expect(Object.keys(write as object).every(key=>key.startsWith("waitingCall"))).toBe(true);
  });
  it("rejects offline, busy, expired or cross-account renewal and does not clear a newer lease",async()=>{
    const f=fixture();
    f.setOnline(false);await expect(f.service.joinWaitingRoom(owner,"AUDIO")).rejects.toMatchObject({response:{code:"WAITING_NOT_AVAILABLE"}});
    f.setOnline(true);f.setBusy(true);await expect(f.service.joinWaitingRoom(owner,"VIDEO")).rejects.toMatchObject({response:{code:"CALL_ALREADY_ENGAGED"}});
    f.setBusy(false);const first=await f.service.joinWaitingRoom(owner,"AUDIO");
    const second=await f.service.joinWaitingRoom(owner,"VIDEO");
    await f.service.leaveWaitingRoom(owner,first.id);
    await f.service.leaveWaitingRoom(other,second.id);
    expect(f.rows.get(owner)?.waitingCallLeaseId).toBe(second.id);
    await expect(f.service.renewWaitingRoom(other,second.id)).rejects.toMatchObject({response:{code:"WAITING_EXPIRED"}});
    f.rows.get(owner)!.waitingCallExpiresAt=new Date(Date.now()-1);
    await expect(f.service.renewWaitingRoom(owner,second.id)).rejects.toMatchObject({response:{code:"WAITING_EXPIRED"}});
    await expect(f.service.leaveWaitingRoom(owner,second.id)).resolves.toEqual({left:true});
    expect(f.rows.get(owner)).toEqual({waitingCallLeaseId:null,waitingCallMode:null,waitingCallExpiresAt:null,waitingCallDirectAudioJoin:false});
  });
  it("fails background admission closed without modifying any ordinary waiting lease", async()=>{
    const f=fixture();
    const joined=await f.service.joinWaitingRoom(owner,"VIDEO");
    const prior={...f.rows.get(owner)};
    await expect(f.service.enableBackgroundWaiting(owner,"sid",joined.id,"installation","registration")).rejects.toMatchObject({response:{code:"BACKGROUND_WAITING_UNAVAILABLE"}});
    expect(f.rows.get(owner)).toEqual(prior);
  });
  it("only random receiving scope uses selected mode while active; expiry falls back to saved mode",()=>{
    const now=new Date("2026-12-25T00:00:00Z");
    expect(randomReceiverModeAvailability("AUDIO",now)).toEqual({AND:[{OR:[
      {waitingCallLeaseId:{not:null},waitingCallMode:"AUDIO",waitingCallExpiresAt:{gt:now},acceptedPrivacyAt:{not:null},offlineSinceAt:null},
      {AND:[{OR:[{waitingCallExpiresAt:null},{waitingCallExpiresAt:{lte:now}}]},{audioCallsEnabled:true}]},
    ]}]});
    expect(randomReceiverModeAvailability("VIDEO",now)).toMatchObject({AND:[{OR:[{waitingCallMode:"VIDEO"},{AND:[{}, {videoCallsEnabled:true}]}]}]});
    expect(callModeAvailability("AUDIO")).toEqual({audioCallsEnabled:true});
  });
});
