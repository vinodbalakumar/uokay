import "reflect-metadata";
import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {createRequire} from "node:module";
import {JwtService} from "@nestjs/jwt";
import {PrismaService} from "./dist/src/prisma.service.js";
import {RoomServiceClient} from "livekit-server-sdk";
const db=new URL(process.env.DATABASE_URL);
if(!db.hostname.startsWith("uokay-rtc-qa-")||db.pathname!=="/rtcqa"||!process.env.LIVEKIT_URL.includes("uokay-rtc-qa-"))throw Error("Fixture guard");
const prisma=new PrismaService(),jwt=new JwtService({secret:process.env.JWT_ACCESS_SECRET});
const sdkReq=createRequire(createRequire(import.meta.url).resolve("livekit-server-sdk"));
const {SignalResponse}=sdkReq("@livekit/protocol");
const rtc=new RoomServiceClient(process.env.LIVEKIT_URL.replace(/^ws/,"http"),process.env.LIVEKIT_API_KEY,process.env.LIVEKIT_API_SECRET);
let checks=0,count=Number(process.env.QA_START_INDEX??0);const sockets=new Set();
function check(ok,msg){assert.ok(ok,msg);console.log("PASS",msg);checks++;}
async function user(label){const id=randomUUID(),sid=randomUUID();await prisma.user.create({data:{id,phoneE164:"+120255501"+String(10+count++),countryCode:"+1",nickname:label,dateOfBirth:new Date("1990-01-01T00:00:00Z"),acceptedTermsAt:new Date(),acceptedPrivacyAt:new Date(),ageSelfConfirmedAt:new Date(),lastSeenAt:new Date(),presencePreference:"ONLINE",audioCallsEnabled:true,videoCallsEnabled:true,onboardingCompleted:true}});await prisma.refreshSession.create({data:{id:sid,userId:id,tokenHash:randomUUID()}});return{id,token:await jwt.signAsync({sub:id,sid,typ:"user"},{expiresIn:900})};}
async function req(path,u,status,method="GET",body){const res=await fetch("http://127.0.0.1:8080/api/v1"+path,{method,headers:{...(u?{authorization:"Bearer "+u.token}:{}),...(body?{"content-type":"application/json"}:{})},body:body?JSON.stringify(body):undefined});const j=await res.json().catch(()=>({}));check(res.status===status,method+" "+path.replace(/[0-9a-f-]{36}/g,"<synthetic>")+" HTTP "+res.status+" expected "+status+(res.status!==status?" "+(j.error?.code||j.code||""):""));return j.data;}
function claims(t){return JSON.parse(Buffer.from(t.split(".")[1],"base64url").toString());}
async function join(token,desc){const url=new URL(process.env.LIVEKIT_URL+"/rtc");for(const[k,v] of Object.entries({access_token:token,protocol:"15",auto_subscribe:"1",sdk:"js",version:"2.26.3"}))url.searchParams.set(k,v);return await new Promise((resolve,reject)=>{const ws=new WebSocket(url);ws.binaryType="arraybuffer";sockets.add(ws);const timeout=setTimeout(()=>{ws.close();reject(Error("Synthetic join timed out"));},8000);ws.addEventListener("message",e=>{try{const r=SignalResponse.fromBinary(new Uint8Array(e.data)).message;if(r?.case==="join"){clearTimeout(timeout);check(Boolean(r.value.room?.name&&r.value.participant?.identity),desc+" LiveKit binary JoinResponse");resolve({ws,room:r.value.room.name,identity:r.value.participant.identity});}}catch(err){clearTimeout(timeout);ws.close();reject(err);}});ws.addEventListener("error",()=>{clearTimeout(timeout);reject(Error("Synthetic WS handshake failed"));});ws.addEventListener("close",()=>{clearTimeout(timeout);sockets.delete(ws);reject(Error("Socket closed before join"));});});}
await prisma.$connect();
try{const a=await user("Synthetic caller"),b=await user("Synthetic callee"),outsider=await user("Synthetic outsider");for(const mode of ["AUDIO","VIDEO"]){console.log("SCENARIO",mode);
const call=await req("/matches",a,201,"POST",{participantId:b.id,mode});check(call.status==="RINGING"&&call.provider==="LIVEKIT_LOCAL","call starts RINGING via real RTC flag");const current=await req("/calls/current",b,200);check(current.id===call.id&&current.direction==="INCOMING","callee sees incoming call");await req("/calls/"+call.id+"/media-token",a,403);await req("/calls/"+call.id+"/accept",a,403,"POST");check((await req("/calls/"+call.id+"/accept",b,200,"POST")).status==="ACTIVE","recipient acceptance sets ACTIVE");await req("/calls/"+call.id+"/media-token",outsider,403);const[at,bt]=await Promise.all([req("/calls/"+call.id+"/media-token",a,200),req("/calls/"+call.id+"/media-token",b,200)]);for(const[u,t]of [[a,at],[b,bt]]){const c=claims(t.participantToken);check(c.sub===u.id&&c.video.room===call.id&&c.video.roomJoin===true&&c.video.canPublish===true&&c.video.canSubscribe===true,"JWT identity and room grants bound to participant");check(JSON.stringify(c.video.canPublishSources)===JSON.stringify(mode==="AUDIO"?["microphone"]:["microphone","camera"])&&c.video.canPublishData===false&&c.exp-c.nbf===120,"least privilege publish sources, no data, 120s JWT");}
const[ja,jb]=await Promise.all([join(at.participantToken,"caller"),join(bt.participantToken,"callee")]);check(ja.room===call.id&&jb.room===call.id&&ja.identity===a.id&&jb.identity===b.id,"two synthetic signaling clients joined same call room");const participants=await rtc.listParticipants(call.id);console.log("OBSERVATION participants listed",participants.length);console.log("OBSERVATION source restrictions",claims(at.participantToken).video.canPublishSources??null,"ttlSeconds",claims(at.participantToken).exp-Math.floor(Date.now()/1000));check((await req("/calls/"+call.id+"/end",a,200,"POST")).status==="ENDED","caller ends call record");await req("/calls/"+call.id+"/media-token",b,403);check((await rtc.listRooms([call.id])).length===0,"server room deleted after API end");let replayAllowed=false;try{const replay=await join(bt.participantToken,"ended-call prior-token replay");replayAllowed=replay.room===call.id;}catch{console.log("prior-token join rejected");}console.log("OBSERVATION prior-token replay",replayAllowed,"auto-create profile",process.env.QA_STRICT_AUTO_CREATE?"strict":"default");if(process.env.QA_STRICT_AUTO_CREATE)check(!replayAllowed,"strict no-auto-create rejects prior token after room deletion");for(const ws of [...sockets])ws.close();if(replayAllowed)await rtc.deleteRoom(call.id);}

for(const termination of ["block","stale"]){
 const from=await user("Synthetic "+termination+" caller"), to=await user("Synthetic "+termination+" callee");
 const call=await req("/matches",from,201,"POST",{participantId:to.id,mode:"AUDIO"});
 await req("/calls/"+call.id+"/accept",to,200,"POST");const t=await req("/calls/"+call.id+"/media-token",from,200);
 await join(t.participantToken,termination+" caller");
 if(termination==="block"){await req("/safety/blocks/"+to.id,from,200,"POST",{});}
 else{await prisma.callSession.update({where:{id:call.id},data:{lastActivityAt:new Date(Date.now()-360000)}});await req("/calls/"+call.id,from,200);}
 await req("/calls/"+call.id+"/media-token",from,403);
 check((await rtc.listRooms([call.id])).length===0,"server room deleted after "+termination);
 for(const ws of [...sockets])ws.close();
}
console.log("TOTAL",checks,"checks; no media frames or recording");}finally{for(const ws of sockets)ws.close();await prisma.$disconnect();}
