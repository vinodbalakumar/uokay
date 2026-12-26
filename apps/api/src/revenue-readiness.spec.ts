import { revenueReadiness } from "./revenue-readiness.js";
describe("revenue readiness report",()=>{
  it("returns all financial and feature values unavailable, not zero or QA data",()=>{
    const result=revenueReadiness("ADMIN");
    expect(result).toMatchObject({status:"UNAVAILABLE",verifiedLiveSources:false,qaExcluded:true,telemetryEnabled:false});
    expect(result.metrics.map(row=>row.id)).toEqual(expect.arrayContaining(["paying-users","repeat-purchasers","verified-purchases","verified-refunds","gross-receipts","net-receipts","ai-cost","feature-conversion","eligible-impressions"]));
    expect(result.metrics.every(row=>row.value===null)).toBe(true);
    expect(result.features.every(row=>row.eligibleImpressions===null&&row.verifiedPurchases===null)).toBe(true);
    expect(JSON.stringify(result)).not.toContain("DEMO_UCOINS");
    expect(result.metrics.find(row=>row.id==="net-receipts")?.blocker).toContain("settlement");
  });
  it.each(["MODERATOR","SUPPORT","UNKNOWN",undefined])("refuses non-admin role %s",role=>{
    expect(()=>revenueReadiness(role)).toThrow("Administrator access is required.");
  });
});
