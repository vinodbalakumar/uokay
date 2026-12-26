import { configuration, assertDevelopmentOnlyConfiguration } from "./config.js";
import { jest } from "@jest/globals";
import { evaluateProductionOtpStart, evaluateProductionOtpVerification, productionOtpReadiness, PRODUCTION_OTP_MAX_AGE_MS, type ProductionOtpBinding, type AcceptedProductionOtp, type ProductionOtpReadinessEvidence } from "./production-otp-policy.js";

// Match the existing QA auth test harness; no JWT, provider or DB instance.
jest.unstable_mockModule("@nestjs/jwt", () => ({ JwtService: class {} }));
const { AuthService } = await import("./auth.service.js");

const now=10_000;
const binding:ProductionOtpBinding={realm:"PRODUCTION",challengeId:"11111111-1111-4111-8111-111111111111",installationId:"22222222-2222-4222-8222-222222222222",destinationBinding:"a".repeat(64),issuedAtMs:now-1_000,expiresAtMs:now+240_000};
const accepted={realm:"PRODUCTION",status:"ACCEPTED",challengeId:binding.challengeId,destinationBinding:binding.destinationBinding,providerAttemptId:"opaque-provider-attempt",expiresAtMs:now+180_000};
const challenge:AcceptedProductionOtp={...binding,expiresAtMs:accepted.expiresAtMs,status:"PROVIDER_ACCEPTED",providerAttemptId:accepted.providerAttemptId};
const verified={realm:"PRODUCTION",status:"VERIFIED",challengeId:binding.challengeId,destinationBinding:binding.destinationBinding,providerAttemptId:accepted.providerAttemptId};
const attempt={challenge,installationId:binding.installationId,code:"123456",reservedAttempt:1,consumedAtMs:null,nowMs:now,response:verified};

describe("production OTP preparation, no provider or authentication",()=>{
  it("accepts only the bound provider acceptance and preserves the narrower expiry, without claiming delivery",()=>{
    expect(evaluateProductionOtpStart(binding,accepted,now)).toEqual({status:"PROVIDER_ACCEPTED",challenge});
  });
  it.each([null,{...accepted,realm:"QA"},{...accepted,status:"UNKNOWN"},{...accepted,status:"TIMEOUT"},{...accepted,status:"REJECTED"},{...accepted,challengeId:"wrong"},{...accepted,destinationBinding:"b".repeat(64)},{...accepted,providerAttemptId:""},{...accepted,expiresAtMs:now},{...accepted,expiresAtMs:binding.expiresAtMs+1}])("fail closed on ambiguous, malformed, cross-realm or incorrectly bound start %j",reply=>{
    expect(evaluateProductionOtpStart(binding,reply,now)).toEqual({status:"UNAVAILABLE"});
  });
  it("fails closed on timeout or overly long/expired local binding even with a positive provider receipt",()=>{
    expect(evaluateProductionOtpStart(binding,accepted,now,true)).toEqual({status:"UNAVAILABLE"});
    expect(evaluateProductionOtpStart({...binding,expiresAtMs:binding.issuedAtMs+PRODUCTION_OTP_MAX_AGE_MS+1},accepted,now)).toEqual({status:"UNAVAILABLE"});
    expect(evaluateProductionOtpStart(binding,accepted,binding.expiresAtMs)).toEqual({status:"UNAVAILABLE"});
  });
  it("a confirmed exact six-digit, unconsumed, reserved attempt is only eligible for future atomic consumption",()=>{
    expect(evaluateProductionOtpVerification(attempt)).toEqual({status:"ELIGIBLE_TO_CONSUME",challengeId:binding.challengeId});
    expect(evaluateProductionOtpVerification({...attempt,reservedAttempt:5})).toEqual({status:"ELIGIBLE_TO_CONSUME",challengeId:binding.challengeId});
  });
  it.each([{aborted:true},{consumedAtMs:now-1},{installationId:"different"},{reservedAttempt:0},{reservedAttempt:6},{reservedAttempt:1.5},{code:"a".repeat(43)},{code:"12345"},{nowMs:challenge.expiresAtMs},{response:{...verified,realm:"QA"}},{response:{...verified,status:"UNKNOWN"}},{response:{...verified,status:"TIMEOUT"}},{response:{...verified,status:"REJECTED"}},{response:{...verified,providerAttemptId:"wrong"}},{response:{...verified,destinationBinding:"b".repeat(64)}},{response:{...verified,challengeId:"wrong"}}])("does not authorize stale/replayed/invalid/ambiguous verification %j",patch=>{
    expect(evaluateProductionOtpVerification({...attempt,...patch})).toEqual({status:"INVALID"});
  });
});

const pending:ProductionOtpReadinessEvidence={provider:null,providerApproved:false,providerDeliveryVerified:false,protectedSecretsVerified:false,approvedDestinationAndSpendLimits:false,durableChallengeStoreVerified:false,distributedRateAndAttemptLimitsVerified:false,realmIsolationVerified:false,finiteSessionLifecycleVerified:false,accountAndAdultEligibilityVerified:false,finalLegalApproved:false,termsVersion:"local-draft",privacyVersion:"local-draft",restrictedReviewerAccessVerified:false};
describe("production auth cannot be activated by checklist evidence",()=>{
  it("reports missing provider, storage/rate controls, legal, reviewer and retained boot guard",()=>{
    const readiness=productionOtpReadiness(pending);
    expect(readiness.activationAllowed).toBe(false);
    expect(readiness.blockers).toEqual(expect.arrayContaining(["PROVIDER_UNAVAILABLE","PROVIDER_DELIVERY_UNVERIFIED","DURABLE_CHALLENGES_UNVERIFIED","DISTRIBUTED_RATE_LIMITS_UNVERIFIED","FINAL_LEGAL_UNAPPROVED","REVIEW_ACCESS_UNVERIFIED","PRODUCTION_BOOT_GUARDED"]));
  });
  it("even synthetic complete evidence cannot lift production boot/auth guards",async()=>{
    const all:ProductionOtpReadinessEvidence={provider:{realm:"PRODUCTION",mode:"MANAGED_VERIFICATION"},providerApproved:true,providerDeliveryVerified:true,protectedSecretsVerified:true,approvedDestinationAndSpendLimits:true,durableChallengeStoreVerified:true,distributedRateAndAttemptLimitsVerified:true,realmIsolationVerified:true,finiteSessionLifecycleVerified:true,accountAndAdultEligibilityVerified:true,finalLegalApproved:true,termsVersion:"2027-01-05-v1",privacyVersion:"2027-01-05-v1",restrictedReviewerAccessVerified:true};
    expect(productionOtpReadiness(all)).toEqual({activationAllowed:false,blockers:["PRODUCTION_BOOT_GUARDED"]});
    expect(productionOtpReadiness({...all,termsVersion:"local-draft"}).blockers).toContain("FINAL_LEGAL_UNAPPROVED");
    const original=configuration.nodeEnv;
    try {
      configuration.nodeEnv="production";
      expect(()=>assertDevelopmentOnlyConfiguration()).toThrow("Production mode is disabled");
      const service=new AuthService({} as never,{} as never);
      await expect(service.onModuleInit()).rejects.toThrow("Local OTP authentication is disabled in production");
    } finally {configuration.nodeEnv=original;}
  });
});
