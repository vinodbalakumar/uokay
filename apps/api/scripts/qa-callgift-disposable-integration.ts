import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PrismaService } from "../src/prisma.service.js";
import { CallGiftsService } from "../src/call-gifts.service.js";
import { configuration } from "../src/config.js";
import { QA_OTP_ADMIN_TARGETS } from "../src/qa-otp-admin-authorization.js";
const u = new URL(process.env.DATABASE_URL ?? "invalid:");
if (process.env.UOKAY_DISPOSABLE_CALLGIFT_DB !== "YES" || u.hostname !== "uokay-callgift-fixture-db" || u.pathname !== "/uokay_callgift_fixture_qa" || process.env.NODE_ENV !== "development") throw Error("Disposable isolated fixture only");
const p = new PrismaService(); const service = new CallGiftsService(p);
const [a,b]=[randomUUID(),randomUUID()];const callId=randomUUID();const dir=await mkdtemp(join(tmpdir(),"qa-callgift-"));const cred=join(dir,"fixture.json");
await writeFile(cred,JSON.stringify({accounts:[a,b].map((userId,i)=>({userId,phoneE164:QA_OTP_ADMIN_TARGETS[i]!.phoneE164}))}));
Object.assign(configuration,{nodeEnv:"development",rtcProvider:"local",livekitPublicMediaReady:false,livekitCallRoomsExplicitOnly:true,livekitQaPairEnabled:true,livekitQaPairUserIds:[a,b],livekitUrl:"wss://fixture.invalid",livekitApiKey:"fixture",livekitApiSecret:"fixture",qaOtpCredentialsFile:cred,livekitQaPairOwnerBindingsFile:null});
let checks=0;function check(v:unknown,m:string){assert.ok(v,m);checks++;}async function reject(f:Promise<unknown>){await assert.rejects(f);checks++;}
const balance=async(userId:string)=>{const c=await p.ledgerEntry.aggregate({where:{userId,direction:"CREDIT"},_sum:{credits:true}});const d=await p.ledgerEntry.aggregate({where:{userId,direction:"DEBIT"},_sum:{credits:true}});return (c._sum.credits??0)-(d._sum.credits??0);};
try {
 await p.$connect();
 for(const [i,id] of [a,b].entries())await p.user.create({data:{id,phoneE164:QA_OTP_ADMIN_TARGETS[i]!.phoneE164,countryCode:"+91",dateOfBirth:new Date("1990-01-01"),qaTestAccount:true,acceptedTermsAt:new Date(),acceptedPrivacyAt:new Date()}});
 await p.callSession.create({data:{id:callId,initiatorId:a,receiverId:b,mode:"AUDIO",status:"ACTIVE",provider:"LIVEKIT_LOCAL",lastActivityAt:new Date(),startedAt:new Date()}});
 await p.ledgerEntry.create({data:{userId:a,direction:"CREDIT",credits:15,reason:"DISPOSABLE_FIXTURE"}});
 delete process.env.CALL_GIFT_RECEIPT_MODE;await reject(service.send(a,callId,b,"heart","fixture-off-001"));
 process.env.CALL_GIFT_RECEIPT_MODE="QA_NONREDEEMABLE_SAME_UNIT";
 check((await service.catalog(a,callId)).available,"available in exact fixture");
 const attempts=await Promise.allSettled([service.send(a,callId,b,"heart","fixture-replay-001"),service.send(a,callId,b,"heart","fixture-replay-001")]);
 check(attempts.some(x=>x.status==="fulfilled"),"at least one successful concurrent receipt");
 const replay=await service.send(a,callId,b,"heart","fixture-replay-001");
 check(replay.senderPoints===5&&replay.recipientPoints===5&&await balance(a)===10&&await balance(b)===5,"both balances moved exactly once");
 check((await service.history(b,callId)).length===1,"recipient sees one receipt");
 // Make database reject actual recipient insert to prove the transaction rolls back the receipt and debit.
 await p.$executeRawUnsafe(`CREATE FUNCTION fixture_reject_recipient() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.reason='CALL_GIFT_RECEIVED' THEN RAISE EXCEPTION 'synthetic fixture rollback'; END IF; RETURN NEW; END $$`);
 await p.$executeRawUnsafe(`CREATE TRIGGER fixture_reject_recipient BEFORE INSERT ON ledger_entries FOR EACH ROW EXECUTE FUNCTION fixture_reject_recipient()`);
 await reject(service.send(a,callId,b,"clap","fixture-rollback-001"));
 check(await balance(a)===10&&await balance(b)===5&&(await service.history(a,callId)).length===1,"failed receipt/debit/credit rolled back atomically");
 await p.$executeRawUnsafe(`DROP TRIGGER fixture_reject_recipient ON ledger_entries`);await p.$executeRawUnsafe(`DROP FUNCTION fixture_reject_recipient()`);
 await service.send(a,callId,b,"clap","fixture-clap-001");check(await balance(a)===0&&await balance(b)===15,"clap exact 10 points");await reject(service.send(a,callId,b,"heart","fixture-empty-001"));
 await p.callSession.update({where:{id:callId},data:{status:"ENDED",endedAt:new Date()}});await reject(service.send(a,callId,b,"heart","fixture-ended-001"));
 console.log(JSON.stringify({ok:true,checks,disposableOnly:true,realFunds:false,payout:false}));
} finally {await p.$disconnect();await rm(dir,{recursive:true,force:true});}
