import { jest } from "@jest/globals";
import { hashOtp } from "./security.js";
import { removeSyntheticQaCredentials, syntheticQaCode, syntheticQaUserId } from "./test-qa-otp.js";

jest.unstable_mockModule("@nestjs/jwt", () => ({ JwtService: class {} }));
const { AuthService } = await import("./auth.service.js");
const { UserAuthGuard } = await import("./user-auth.guard.js");

const now = () => new Date();
const user = {
  id: syntheticQaUserId, qaTestAccount: true, phoneE164: "+12025550123", countryCode: "+1",
  dateOfBirth: new Date("1990-01-01"), nickname: "Synthetic", avatarUrl: null,
  bio: null, languages: [], interests: [], status: "ACTIVE", lastSeenAt: now(),
  callAvailability: { audio: false, video: false },
};

function fixture() {
  const salt = "synthetic-session-switch";
  const sessions: Array<any> = [];
  const challenges: Array<any> = [];
  const registrations: Array<{ userId: string; sessionId: string; installationId: string }> = [];
  let challengeNumber = 0;
  let sessionNumber = 0;
  let transactionTail = Promise.resolve();
  const active = () => sessions.filter(s => !s.revokedAt && (s.expiresAt === null || s.expiresAt > now()));
  const unexpired = (s:any, where:any) => !where.OR || where.OR.some((condition:any) =>
    condition.expiresAt === null ? s.expiresAt === null : Boolean(condition.expiresAt?.gt && s.expiresAt && s.expiresAt > condition.expiresAt.gt));
  const refreshSession = {
    async findMany({ where }: any) {
      return sessions.filter(s => s.userId === where.userId && s.revokedAt === where.revokedAt && unexpired(s,where))
        .sort((a,b) => b.createdAt.getTime()-a.createdAt.getTime()).slice(0,2).map(s=>({id:s.id}));
    },
    async findUnique({ where }: any) {
      const found = where.id ? sessions.find(s=>s.id===where.id) : sessions.find(s=>s.tokenHash===where.tokenHash);
      return found ? {...found,user} : null;
    },
    async updateMany({where,data}:any) {
      const found=sessions.filter(s=>(!where.id||s.id===where.id)&&s.userId===where.userId&&s.revokedAt===where.revokedAt&&unexpired(s,where));
      found.forEach(s=>Object.assign(s,data));return {count:found.length};
    },
    async create({data}:any) {const row={id:"session-"+(++sessionNumber),createdAt:now(),expiresAt:null,revokedAt:null,revokedReason:null,...data};sessions.push(row);return row;},
  };
  const tx:any = {
    otpChallenge:{async updateMany(){return {count:1};}},
    user:{async findUnique(){return user;},async update(){return user;},async updateMany(){return {count:1};}},
    refreshSession,
    nativePushRegistration: {
      async deleteMany({ where }: any) {
        const before = registrations.length;
        for (let i = registrations.length - 1; i >= 0; i--) {
          const row = registrations[i]!;
          if ((!where.userId || row.userId === where.userId) && (!where.sessionId || row.sessionId === where.sessionId)) registrations.splice(i, 1);
        }
        return { count: before - registrations.length };
      },
      async updateMany({ where, data }: any) {
        const found = registrations.filter(row => row.sessionId === where.sessionId);
        found.forEach(row => Object.assign(row, data));
        return { count: found.length };
      },
    },
    sessionSwitchChallenge:{
      async create({data}:any){const row={id:"switch-"+(++challengeNumber),consumedAt:null,...data};challenges.push(row);return row;},
      async findUnique({where}:any){return challenges.find(c=>c.tokenHash===where.tokenHash)??null;},
      async updateMany({where,data}:any){const c=challenges.find(x=>x.id===where.id&&!x.consumedAt&&x.expiresAt>where.expiresAt.gt&&x.observedSessionId===where.observedSessionId);if(!c)return {count:0};Object.assign(c,data);return {count:1};},
    },
  };
  const prisma:any={
    user:tx.user,refreshSession,
    async $queryRaw(){return [];},
    otpChallenge:{async findFirst(){return {id:"otp-"+challengeNumber,salt,codeHash:await hashOtp(syntheticQaCode,salt)};},async update(){return {}; }},
    async $transaction(run:any){let release!:()=>void;const prior=transactionTail;transactionTail=new Promise<void>(resolve=>{release=resolve;});await prior;try{return await run(tx);}finally{release();}},
  };
  const jwt:any={async signAsync(claims:any){return claims.sid;},async verifyAsync(sid:string){return {sub:user.id,sid,typ:"user"};}};
  return {service:new AuthService(prisma,jwt),guard:new UserAuthGuard(jwt,prisma),sessions,challenges,registrations,active};
}
const input={countryCode:"+1",phoneNumber:"2025550123",code:syntheticQaCode,ageConfirmed:true,termsAccepted:true,privacyAccepted:true} as const;
const check=(guard:any,token:string)=>guard.canActivate({switchToHttp:()=>({getRequest:()=>({headers:{authorization:"Bearer "+token}})})} as never);

afterAll(() => removeSyntheticQaCredentials());

it("requires the versioned switch capability for old clients and preserves their old session",async()=>{
 const f=fixture();const old=await f.service.verifyOtp(input);if("switchRequired" in old)throw Error("unexpected switch");
 await expect(f.service.verifyOtp(input)).rejects.toMatchObject({response:{code:"SESSION_SWITCH_UPDATE_REQUIRED"}});
 expect(f.active().map(s=>s.id)).toEqual([f.sessions[0].id]);
 await expect(check(f.guard,old.accessToken)).resolves.toBe(true);
 expect(f.challenges).toHaveLength(0);
});

it("rejects a bad OTP before session switching and leaves the incumbent session valid",async()=>{
 const f=fixture();const old=await f.service.verifyOtp(input);if("switchRequired" in old)throw Error("unexpected switch");
 await expect(f.service.verifyOtp({...input,code:"000000"},true)).rejects.toMatchObject({response:{code:"OTP_INVALID"}});
 expect(f.active().map(s=>s.id)).toEqual([f.sessions[0].id]);
 await expect(check(f.guard,old.accessToken)).resolves.toBe(true);
});

it("keeps a rotating refresh session valid beyond the former 30-day lifetime",async()=>{
 const f=fixture();const initial=await f.service.verifyOtp(input);if("switchRequired" in initial)throw Error("unexpected switch");
 f.registrations.push({userId:user.id,sessionId:f.sessions[0]!.id,installationId:"install-a"});
 expect(f.sessions[0].expiresAt).toBeNull();
 jest.useFakeTimers().setSystemTime(new Date(Date.now()+45*24*60*60*1000));
 try {
   const renewed=await f.service.refresh(initial.refreshToken);
   expect(renewed.refreshToken).not.toBe(initial.refreshToken);
   expect(f.active()).toHaveLength(1);
   expect(f.active()[0].expiresAt).toBeNull();
   expect(f.registrations[0]?.sessionId).toBe(f.active()[0]?.id);
   await expect(check(f.guard,renewed.accessToken)).resolves.toBe(true);
 } finally { jest.useRealTimers(); }
});

it("serializes concurrent refresh attempts and rejects reuse of the rotated credential",async()=>{
 const f=fixture();const initial=await f.service.verifyOtp(input);if("switchRequired" in initial)throw Error("unexpected switch");
 const results=await Promise.allSettled([f.service.refresh(initial.refreshToken),f.service.refresh(initial.refreshToken)]);
 expect(results.filter(x=>x.status==="fulfilled")).toHaveLength(1);
 expect(results.filter(x=>x.status==="rejected")).toHaveLength(1);
 expect(f.active()).toHaveLength(1);
});

it("keeps the old session until Switch, then atomically replaces it and rejects replay",async()=>{
 const f=fixture();const old=await f.service.verifyOtp(input);expect("switchRequired" in old).toBe(false);if("switchRequired" in old)return;
 f.registrations.push({userId:user.id,sessionId:f.sessions[0]!.id,installationId:"install-old"});
 const prompt=await f.service.verifyOtp(input,true);expect("switchRequired" in prompt).toBe(true);if(!("switchRequired" in prompt))return;
 expect(f.active().map(s=>s.id)).toEqual([f.sessions[0].id]);
 await expect(check(f.guard,old.accessToken)).resolves.toBe(true);
 const current=await f.service.confirmSessionSwitch(prompt.confirmationToken);
 expect(f.active()).toHaveLength(1);expect(f.active()[0].id).not.toBe(f.sessions[0].id);
 expect(f.registrations).toHaveLength(0);
 await expect(check(f.guard,old.accessToken)).rejects.toMatchObject({response:{code:"SESSION_REPLACED"}});
 await expect(f.service.refresh(old.refreshToken)).rejects.toMatchObject({response:{code:"SESSION_REPLACED"}});
 await expect(check(f.guard,current.accessToken)).resolves.toBe(true);
 await expect(f.service.confirmSessionSwitch(prompt.confirmationToken)).rejects.toMatchObject({response:{code:"SESSION_SWITCH_INVALID"}});
});

it("revokes registrations bound to a session on sign-out",async()=>{
 const f=fixture();const current=await f.service.verifyOtp(input);if("switchRequired" in current)throw Error("unexpected switch");
 f.registrations.push({userId:user.id,sessionId:f.sessions[0]!.id,installationId:"install-signout"});
 await expect(f.service.logout(user.id,f.sessions[0]!.id)).resolves.toEqual({revoked:true});
 expect(f.registrations).toHaveLength(0);
});

it("preserves the old session when the confirmation is cancelled or expires",async()=>{
 const f=fixture();const old=await f.service.verifyOtp(input);if("switchRequired" in old)throw Error("unexpected switch");
 const prompt=await f.service.verifyOtp(input,true);if(!("switchRequired" in prompt))throw Error("switch prompt missing");
 expect(f.active()).toHaveLength(1);await expect(check(f.guard,old.accessToken)).resolves.toBe(true);
 await expect(f.service.refresh(old.refreshToken)).resolves.toMatchObject({user:{id:user.id}});
 expect(f.active()).toHaveLength(1);
 const expired=await f.service.verifyOtp(input,true);if(!("switchRequired" in expired))throw Error("switch prompt missing");
 f.challenges.at(-1)?.expiresAt.setTime(Date.now()-1);
 await expect(f.service.confirmSessionSwitch(expired.confirmationToken)).rejects.toMatchObject({response:{code:"SESSION_SWITCH_INVALID"}});
});

it("rejects stale switch attempts after the observed session rotates",async()=>{
 const f=fixture();const old=await f.service.verifyOtp(input);if("switchRequired" in old)throw Error("unexpected switch");
 const prompt=await f.service.verifyOtp(input,true);if(!("switchRequired" in prompt))throw Error("switch prompt missing");
 await f.service.refresh(old.refreshToken);
 await expect(f.service.confirmSessionSwitch(prompt.confirmationToken)).rejects.toMatchObject({response:{code:"SESSION_SWITCH_STALE"}});
 expect(f.active()).toHaveLength(1);
});

it("allows only one concurrent confirmation to consume a challenge",async()=>{
 const f=fixture();await f.service.verifyOtp(input);const prompt=await f.service.verifyOtp(input,true);if(!("switchRequired" in prompt))throw Error("switch prompt missing");
 const results=await Promise.allSettled([f.service.confirmSessionSwitch(prompt.confirmationToken),f.service.confirmSessionSwitch(prompt.confirmationToken)]);
 expect(results.filter(x=>x.status==="fulfilled")).toHaveLength(1);expect(f.active()).toHaveLength(1);
});
