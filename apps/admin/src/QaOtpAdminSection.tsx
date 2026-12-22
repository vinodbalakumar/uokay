import { useEffect, useState } from "react";
import { AdminApiError, getQaOtpTargets, issueQaOtpCode, type QaOtpIssue, type QaOtpTarget } from "./api";

export function QaOtpAdminSection({ token, onSignOut }: { token: string; onSignOut: () => void }) {
  const [targets, setTargets] = useState<QaOtpTarget[]>([]);
  const [loading, setLoading] = useState(true);
  const [busySuffix, setBusySuffix] = useState("");
  const [error, setError] = useState("");
  const [issued, setIssued] = useState<QaOtpIssue | null>(null);

  useEffect(() => {
    let alive = true;
    getQaOtpTargets(token)
      .then((items) => { if (alive) setTargets(items); })
      .catch((reason: unknown) => {
        if (!alive) return;
        setError(reason instanceof AdminApiError ? reason.message : "Could not load approved QA accounts.");
        if (reason instanceof AdminApiError && [401, 403].includes(reason.status)) onSignOut();
      })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [onSignOut, token]);

  useEffect(() => {
    if (!issued) return;
    const timeout = Math.max(0, Date.parse(issued.expiresAt) - Date.now());
    const timer = window.setTimeout(() => setIssued(null), timeout);
    return () => window.clearTimeout(timer);
  }, [issued]);

  async function issue(suffix: QaOtpTarget["suffix"]) {
    setBusySuffix(suffix);
    setError("");
    setIssued(null);
    try {
      setIssued(await issueQaOtpCode(suffix, token));
    } catch (reason) {
      setError(reason instanceof AdminApiError ? reason.message : "Could not issue a temporary QA code.");
    } finally {
      setBusySuffix("");
    }
  }

  return <section className="panel data-panel qa-otp-panel">
    <div className="panel-heading"><div><span className="panel-kicker">DEVELOPMENT ONLY</span><h2>Temporary QA sign-in codes</h2><p>Codes are single-use, expire in five minutes, and are limited to five verification attempts.</p></div></div>
    {error && <div className="notice notice-error" role="alert"><span className="notice-icon">!</span><div><strong>Code request unavailable</strong><p>{error}</p></div></div>}
    {loading ? <div className="loading-row"><span className="spinner spinner-dark" /> Checking approved QA accounts…</div> : <div className="qa-otp-targets">
      {targets.map((target) => <div className="qa-otp-target" key={target.suffix}>
        <div><strong>Account ending {target.suffix}</strong><small>{target.available
          ? target.suffix === "1682"
            ? "Ready for a temporary code; first-time enrollment still requires in-app consent"
            : "Ready for a temporary sign-in code"
          : "Unavailable until configured as an active QA account"}</small></div>
        <button className="button button-primary" type="button" disabled={!target.available || Boolean(busySuffix)} onClick={() => void issue(target.suffix)}>
          {busySuffix === target.suffix ? <><span className="spinner" /> Generating…</> : "Generate code"}
        </button>
      </div>)}
    </div>}
    {issued && <div className="qa-otp-issued" role="status" aria-live="polite">
      <span className="panel-kicker">ONE-TIME CODE - ACCOUNT ENDING {issued.suffix}</span>
      <output className="qa-otp-code" aria-label="Temporary sign-in code">{issued.code}</output>
      <p>Use it now. It expires at {new Date(issued.expiresAt).toLocaleTimeString()} and disappears from this page when it expires or you leave this section.</p>
    </div>}
  </section>;
}
