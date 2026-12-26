import { FormEvent, useEffect, useRef, useState } from "react";
import { AdminApiError, canCreateAdminAccounts, createAdminAccount, type CreateAdminAccountInput, changeAdminPassword, getAdminCallRouting, setAdminCallRouting, type AdminCallRoutingStatus, getAdminCallRecording, turnOffAdminCallRecording, type AdminCallRecordingStatus, getAdminLiveListeningReadiness, type AdminLiveListeningReadiness } from "./api";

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
  </section>{role === "ADMIN" ? <><CallRoutingStatus token={token} /><CallRecordingStatus token={token} /><LiveListeningStatus token={token} /><AdminAccountCreation token={token} /></> : null}</>;
}

function LiveListeningStatus({ token }: { token: string }) {
  const [status,setStatus]=useState<AdminLiveListeningReadiness|null>(null);
  const [error,setError]=useState(false);
  useEffect(()=>{
    let alive=true;
    setStatus(null);setError(false);
    void getAdminLiveListeningReadiness(token).then(value=>{if(alive)setStatus(value);}).catch(()=>{if(alive)setError(true);});
    return ()=>{alive=false;};
  },[token]);
  return <LiveListeningReadinessPanel status={status} error={error}/>;
}

export function LiveListeningReadinessPanel({status,error}:{status:AdminLiveListeningReadiness|null;error:boolean}) {
  return <section className="panel data-panel admin-settings-panel" aria-label="Listen-only safety audit">
    <div className="panel-heading"><div><span className="panel-kicker">SAFETY AND PRIVACY</span><h2>Listen-only call audit</h2><p>Separate from ordinary call records and conversation recording.</p></div><span className="record-count">Unavailable</span></div>
    <div className="notice" role="status"><span className="notice-icon" aria-hidden="true">i</span><div><strong>No audio access</strong><p>{error?"Readiness could not be confirmed. Listening remains unavailable.":status?"Consent lifecycle is prepared. Audio access remains disabled until provider restrictions, visible indicators and immediate disconnection are verified.":"Checking readiness. Listening remains unavailable."}</p></div></div>
    <dl className="admin-settings-summary">
      <div><dt>Case scope</dt><dd>Active one-to-one safety report only, assigned administrator</dd></div>
      <div><dt>Participant consent</dt><dd>Both people must independently agree to this specific call{status?` within ${status.consentWindowSeconds} seconds`:""}</dd></div>
      <div><dt>Participant visibility</dt><dd>Visible active review indicator for both people; withdrawal must immediately disconnect the reviewer</dd></div>
      <div><dt>Media restrictions</dt><dd>Audio only; no administrator microphone, camera, video, screen, messaging or recording</dd></div>
    </dl>
    <p>Call timestamps and lifecycle records remain available in Calls. Recorded administrative decisions remain in Audit log. No live review requests can be submitted from this console.</p>
  </section>;
}

function CallRecordingStatus({ token }: { token: string }) {
  const [status, setStatus] = useState<AdminCallRecordingStatus | null>(null);
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  const [stopping, setStopping] = useState(false);
  const [notice, setNotice] = useState("");
  async function ensureOff() {
    setStopping(true); setNotice("");
    try {
      const result = await turnOffAdminCallRecording(token);
      setNotice(result.stopConfirmed ? "Recording is disabled; provider stop confirmed." : result.stopPending ? `Recording policy is off. ${result.stopPending} stop request(s) remain unconfirmed.` : "Recording policy is off. No tracked stop requests; provider stop has not been verified.");
    } catch { setNotice("Recording disable could not be confirmed."); }
    finally { setStopping(false); }
  }
  useEffect(() => {
    let current = true;
    setStatus(null); setError("");
    void getAdminCallRecording(token).then(result => { if (current) setStatus(result); })
      .catch(() => { if (current) setError("Recording status unavailable."); });
    return () => { current = false; };
  }, [token, revision]);
  return <section className="panel data-panel admin-settings-panel">
    <div className="panel-heading"><div><span className="panel-kicker">MEDIA SAFETY</span><h2>QA call audio recording</h2><p>Optional audio-only test recording requires affirmative consent from both current call participants.</p></div><button className="button button-quiet" onClick={() => setRevision(value => value + 1)}>Refresh</button></div>
    {error ? <p role="alert">{error}</p> : !status ? <p role="status">Checking recording status…</p> : <>
      <label><input type="checkbox" role="switch" checked={status.enabled} disabled aria-label="QA call audio recording" /> {status.enabled ? "On" : "Off"}</label>
      <p role="status">{status.reason}</p>
      <p>Playback: {status.playbackAvailable ? "Available" : "Unavailable"}. No video or screen recording; no live listening.</p>
      <button type="button" className="button button-quiet" disabled={stopping} onClick={() => void ensureOff()}>{stopping ? "Checking stop requests…" : "Ensure recording is off"}</button>
      {notice ? <p role="status">{notice}</p> : null}
    </>}
  </section>;
}

function CallRoutingStatus({ token }: { token: string }) {
  const [status, setStatus] = useState<AdminCallRoutingStatus | null>(null);
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  const [savingRoute, setSavingRoute] = useState(false);
  const [routeError, setRouteError] = useState("");
  useEffect(() => {
    let active = true;
    setStatus(null); setError("");
    void getAdminCallRouting(token).then(result => { if (active) setStatus(result); }).catch(reason => { if (active) setError(reason instanceof AdminApiError ? reason.message : "Could not read routing status."); });
    return () => { active = false; };
  }, [token, revision]);
  return <section className="panel data-panel admin-settings-panel">
    <div className="panel-heading"><div><span className="panel-kicker">MEDIA</span><h2>Call routing</h2><p>One-to-one audio and video calls. Group Live Rooms use LiveKit.</p></div><button className="button button-quiet" onClick={() => setRevision(value => value + 1)}>Refresh</button></div>
    {error ? <p role="alert">{error}</p> : !status ? <p role="status">Checking call routing…</p> : <>
      <p><strong>Preferred route: {status.selectedRoute === "P2P" ? "Peer-to-peer" : "LiveKit"}</strong> · {status.liveKitScope === "CONFIGURED" ? "Configured (device test required)" : status.liveKitScope === "QA_PAIR_ONLY" ? "Restricted to QA pair" : "Media not configured"}</p>
      <label htmlFor="route-mode">New one-to-one calls</label>
      <select id="route-mode" value={status.selectedRoute} disabled={!status.canChangeRoute || savingRoute} onChange={event => {
        const route = event.target.value === "P2P" ? "P2P" : "LIVEKIT";
        setSavingRoute(true); setRouteError("");
        void setAdminCallRouting(token, route).then(setStatus).catch(reason => setRouteError(reason instanceof AdminApiError ? reason.message : "Could not update call routing.")).finally(() => setSavingRoute(false));
      }}><option value="LIVEKIT">LiveKit</option><option value="P2P" disabled={!status.p2pReady}>Peer-to-peer{status.p2pReady ? "" : " (not ready)"}</option></select>
      {routeError ? <p role="alert">{routeError}</p> : null}
      {!status.p2pReady ? <p>{status.p2pUnavailableReason}</p> : null}
      <p>Routing changes apply only to new one-to-one calls; existing calls and group/live radio are unaffected.</p>
    </>}
  </section>;
}

function AdminAccountCreation({token}:{token:string}) {
  const [allowed,setAllowed]=useState(false);
  const empty=():CreateAdminAccountInput=>({email:"",displayName:"",role:"SUPPORT",currentPassword:"",newPassword:"",confirmPassword:""});
  const [input,setInput]=useState(empty);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");
  const [reviewing,setReviewing]=useState(false);
  const submitLock=useRef(false);
  const roleCopy = {SUPPORT:"Member and public support read access.", MODERATOR:"Member access and safety review, no finance or team administration.", ADMIN:"Full platform administration; assign only to a trusted operator."};
  useEffect(()=>{let active=true;setAllowed(false);void canCreateAdminAccounts(token).then(value=>{if(active)setAllowed(value);}).catch(()=>{});return()=>{active=false;};},[token]);
  if(!allowed)return null;
  async function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault(); if(busy || submitLock.current || !allowed)return;
    setError("");setNotice("");
    if (!reviewing) {
      if (input.newPassword !== input.confirmPassword) { setError("The new passwords do not match."); return; }
      setReviewing(true); return;
    }
    submitLock.current=true;setBusy(true);
    try{await createAdminAccount(token,input);setNotice("Administrator created.");setInput(empty());setReviewing(false);}
    catch(reason){setReviewing(false);setError(reason instanceof AdminApiError?reason.message:"Could not create administrator.");setInput(old=>({...old,currentPassword:"",newPassword:"",confirmPassword:""}));}
    finally{submitLock.current=false;setBusy(false);}
  }
  const fields=[["displayName","Display name","text"],["email","Email","email"],["currentPassword","Your current password","password"],["newPassword","New account password","password"],["confirmPassword","Confirm new account password","password"]] as const;
  return <section className="panel data-panel admin-settings-panel">
    <div className="panel-heading"><div><span className="panel-kicker">TEAM ACCESS</span><h2>Create administrator</h2><p>Choose the minimum necessary role. Confirm with your current password.</p></div></div>
    {error?<p role="alert">{error}</p>:null}{notice?<p role="status">{notice}</p>:null}
    <form className="admin-password-form" onSubmit={event=>void submit(event)}>
      {fields.map(([key,label,type])=><div key={key} className="admin-password-field"><label htmlFor={"admin-create-"+key}>{label}</label><input id={"admin-create-"+key} type={type} required disabled={reviewing||busy} autoComplete={key==="currentPassword"?"current-password":type==="password"?"new-password":key==="email"?"email":"name"} minLength={key==="newPassword"||key==="confirmPassword"?16:undefined} maxLength={key==="displayName"?100:key==="email"?254:256} value={input[key]} onChange={e=>setInput(old=>({...old,[key]:e.target.value}))}/></div>)}
      <label htmlFor="admin-create-role">Role</label><select id="admin-create-role" disabled={reviewing||busy} value={input.role} onChange={e=>setInput(old=>({...old,role:e.target.value as CreateAdminAccountInput["role"]}))}><option value="SUPPORT">Support</option><option value="MODERATOR">Moderator</option><option value="ADMIN">Administrator</option></select>
      <p className="admin-password-hint">{roleCopy[input.role]}</p>
      {reviewing?<div className="access-confirmation" role="region" aria-label="Review administrator creation"><div><span className="panel-kicker">REVIEW TEAM ACCESS</span><h3>Create {input.role.toLowerCase()} account?</h3><p><strong>{input.displayName}</strong> · {input.email}</p><p>{roleCopy[input.role]} This action is audited and requires your current password.</p></div><div className="row-actions"><button className="button button-quiet" type="button" disabled={busy} onClick={()=>{setReviewing(false);setInput(old=>({...old,currentPassword:""}));}}>Cancel review</button><button className="button button-primary" disabled={busy} type="submit">{busy?"Creating…":"Confirm creation"}</button></div></div>:<button className="button button-primary" disabled={busy} type="submit">Review administrator</button>}
    </form>
  </section>;
}
