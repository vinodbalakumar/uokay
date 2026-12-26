import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { parseRevenueReadiness, RevenueReadinessSection } from "./RevenueReadinessSection";
import { canViewAdminSection } from "./access";

const report={schemaVersion:"1",status:"UNAVAILABLE",verifiedLiveSources:false,qaExcluded:true,telemetryEnabled:false,
  metrics:[{id:"paying-users",label:"Paying users",status:"UNAVAILABLE",value:null,definition:"Unique verified purchasers",blocker:"No verified production receipts"}],
  features:[{id:"nearby",label:"Nearby reveal",status:"NOT_INSTRUMENTED",eligibleImpressions:null,verifiedPurchases:null,blocker:"No event source"}]};
describe("Revenue source readiness",()=>{
  it("keeps revenue navigation restricted to administrators",()=>{
    expect(canViewAdminSection("ADMIN","revenue-readiness")).toBe(true);
    for(const role of ["SUPPORT","MODERATOR",undefined])expect(canViewAdminSection(role,"revenue-readiness")).toBe(false);
  });
  it("shows truthful source status and never treats missing data as zero",()=>{
    expect(parseRevenueReadiness(report)).toEqual(report);
    const html=renderToStaticMarkup(<RevenueReadinessSection report={report} loading={false} error=""/>);
    expect(html).toContain("Production verification unavailable");expect(html).toContain("Missing evidence is not zero revenue");
    expect(html).toContain("Paying users");expect(html).toContain("Nearby reveal");expect(html).toContain("Not instrumented");
    expect(html).not.toContain("<td>0</td>");expect(html).not.toContain("₹0");expect(html).not.toContain("$0");
    expect(html).not.toContain("<button");
  });
  it.each([{...report,verifiedLiveSources:true},{...report,qaExcluded:false},{...report,telemetryEnabled:true},{...report,status:"READY"},
    {...report,metrics:[{...report.metrics[0],value:0}]},{...report,features:[{...report.features[0],eligibleImpressions:123}]},
    {...report,metrics:[{...report.metrics[0],userId:"synthetic-sensitive-field"}]}])("fails closed on unsupported or numeric source response",unsafe=>{
      expect(parseRevenueReadiness(unsafe)).toBeNull();
      const html=renderToStaticMarkup(<RevenueReadinessSection report={unsafe} loading={false} error=""/>);
      expect(html).toContain("No financial values are displayed.");expect(html).not.toContain("Paying users");
  });
  it("does not display stale report when API fails or refreshes",()=>{
    for(const props of [{loading:true,error:""},{loading:false,error:"Network offline"}]){
      const html=renderToStaticMarkup(<RevenueReadinessSection {...props} report={report}/>);
      expect(html).not.toContain("Paying users");
    }
  });
});
