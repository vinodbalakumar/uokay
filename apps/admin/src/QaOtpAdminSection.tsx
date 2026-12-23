import { useCallback, useEffect, useState } from "react";
import { AdminApiError, getQaOtpTargets, readQaOtpCode, type QaOtpChallenge, type QaOtpTarget } from "./api";

function challengeLabel(target: QaOtpTarget): string {
  if (!target.available) return "Unavailable until this exact account is QA-approved";
  switch (target.challengeStatus) {
    case "ACTIVE": return target.expiresAt ? `App request received - expires ${new Date(target.expiresAt).toLocaleTimeString()}` : "App request received - active";
    case "UNAVAILABLE": return target.expiresAt ? `Older challenge has no owner readback - wait until ${new Date(target.expiresAt).toLocaleTimeString()}` : "Older challenge has no owner readback - wait for expiry";
    case "EXPIRED": return "Last request expired - request again in the app";
    case "USED": return "Last code used - request again in the app";
    case "LOCKED": return "Last request locked after failed attempts - request again in the app";
    default: return "No app request yet - request a code in the app first";
  }
}

export function QaOtpAdminSection({ token, onSignOut }: { token: string; onSignOut: () => void }) {
  const [targets, setTargets] = useState<QaOtpTarget[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busySuffix, setBusySuffix] = useState("");
  const [error, setError] = useState("");
  const [revealed, setRevealed] = useState<QaOtpChallenge | null>(null);

  const refreshTargets = useCallback(async () => {
    setRefreshing(true);
    setError("");
    try {
      setTargets(await getQaOtpTargets(token));
    } catch (reason) {
      setError(reason instanceof AdminApiError ? reason.message : "Could not load approved QA accounts.");
      if (reason instanceof AdminApiError && [401, 403].includes(reason.status)) onSignOut();
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [onSignOut, token]);

  useEffect(() => {
    void refreshTargets();
    return () => setRevealed(null);
  }, [refreshTargets]);

  useEffect(() => {
    if (!revealed) return;
    const timer = window.setTimeout(() => setRevealed(null), Math.max(0, Date.parse(revealed.expiresAt) - Date.now()));
    return () => window.clearTimeout(timer);
  }, [revealed]);

  async function reveal(suffix: QaOtpTarget["suffix"]) {
    setBusySuffix(suffix);
    setError("");
    setRevealed(null);
    try {
      setRevealed(await readQaOtpCode(suffix, token));
      await refreshTargets();
    } catch (reason) {
      setError(reason instanceof AdminApiError ? reason.message : "Could not read the active app-requested QA code.");
      await refreshTargets();
    } finally {
      setBusySuffix("");
    }
  }

  return <section className="panel data-panel qa-otp-panel">
    <div className="panel-heading"><div><span className="panel-kicker">DEVELOPMENT ONLY</span><h2>App-requested QA sign-in codes</h2><p>Ask for a code in the app first. Only the configured QA owner can reveal that active code; it expires in five minutes and verifies once.</p></div>
      <button className="button button-secondary" type="button" disabled={refreshing || loading} onClick={() => void refreshTargets()}>{refreshing ? "Checking..." : "Refresh requests"}</button>
    </div>
    {error && <div className="notice notice-error" role="alert"><span className="notice-icon">!</span><div><strong>Code view unavailable</strong><p>{error}</p></div></div>}
    {loading ? <div className="loading-row"><span className="spinner spinner-dark" /> Checking approved QA accounts.</div> : <div className="qa-otp-targets">
      {targets.map((target) => <div className="qa-otp-target" key={target.suffix}>
        <div><strong>Account ending {target.suffix}</strong><small>{challengeLabel(target)}</small></div>
        <button className="button button-primary" type="button" disabled={!target.available || target.challengeStatus !== "ACTIVE" || Boolean(busySuffix)} onClick={() => void reveal(target.suffix)}>
          {busySuffix === target.suffix ? <><span className="spinner" /> Reading...</> : "Reveal active code"}
        </button>
      </div>)}
    </div>}
    {revealed && <div className="qa-otp-issued" role="status" aria-live="polite">
      <span className="panel-kicker">ACTIVE APP REQUEST - ACCOUNT ENDING {revealed.suffix}</span>
      <output className="qa-otp-code" aria-label="Temporary sign-in code">{revealed.code}</output>
      <p>Use it now. It expires at {new Date(revealed.expiresAt).toLocaleTimeString()}. Leaving this section clears it from the page.</p>
    </div>}
  </section>;
}
