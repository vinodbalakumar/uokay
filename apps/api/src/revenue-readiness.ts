import { ForbiddenException } from "@nestjs/common";

type MetricStatus = "UNAVAILABLE" | "NOT_INSTRUMENTED";
type Metric = { id:string; label:string; status:MetricStatus; value:null; definition:string; blocker:string };
const metric = (id:string,label:string,status:MetricStatus,definition:string,blocker:string):Metric =>
  ({id,label,status,value:null,definition,blocker});
type Feature = { id:string; label:string; eligibleImpressions:null; verifiedPurchases:null; status:MetricStatus; blocker:string };
const feature = (id:string,label:string,status:MetricStatus,blocker:string):Feature =>
  ({id,label,status,eligibleImpressions:null,verifiedPurchases:null,blocker});

/** Readiness, NOT financial statements. The shipped store verifier is unavailable,
 * so no source is approved as production receipts. Catalog prices, local UCoins,
 * test claims and advertising QA are never revenue. This function reads no DB. */
export function revenueReadiness(role:string|undefined) {
  if(role !== "ADMIN") throw new ForbiddenException({code:"ADMIN_ROLE_FORBIDDEN",message:"Administrator access is required."});
  return {
    schemaVersion:"1", status:"UNAVAILABLE", verifiedLiveSources:false, qaExcluded:true, telemetryEnabled:false,
    metrics:[
      metric("eligible-impressions","Eligible impressions","NOT_INSTRUMENTED","Eligible, consented unique member-feature-day impressions.","No production eligibility/render event source."),
      metric("paying-users","Paying users","UNAVAILABLE","Unique members with a verified, nonrefunded real purchase in the reporting period.","No approved live store verification adapter."),
      metric("repeat-purchasers","Repeat purchasers","UNAVAILABLE","Unique members with at least two distinct verified purchases, excluding refunded transactions, in the reporting period.","No approved live receipts; retries are not repeat purchases."),
      metric("verified-purchases","Verified purchases","UNAVAILABLE","Unique provider transaction IDs verified in production, before refunds.","Store verification fails closed; configured SKU prices are not sales."),
      metric("verified-refunds","Verified refunds","UNAVAILABLE","Distinct verified full refund/revocation events linked to a verified original purchase.","Refund ingestion is not live."),
      metric("gross-receipts","Gross verified receipts","UNAVAILABLE","Verified purchase amount by currency, before refunds, fees and taxes.","No approved production receipts; do not combine currencies."),
      metric("net-receipts","Net cash receipts","UNAVAILABLE","Actual store/payment settlement proceeds, separated by currency and settlement period.","No reconciled settlement data, fees or taxes."),
      metric("feature-conversion","Feature conversion","NOT_INSTRUMENTED","Unique eligible exposed members who complete an attributed verified purchase, divided by eligible exposed members, in the same feature cohort.","No server-bound attribution and eligible impression source."),
      metric("ai-cost","AI provider cost","NOT_INSTRUMENTED","Actual metered provider cost by model/currency, reconciled to provider billing.","No metered paid AI billing source; curated questions are not paid model calls."),
    ],
    features:[
      feature("coin-store","UCoins purchase","UNAVAILABLE","Store verification and settlement integrations are not live."),
      feature("calls-gifts","Calls and gifts","NOT_INSTRUMENTED","Current demo-credit activity is not cash revenue; verified feature attribution is absent."),
      feature("profile-boost","Profile Boost","UNAVAILABLE","Verified billing entitlement unavailable."),
      feature("smart-match","Smart Match","UNAVAILABLE","Verified billing entitlement unavailable."),
      feature("nearby-reveal","Nearby private reveal","UNAVAILABLE","Private reveal and paid access remain disabled."),
      feature("premium-content","Premium content","NOT_INSTRUMENTED","No verified purchase attribution; QA unlocks are not real sales."),
      feature("ads-spin","Ads and Spin","UNAVAILABLE","Private QA analytics do not bill; no verified advertiser settlement."),
      feature("ai-help","Conversation help","NOT_INSTRUMENTED","No paid AI provider usage or feature-level revenue attribution."),
    ],
  } as const;
}
