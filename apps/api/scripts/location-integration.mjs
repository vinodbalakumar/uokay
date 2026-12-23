import "reflect-metadata";
import { randomUUID, randomBytes } from "node:crypto";
import { writeFile } from "node:fs/promises";
import { PrismaService } from "./dist/src/prisma.service.js";
const db=new URL(process.env.DATABASE_URL);
if(!db.hostname.startsWith("uokay-location-qa-")||db.pathname!=="/locationqa"||process.env.QA_OTP_CREDENTIALS_FILE!=="/tmp/uokay-location-synthetic.json")throw Error("Unsafe fixture");
const prisma=new PrismaService(); let count=0;
function check(x,label){if(!x)throw Error(label);console.log("PASS",label);count++;}
async function account(name, index, enabled, manual=null){
 const userId=randomUUID(),phoneE164="+120255501"+String(index+Number(process.env.QA_START_INDEX??0)),code=randomBytes(32).toString("base64url");
 await prisma.user.create({data:{id:userId,qaTestAccount:true,phoneE164,countryCode:"+1",nickname:name,dateOfBirth:new Date("1990-01-01T00:00:00Z"),acceptedTermsAt:new Date(),acceptedPrivacyAt:new Date(),ageSelfConfirmedAt:new Date(),lastSeenAt:new Date(),autoLocationEnabled:enabled,showLocation:false,locationName:manual,locationSource:manual?"MANUAL":null,gender:"OTHER",discoveryPreference:"EVERYONE",onboardingCompleted:true}});
 return{userId,phoneE164,code};
}
async function req(path,{status=200,method="GET",body,token,forwarded}={}){
 const r=await fetch("http://127.0.0.1:8080/api/v1"+path,{method,headers:{...(token?{authorization:"Bearer "+token}:{}),...(body?{"content-type":"application/json"}:{}),...(forwarded?{"x-forwarded-for":forwarded}:{}),"x-uokay-session-switch":"v1"},body:body?JSON.stringify(body):undefined});const j=await r.json().catch(()=>({}));check(r.status===status,method+" "+path+" expected "+status+" actual "+r.status);return j.data;
}
async function verify(u,forwarded,correct=true){
 const body={countryCode:"+1",phoneNumber:u.phoneE164.slice(2)};
 return req("/auth/otp/verify",{status:correct?200:401,method:"POST",body:{...body,code:correct?u.code:randomBytes(32).toString("base64url"),ageConfirmed:true,termsAccepted:true,privacyAccepted:true},forwarded});
}
async function login(u,forwarded,correct=true){
 const body={countryCode:"+1",phoneNumber:u.phoneE164.slice(2)};
 const requested=await req("/auth/otp/request",{method:"POST",body,forwarded});
 check(requested.delivery==="QA_SIMULATION"&&!Object.hasOwn(requested,"code"),"synthetic code not returned by request");
 u.requestAt=Date.now();
 return verify(u,forwarded,correct);
}
async function epoch(id){
 const row=(await prisma.$queryRaw`SELECT (extract(epoch from "locationDetectedAt")*1000)::bigint AS detected, (extract(epoch from "locationUpdatedAt")*1000)::bigint AS updated FROM "users" WHERE id=${id}::uuid`)[0];
 return{detected:row.detected===null?null:Number(row.detected),updated:row.updated===null?null:Number(row.updated)};
}
async function waitEpoch(id,prev=null){
 for(let i=0;i<30;i++){const v=await epoch(id);if(v.detected!==null&&(prev===null||v.detected>prev))return v;await new Promise(r=>setTimeout(r,100));}return epoch(id);
}
await prisma.$connect();
try{
 const opt=await account("Synthetic opted in",10,true,"Manual QA City");
 const off=await account("Synthetic opted out",11,false,"Manual QA City");
 const autoOnly=await account("Synthetic auto only",12,true);
 const guarded=await account("Synthetic header guard",13,true);
 await writeFile("/tmp/uokay-location-synthetic.json",JSON.stringify({accounts:[opt,off,autoOnly,guarded]}),{mode:0o600});
 const direct=await login(off,"8.8.8.8");check((await epoch(off.userId)).detected===null,"opt-out login does not persist detected location");
 await req("/profile/me",{token:direct.accessToken,forwarded:"8.8.8.8"});await new Promise(r=>setTimeout(r,300));check((await epoch(off.userId)).detected===null,"opt-out heartbeat no detection");
 const denied=await login(opt,"8.8.8.8",false);await new Promise(r=>setTimeout(r,300));check((await epoch(opt.userId)).detected===null,"failed login does not trigger lookup");
 const session=await verify(opt,"8.8.8.8");
 const first=await waitEpoch(opt.userId);const row=await prisma.user.findUnique({where:{id:opt.userId}});
 if(process.env.EXPECT_TRUSTED!=="1"){
  check(first.detected===null&&row.locationCity===null,"untrusted spoof ignored");console.log("TOTAL",count);process.exit(0);
 }
 check(first.detected!==null&&Boolean(row.locationCity||row.locationCountry),"trusted synthetic login persists coarse location");
 if(process.env.EXPECT_PATCHED==="1")check(Math.abs(first.detected-Date.now())<10000,"stored detection epoch represents actual current time");
 check(row.locationName==="Manual QA City"&&row.showLocation===false,"manual saved and sharing off");
 const delta=first.detected-row.locationDetectedAt.getTime();console.log("OBSERVATION detected UTC DB versus Prisma millisecond offset",delta);
 const self=await req("/profile/me",{token:session.accessToken,forwarded:"8.8.8.8"});
 check(self.locationName===null&&self.manualLocationName==="Manual QA City"&&Boolean(self.locationCity||self.locationCountry),"authenticated private approximate fields, public label hidden");
 const discovery=await req("/discovery/recommended?limit=10",{token:direct.accessToken});const found=discovery.find(u=>u.id===opt.userId);check(found?.locationName===null&&!Object.hasOwn(found,"locationCity")&&!Object.hasOwn(found,"locationState")&&!Object.hasOwn(found,"locationCountry"),"public discovery cannot see private location or components");
 console.log("OBSERVATION endpoint timestamp delta",first.detected-Date.parse(self.locationDetectedAt));
 await req("/profile/me",{token:session.accessToken,forwarded:"1.1.1.1"});
 const second=await waitEpoch(opt.userId,first.detected);console.log("OBSERVATION heartbeat changed timestamp",second.detected>first.detected);
 if(process.env.EXPECT_PATCHED==="1"){check(second.detected>first.detected,"IP-change heartbeat refresh succeeds in Phoenix timezone");check(Math.abs(first.detected-Date.parse(self.locationDetectedAt))<1000,"authenticated timestamp is UTC-correct");}
 if(process.env.EXPECT_PATCHED!=="1"){console.log("BASELINE TOTAL",count);process.exit(0);}
 await new Promise(r=>setTimeout(r,Math.max(0,31_000-(Date.now()-opt.requestAt))));
 const pending=await login(opt,"8.8.8.8");check(pending.switchRequired===true,"OTP with existing session asks for device switch");await new Promise(r=>setTimeout(r,300));check((await epoch(opt.userId)).detected===second.detected,"pending device switch does not update location");const again=await req("/auth/session/switch",{method:"POST",body:{confirmationToken:pending.confirmationToken},forwarded:"8.8.8.8"});const third=await waitEpoch(opt.userId,second.detected);console.log("OBSERVATION repeated login timestamp advanced",third.detected>second.detected);
 if(process.env.EXPECT_PATCHED==="1")check(third.detected>second.detected,"subsequent login persists fresh detection timestamp");
 const other=await login(autoOnly,"8.8.8.8");const autoBefore=await waitEpoch(autoOnly.userId);check(autoBefore.detected!==null,"auto-only login coarse detection");
 await req("/profile/me/preferences",{token:again.accessToken,method:"PATCH",body:{showLocation:true}});
 const visible=await req("/profile/me",{token:again.accessToken});check(visible.locationName==="Manual QA City","sharing on preserves explicit manual label");await req("/profile/me",{token:again.accessToken,method:"PATCH",body:{manualLocationName:null}});const publicOn=(await req("/discovery/recommended?limit=10",{token:direct.accessToken})).find(u=>u.id===opt.userId);check(publicOn?.locationName?.startsWith("Approx.")&&!Object.hasOwn(publicOn,"locationState")&&!Object.hasOwn(publicOn,"locationCity"),"public profile includes only approximate label and no underlying private fields");
 await req("/profile/me",{token:again.accessToken,method:"PATCH",body:{autoLocationEnabled:false,manualLocationName:"New manual city",showLocation:true}});
 const manual=await req("/profile/me",{token:again.accessToken,forwarded:"1.1.1.1"});check(manual.locationName==="New manual city"&&manual.manualLocationName==="New manual city","paired opt-out selects preserved manual city");
 const optOutAt=await epoch(opt.userId);check(Math.abs(optOutAt.updated-Date.now())<10000&&Date.parse(manual.locationUpdatedAt)===optOutAt.updated,"manual update stores UTC time and serializes epoch correctly");await req("/profile/me",{token:again.accessToken,forwarded:"8.8.8.8"});await new Promise(r=>setTimeout(r,300));check((await epoch(opt.userId)).detected===optOutAt.detected,"opt-out heartbeat does not change retained detection");
 await req("/profile/me/preferences",{token:other.accessToken,method:"PATCH",body:{autoLocationEnabled:false,showLocation:true}});
 const autoOnlyProfile=await req("/profile/me",{token:other.accessToken});console.log("OBSERVATION opt-out auto-only public label hidden",autoOnlyProfile.locationName===null);
 if(process.env.EXPECT_PATCHED==="1")check(autoOnlyProfile.locationName===null,"retained automatic city hidden after opt-out");
 const guardSession=await login(guarded,"8.8.8.8, 203.0.113.70");await new Promise(r=>setTimeout(r,300));check((await epoch(guarded.userId)).detected===null,"trusted ingress ignores forged leftmost address behind reserved client boundary");await req("/profile/me",{token:guardSession.accessToken,forwarded:"8.8.8.8, invalid"});await new Promise(r=>setTimeout(r,300));check((await epoch(guarded.userId)).detected===null,"malformed forwarded chain does not trigger detection");await req("/profile/me",{token:guardSession.accessToken,forwarded:"::ffff:7f00:1"});await new Promise(r=>setTimeout(r,300));check((await epoch(guarded.userId)).detected===null,"hex-mapped loopback rejected");await req("/profile/me",{token:guardSession.accessToken,forwarded:"8.8.8.8"});check((await waitEpoch(guarded.userId)).detected!==null,"valid new forwarded public test address triggers heartbeat detection");console.log("TOTAL",count);
}finally{await prisma.$disconnect();}
