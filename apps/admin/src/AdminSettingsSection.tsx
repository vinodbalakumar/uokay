import { FormEvent, useEffect, useState } from "react";
import { AdminApiError, changeAdminPassword, getAdminCallRouting, type AdminCallRoutingStatus } from "./api";

type PasswordField = "current" | "next" | "confirm";

export function AdminSettingsSection({ token, role, onPasswordChanged, onSignOut }: { token: string; role: string | undefined; onPasswordChanged: () => void; onSignOut: () => void }) {
  const [passwords, setPasswords] = useState({ current: "", next: "", confirm: "" });
  const [visible, setVisible] = useState<Record<PasswordField, boolean>>({ current: false, next: false, confirm: false });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  function clearFields() {
    setPasswords({ current: "", next: "", confirm: "" });
    setVisible({ current: false, next: false, confirm: false });
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      await changeAdminPassword({ currentPassword: passwords.current, newPassword: passwords.next, confirmPassword: passwords.confirm }, token);
      clearFields();
      onPasswordChanged();
    } catch (reason) {
      setError(reason instanceof AdminApiError ? reason.message : "The password could not be changed. Please try again.");
      clearFields();
      if (reason instanceof AdminApiError && reason.status === 401) onSignOut();
    } finally {
      setBusy(false);
    }
  }

  function field(name: PasswordField, label: string, autocomplete: "current-password" | "new-password", value: string, update: (value: string) => void) {
    const id = `admin-password-${name}`;
    const shown = visible[name];
    return <div className="admin-password-field">
      <label htmlFor={id}>{label}</label>
      <div className="admin-password-input-wrap">
        <input id={id} name={name === "current" ? "current-password" : name === "next" ? "new-password" : "confirm-password"} type={shown ? "text" : "password"} autoComplete={autocomplete} minLength={name === "current" ? 1 : 16} maxLength={256} required value={value} onChange={(event) => update(event.target.value)} />
        <button className="button button-quiet admin-password-toggle" type="button" aria-label={`${shown ? "Hide" : "Show"} ${label.toLowerCase()}`} aria-pressed={shown} onClick={() => setVisible((state) => ({ ...state, [name]: !state[name] }))}>{shown ? "Hide" : "Show"}</button>
      </div>
    </div>;
  }

  return <><section className="panel data-panel admin-settings-panel">
    <div className="panel-heading"><div><span className="panel-kicker">ACCOUNT SECURITY</span><h2>Change password</h2><p>Enter your current password and choose a new password with at least 16 characters. You will need to sign in again after it changes.</p></div></div>
    {error ? <div className="notice notice-error" role="alert"><span className="notice-icon" aria-hidden="true">!</span><div><strong>Password not changed</strong><p>{error}</p></div></div> : null}
    <form className="admin-password-form" onSubmit={(event) => void submit(event)}>
      {field("current", "Current password", "current-password", passwords.current, (current) => setPasswords((state) => ({ ...state, current })))}
      {field("next", "New password", "new-password", passwords.next, (next) => setPasswords((state) => ({ ...state, next })))}
      {field("confirm", "Confirm new password", "new-password", passwords.confirm, (confirm) => setPasswords((state) => ({ ...state, confirm })))}
      <p className="admin-password-hint">Passwords must be 16–256 characters. Your password is sent only to the authenticated API and is never saved in this browser.</p>
      <button className="button button-primary" type="submit" disabled={busy}>{busy ? <><span className="spinner" /> Changing password…</> : "Change password"}</button>
    </form>
  </section>{role === "ADMIN" ? <CallRoutingStatus token={token} /> : null}</>;
}

function CallRoutingStatus({ token }: { token: string }) {
  const [status, setStatus] = useState<AdminCallRoutingStatus | null>(null);
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    let active = true;
    setStatus(null); setError("");
    void getAdminCallRouting(token).then(result => { if (active) setStatus(result); }).catch(reason => { if (active) setError(reason instanceof AdminApiError ? reason.message : "Could not read routing status."); });
    return () => { active = false; };
  }, [token, revision]);
  return <section className="panel data-panel admin-settings-panel">
    <div className="panel-heading"><div><span className="panel-kicker">MEDIA</span><h2>Call routing</h2><p>One-to-one audio and video calls. Group Live Rooms use LiveKit.</p></div><button className="button button-quiet" onClick={() => setRevision(value => value + 1)}>Refresh</button></div>
    {error ? <p role="alert">{error}</p> : !status ? <p role="status">Checking call routing…</p> : <>
      <p><strong>Preferred route: LiveKit</strong> · {status.liveKitScope === "CONFIGURED" ? "Configured (device test required)" : status.liveKitScope === "QA_PAIR_ONLY" ? "Restricted to QA pair" : "Media not configured"}</p>
      <label htmlFor="route-mode">New one-to-one calls</label>
      <select id="route-mode" value={status.selectedRoute} disabled><option value="LIVEKIT">LiveKit</option><option value="P2P" disabled>Peer-to-peer (not ready)</option></select>
      <p>{status.p2pUnavailableReason} Routing changes are disabled; existing calls are unaffected.</p>
    </>}
  </section>;
}
