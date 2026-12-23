import { FormEvent, useEffect, useState } from "react";
import { AdminApiError, createAdminReleaseNote, getAdminReleaseNotes, setAdminReleaseNotePublished, type AdminReleaseNote } from "./api";
import { Icon } from "./Icon";

type Platform = AdminReleaseNote["platform"];
type Channel = AdminReleaseNote["channel"];

function splitLines(value: string): string[] {
  return value.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
}

function friendlyMessage(error: unknown, fallback: string): string {
  if (error instanceof AdminApiError && error.status === 401) return "Your administrator session has expired. Sign in again.";
  if (error instanceof AdminApiError && error.status === 403) return "Your administrator role cannot manage release notes.";
  if (error instanceof AdminApiError) return error.message;
  return fallback;
}

function formatDate(value: string | null): string {
  if (!value) return "Not published";
  const date = new Date(value);
  return Number.isNaN(date.valueOf()) ? "Date unavailable" : new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(date);
}

export function ReleaseNotesSection({ token, onSignOut }: { token: string; onSignOut: () => void }) {
  const [items, setItems] = useState<AdminReleaseNote[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [platform, setPlatform] = useState<Platform>("IOS");
  const [channel, setChannel] = useState<Channel>("PRIVATE_QA");
  const [appVersion, setAppVersion] = useState("");
  const [buildId, setBuildId] = useState("");
  const [releasedAt, setReleasedAt] = useState("");
  const [fixes, setFixes] = useState("");
  const [improvements, setImprovements] = useState("");
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError("");
    getAdminReleaseNotes(token)
      .then((notes) => { if (alive) setItems(notes); })
      .catch((reason: unknown) => {
        if (!alive) return;
        setError(friendlyMessage(reason, "Release notes could not be loaded."));
        if (reason instanceof AdminApiError && [401, 403].includes(reason.status)) onSignOut();
      })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [onSignOut, revision, token]);

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setNotice("");
    const fixesList = splitLines(fixes);
    const improvementsList = splitLines(improvements);
    if (!releasedAt || fixesList.length + improvementsList.length === 0) {
      setError("Add a release timestamp and at least one fix or improvement.");
      return;
    }
    const instant = new Date(releasedAt);
    if (!Number.isFinite(instant.valueOf())) {
      setError("Enter a valid release date and time.");
      return;
    }
    setSaving(true);
    try {
      await createAdminReleaseNote(token, {
        platform,
        appVersion: appVersion.trim(),
        buildId: buildId.trim(),
        channel,
        releasedAt: instant.toISOString(),
        fixes: fixesList,
        improvements: improvementsList,
      });
      setNotice("Release note saved. Public notes remain hidden until explicitly published.");
      setAppVersion(""); setBuildId(""); setReleasedAt(""); setFixes(""); setImprovements("");
      setRevision((value) => value + 1);
    } catch (reason) {
      setError(friendlyMessage(reason, "The release note could not be saved."));
      if (reason instanceof AdminApiError && [401, 403].includes(reason.status)) onSignOut();
    } finally {
      setSaving(false);
    }
  }

  async function changePublication(note: AdminReleaseNote) {
    if (note.channel !== "PUBLIC") return;
    const publish = note.publishedAt === null;
    const action = publish ? "publish" : "unpublish";
    if (!window.confirm(`Are you sure you want to ${action} the ${note.platform} ${note.appVersion} release note?`)) return;
    setBusyId(note.id); setError(""); setNotice("");
    try {
      await setAdminReleaseNotePublished(token, note.id, publish);
      setNotice(`Release note ${publish ? "published" : "unpublished"}.`);
      setRevision((value) => value + 1);
    } catch (reason) {
      setError(friendlyMessage(reason, `The release note could not be ${action}ed.`));
      if (reason instanceof AdminApiError && [401, 403].includes(reason.status)) onSignOut();
    } finally {
      setBusyId("");
    }
  }

  return <div className="release-notes-page">
    <section className="panel release-editor-panel">
      <div className="panel-heading release-heading">
        <div><span className="panel-kicker">CONTENT OPERATIONS</span><h2>Create a release note</h2><p>Save a private QA entry or create a public entry for deliberate publication.</p></div>
        <span className="release-lock"><Icon name="lock" size={16} /> Admin only</span>
      </div>
      {error ? <div className="notice notice-error" role="alert"><span className="notice-icon">!</span><div><strong>Could not complete action</strong><p>{error}</p></div></div> : null}
      {notice ? <div className="notice release-success" role="status"><span className="notice-icon">✓</span><div><strong>Saved</strong><p>{notice}</p></div></div> : null}
      <form className="release-editor-form" onSubmit={(event) => void create(event)}>
        <div className="release-form-grid">
          <label>Platform<select value={platform} onChange={(event) => setPlatform(event.target.value as Platform)}><option value="IOS">iOS</option><option value="ANDROID">Android</option></select></label>
          <label>Channel<select value={channel} onChange={(event) => setChannel(event.target.value as Channel)}><option value="PRIVATE_QA">Private QA</option><option value="PUBLIC">Public</option></select></label>
          <label>App version<input value={appVersion} onChange={(event) => setAppVersion(event.target.value)} maxLength={64} pattern="[0-9A-Za-z][0-9A-Za-z.+_-]{0,63}" placeholder="e.g. 1.2.0" required /></label>
          <label>Build identity<input value={buildId} onChange={(event) => setBuildId(event.target.value)} maxLength={64} pattern="[0-9A-Za-z][0-9A-Za-z.+_-]{0,63}" placeholder="Versioned build identifier" required /></label>
          <label>Release timestamp<input type="datetime-local" value={releasedAt} onChange={(event) => setReleasedAt(event.target.value)} required /></label>
        </div>
        <div className="release-form-grid release-form-grid-copy">
          <label>Fixes <span>One item per line</span><textarea value={fixes} onChange={(event) => setFixes(event.target.value)} maxLength={15000} rows={4} /></label>
          <label>Improvements <span>One item per line</span><textarea value={improvements} onChange={(event) => setImprovements(event.target.value)} maxLength={15000} rows={4} /></label>
        </div>
        <div className="release-form-footer"><p><strong>Public publishing is a separate action.</strong> Verify the build and release timestamp before publishing. The API records an audit event.</p><button className="button button-primary" type="submit" disabled={saving}>{saving ? "Saving…" : "Save release note"}</button></div>
      </form>
    </section>

    <section className="panel release-list-panel">
      <div className="panel-heading"><div><span className="panel-kicker">VERSION HISTORY</span><h2>Release notes</h2><p>Server records with publication status and platform.</p></div><button className="button button-quiet" type="button" onClick={() => setRevision((value) => value + 1)} aria-label="Refresh release notes"><Icon name="refresh" size={16} /><span>Refresh</span></button></div>
      {loading ? <div className="loading-large"><span className="spinner spinner-dark" /> Loading release notes…</div> : error ? <div className="empty-state"><div className="empty-icon"><Icon name="release-notes" /></div><strong>Release history unavailable</strong><p>{error}</p></div> : items.length === 0 ? <div className="empty-state"><div className="empty-icon"><Icon name="release-notes" /></div><strong>No release notes yet</strong><p>Saved entries will appear here after the API confirms them.</p></div> : <div className="release-note-list">{items.map((note) => <article className="release-note-card" key={note.id}>
        <div className="release-note-top"><div><span className={`release-platform release-platform-${note.platform.toLowerCase()}`}>{note.platform === "IOS" ? "iOS" : "Android"}</span><h3>{note.appVersion} <span>·</span> {note.buildId}</h3></div><span className={`release-channel ${note.channel === "PUBLIC" ? "is-public" : "is-private"}`}>{note.channel === "PUBLIC" ? "Public channel" : "Private QA"}</span></div>
        <div className="release-note-dates"><span><strong>Release</strong> {formatDate(note.releasedAt)}</span><span><strong>Published</strong> {formatDate(note.publishedAt)}</span></div>
        {note.fixes.length ? <div className="release-note-list-copy"><strong>Fixes</strong><ul>{note.fixes.map((item, index) => <li key={`fix-${index}`}>{item}</li>)}</ul></div> : null}
        {note.improvements.length ? <div className="release-note-list-copy"><strong>Improvements</strong><ul>{note.improvements.map((item, index) => <li key={`improvement-${index}`}>{item}</li>)}</ul></div> : null}
        <div className="release-note-actions">{note.channel === "PUBLIC" ? <button className={note.publishedAt ? "button button-quiet" : "button button-primary"} type="button" disabled={Boolean(busyId)} onClick={() => void changePublication(note)}>{busyId === note.id ? "Updating…" : note.publishedAt ? "Unpublish" : "Publish"}</button> : <span className="release-private-note"><Icon name="lock" size={14} /> Private QA notes cannot be published</span>}</div>
      </article>)}</div>}
    </section>
  </div>;
}
