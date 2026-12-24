import { useState } from "react";
import { AdminApiError, registerInternalQaAdFixture } from "./api";

type Props = {
  token: string;
  loading: boolean;
  error: string;
  report: Record<string, unknown>;
  onRefresh: () => void;
  onPage: (page: number) => void;
};
const num = (value: unknown) => typeof value === "number" && Number.isFinite(value) && value >= 0 ? value.toLocaleString() : "Unavailable";
const str = (value: unknown) => typeof value === "string" ? value : "Unavailable";
const isRow = (value: unknown): value is Record<string, unknown> => Boolean(value && typeof value === "object" && !Array.isArray(value));

export function AdvertiserAnalyticsSection({ token, loading, error, report, onRefresh, onPage }: Props) {
  const [registering, setRegistering] = useState(false);
  const [registrationError, setRegistrationError] = useState("");
  const enabled = report.enabled === true && report.testOnly === true && report.billingEnabled === false;
  const rows = Array.isArray(report.items) ? report.items.filter(isRow) : [];
  const page = typeof report.page === "number" ? report.page : 1;
  const totalPages = Math.max(1, Math.ceil(Number(report.total ?? 0) / Math.max(1, Number(report.pageSize ?? 20))));

  async function register() {
    setRegistering(true);
    setRegistrationError("");
    try {
      await registerInternalQaAdFixture(token);
      onRefresh();
    } catch (reason) {
      setRegistrationError(reason instanceof AdminApiError ? reason.message : "Could not register internal QA fixture.");
    } finally { setRegistering(false); }
  }

  return <section className="panel data-panel">
    <div className="panel-heading">
      <div><span className="panel-kicker">PRIVATE QA • NO CASH VALUE</span><h2>Advertiser and campaign playback</h2>
        <p>Aggregate activity by video. No viewer names, contact details, or device identifiers.</p>
      </div><span className="record-count">{loading ? "Loading" : error ? "Unavailable" : enabled ? "QA only" : "Disabled"}</span>
    </div>
    <div className="notice data-error"><span className="notice-icon">i</span><div><strong>No commercial billing or production ads</strong>
      <p>Views count server-observed media requests, deduplicated by attempt. Unique viewers are distinct authenticated QA accounts per creative. Client completion and elapsed time are not independent proof of human viewing. Verified billable views remain zero.</p></div></div>
    {error || registrationError ? <div className="notice notice-error" role="alert"><span className="notice-icon">!</span><div><strong>Analytics unavailable</strong><p>{error || registrationError}</p></div></div> : null}
    {loading ? <div className="loading-large"><span className="spinner spinner-dark" /> Loading playback counts.</div>
      : error ? null
      : !enabled ? <div className="empty-state"><strong>Ad analytics is disabled</strong><p>Only explicitly enabled development environments can collect private QA playback data. Production delivery and billing are not enabled.</p></div>
      : rows.length === 0 ? <div className="empty-state"><strong>No recorded ad creatives</strong><p>Register the approved internal QA video metadata to measure future authorized test playback. This does not create a real advertiser or any views.</p>
        <button className="button button-secondary" type="button" disabled={registering} onClick={() => void register()}>{registering ? "Registering..." : "Register internal QA fixture"}</button></div>
      : <div className="table-scroll" tabIndex={0} role="region" aria-label="Advertiser analytics results">
        <table><caption className="sr-only">Private QA counts per creative; never invoices or paid views</caption>
          <thead><tr><th scope="col">Advertiser</th><th scope="col">Campaign / video</th><th scope="col">Attempts</th><th scope="col">Media views</th><th scope="col">Unique viewers</th><th scope="col">Client completions</th><th scope="col">Time-qualified QA</th><th scope="col">Dropped / expired</th><th scope="col">Pending</th><th scope="col">No media</th><th scope="col">Completion without media</th><th scope="col">Verified billable</th></tr></thead>
          <tbody>{rows.map(row => <tr key={str(row.creativeId)}>
            <td>{str(row.advertiser)}</td><td>{str(row.campaign)}<br />{str(row.creative)}</td>
            <td>{num(row.attempts)}</td><td>{num(row.mediaRequests)}</td><td>{num(row.uniqueViewers)}</td>
            <td>{num(row.completions)}</td><td>{num(row.timeQualifiedCompletions)}</td><td>{num(row.dropOffs)}</td>
            <td>{num(row.pending)}</td><td>{num(row.noMediaAttempts)}</td><td>{num(row.completionsWithoutMedia)}</td><td>{num(row.verifiedBillableViews)}</td>
          </tr>)}</tbody>
        </table>
      </div>}
    {enabled && totalPages > 1 ? <div className="pagination"><span>Page {page} of {totalPages}</span><div><button type="button" disabled={page <= 1} onClick={() => onPage(page - 1)}>Previous</button><button type="button" disabled={page >= totalPages} onClick={() => onPage(page + 1)}>Next</button></div></div> : null}
  </section>;
}
