type Status="UNAVAILABLE"|"NOT_INSTRUMENTED";
type Metric={id:string;label:string;status:Status;value:null;definition:string;blocker:string};
type Feature={id:string;label:string;eligibleImpressions:null;verifiedPurchases:null;status:Status;blocker:string};
type Report={schemaVersion:"1";status:"UNAVAILABLE";verifiedLiveSources:false;qaExcluded:true;telemetryEnabled:false;metrics:Metric[];features:Feature[]};
const record=(value:unknown):value is Record<string,unknown>=>!!value&&typeof value==="object"&&!Array.isArray(value);
const text=(value:unknown):value is string=>typeof value==="string"&&value.length>0&&value.length<=400;
const state=(value:unknown):value is Status=>value==="UNAVAILABLE"||value==="NOT_INSTRUMENTED";
const keys=(row:Record<string,unknown>,expected:string[])=>Object.keys(row).length===expected.length&&expected.every(key=>Object.hasOwn(row,key));
function isMetric(row:unknown):row is Metric {
  return record(row)&&keys(row,["id","label","status","value","definition","blocker"])&&text(row.id)&&text(row.label)&&state(row.status)&&row.value===null&&text(row.definition)&&text(row.blocker);
}
function isFeature(row:unknown):row is Feature {
  return record(row)&&keys(row,["id","label","eligibleImpressions","verifiedPurchases","status","blocker"])&&text(row.id)&&text(row.label)&&row.eligibleImpressions===null&&row.verifiedPurchases===null&&state(row.status)&&text(row.blocker);
}
export function parseRevenueReadiness(value:unknown):Report|null {
  if(!record(value)||!keys(value,["schemaVersion","status","verifiedLiveSources","qaExcluded","telemetryEnabled","metrics","features"])||
    value.schemaVersion!=="1"||value.status!=="UNAVAILABLE"||value.verifiedLiveSources!==false||value.qaExcluded!==true||value.telemetryEnabled!==false||
    !Array.isArray(value.metrics)||!value.metrics.length||value.metrics.length>20||!value.metrics.every(isMetric)||
    !Array.isArray(value.features)||!value.features.length||value.features.length>20||!value.features.every(isFeature)||
    new Set(value.metrics.map(row=>row.id)).size!==value.metrics.length||new Set(value.features.map(row=>row.id)).size!==value.features.length)return null;
  return {schemaVersion:"1",status:"UNAVAILABLE",verifiedLiveSources:false,qaExcluded:true,telemetryEnabled:false,metrics:value.metrics,features:value.features};
}
const label=(status:Status)=>status==="NOT_INSTRUMENTED"?"Not instrumented":"Unavailable";

export function RevenueReadinessSection({report,loading,error}:{report:unknown;loading:boolean;error:string}) {
  const parsed=!loading&&!error?parseRevenueReadiness(report):null;
  return <div className="overview-content">
    <section className="panel data-panel" aria-label="Revenue source readiness">
      <div className="panel-heading"><div><span className="panel-kicker">MONETIZATION MEASUREMENT</span><h2>Verified revenue sources</h2><p>Read-only measurement readiness, not a financial statement.</p></div><span className="record-count">Unavailable</span></div>
      <div className="notice" role="status"><span className="notice-icon" aria-hidden="true">i</span><div><strong>{loading?"Checking revenue sources":parsed?"Production verification unavailable":"Revenue readiness unavailable"}</strong><p>{loading?"Waiting for the secured API.":parsed?"Demo UCoins, QA Spin and QA advertiser activity are excluded. No production receipts, settlement, or cost source has been verified.":"The API did not confirm a supported readiness report. No financial values are displayed."}</p></div></div>
      {parsed?<><div className="panel-heading"><div><h3>Payment and cost metrics</h3><p>Missing evidence is not zero revenue.</p></div></div><div className="table-scroll"><table><caption className="sr-only">Revenue measurement definitions and source availability</caption><thead><tr><th scope="col">Metric</th><th scope="col">Status</th><th scope="col">Evidence required</th></tr></thead><tbody>{parsed.metrics.map(row=><tr key={row.id}><td><strong>{row.label}</strong><small className="revenue-definition">{row.definition}</small></td><td><span className="account-status account-neutral">{label(row.status)}</span></td><td>{row.blocker}</td></tr>)}</tbody></table></div></>:null}
    </section>
    {parsed?<section className="panel data-panel" aria-label="Feature-level revenue measurement">
      <div className="panel-heading"><div><span className="panel-kicker">FEATURE FUNNEL</span><h2>Feature-level measurement</h2><p>Eligible impressions and verified purchases require production event evidence and attribution.</p></div></div>
      <div className="table-scroll"><table><caption className="sr-only">Feature funnel availability, no live counts</caption><thead><tr><th scope="col">Feature</th><th scope="col">Eligible impressions</th><th scope="col">Verified purchases</th><th scope="col">Current blocker</th></tr></thead><tbody>{parsed.features.map(row=><tr key={row.id}><td><strong>{row.label}</strong></td><td>Not instrumented</td><td><span className="account-status account-neutral">{label(row.status)}</span></td><td>{row.blocker}</td></tr>)}</tbody></table></div>
      <p className="board-note">Next priority: connect approved live store verification and reconciliation, then implement privacy-preserving feature attribution. Credit spend, recorded call duration and catalog prices are not receipts.</p>
    </section>:null}
  </div>;
}
