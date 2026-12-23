import { FormEvent, Fragment, useEffect, useMemo, useState } from "react";
import { AdminApiError, getAdminResource, getAdminUserDetails, getSpinClaims, getSpinRewardConfig, reviewCreatorApplication, reviewSafetyReport, signIn, updateAdminUserAccess, updatePublicRequestStatus, updateSpinRewardConfig, type AdminMemberFilters, type AdminSafetyReportStatus, type AdminSession, type ApiPayload, type PublicSupportStatus, type SpinClaim, type SpinClaimsPage, type SpinRewardConfig, type SpinRewardOption } from "./api";
import { canViewAdminSection, type AdminSectionId } from "./access";
import { getOverviewMetricCards } from "./overview-metrics";
import { QaOtpAdminSection } from "./QaOtpAdminSection";
import { AdminSettingsSection } from "./AdminSettingsSection";

type SectionId = AdminSectionId;
type Section = { id: SectionId; label: string; icon: string; endpoint?: string; description: string };

const sections: Section[] = [
  { id: "overview", label: "Overview", icon: "◫", endpoint: "/admin/overview", description: "A live view of UOkay operations." },
  { id: "users", label: "Members", icon: "◎", endpoint: "/admin/users", description: "Account access and member safety." },
  { id: "creators", label: "Creators", icon: "✳", endpoint: "/admin/creators", description: "Review local host applications. Identity verification is not available here." },
  { id: "reports", label: "Trust & safety", icon: "◇", endpoint: "/admin/reports", description: "Review reports and moderation actions." },
  { id: "calls", label: "Calls", icon: "⌁", endpoint: "/admin/calls", description: "Call activity and service health." },
  { id: "rooms", label: "Live rooms", icon: "◉", endpoint: "/admin/rooms", description: "Rooms, hosts, and participant reports." },
  { id: "finance", label: "Demo ledger", icon: "◈", endpoint: "/admin/finance", description: "Simulated UCoins ledger activity. No money or payouts." },
  { id: "spin", label: "Spin & Win", icon: "◌", endpoint: "/admin/spin/config", description: "Manage local demo rewards and review claim activity." },
  { id: "audit", label: "Audit log", icon: "▤", endpoint: "/admin/audit-logs", description: "Review recorded administrator decisions." },
  { id: "contact", label: "Contact inquiries", icon: "✉", endpoint: "/admin/contact-inquiries", description: "Manage messages sent from the public UOkay website." },
  { id: "deletions", label: "Account deletion", icon: "⌫", endpoint: "/admin/account-deletion-requests", description: "Review public account deletion requests and verify identity before action." },
  { id: "qa-codes", label: "QA sign-in codes", icon: "⌁", description: "Issue short-lived codes for approved development QA accounts." },
  { id: "settings", label: "Settings", icon: "⚙", description: "Manage your administrator account security." },
];

function unwrapRows(payload: ApiPayload): Record<string, unknown>[] {
  if (Array.isArray(payload)) return payload.filter(isRecord);
  for (const key of ["items", "rows", "results"]) {
    const value = payload[key];
    if (Array.isArray(value)) return value.filter(isRecord);
  }
  return [];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function displayValue(value: unknown, key: string): string {
  if (value === null || value === undefined || value === "") return "—";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (typeof value === "number") return new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 }).format(value);
  if (typeof value === "object") return "Details";
  return String(value);
}

function friendlyError(error: unknown): { message: string; unavailable: boolean } {
  if (!(error instanceof AdminApiError)) return { message: "Something went wrong. Please try again.", unavailable: false };
  if (error.status === 0) return { message: error.message, unavailable: true };
  if (error.status === 401 || error.status === 403) return { message: "Your admin session has expired or lacks permission. Sign in again or contact an administrator.", unavailable: false };
  if (error.status === 404) return { message: "This admin endpoint is not available in the current API yet.", unavailable: true };
  return { message: error.message, unavailable: false };
}

function Brand({ compact = false }: { compact?: boolean }) {
  return <div className={`brand ${compact ? "brand-compact" : ""}`}>
    <span className="brand-mark" aria-hidden="true"><span /><span /><span /></span>
    {!compact && <span className="brand-word">UOkay<span>Console</span></span>}
  </div>;
}

function Login({ onSignedIn, notice }: { onSignedIn: (session: AdminSession) => void; notice?: string }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      onSignedIn(await signIn(email.trim(), password));
    } catch (reason) {
      setError(reason instanceof AdminApiError && reason.status === 401 ? "Email or password was not accepted." : friendlyError(reason).message);
    } finally {
      setBusy(false);
    }
  }

  return <main className="login-page">
    <section className="login-art" aria-label="UOkay Console introduction">
      <Brand />
      <div className="login-story">
        <span className="eyebrow light">TRUST · CARE · CONNECTION</span>
        <h1>Make every<br />conversation<br /><em>feel safe.</em></h1>
        <p>Tools for the people who keep UOkay thoughtful, welcoming, and human.</p>
      </div>
      <div className="art-orbit orbit-one" /><div className="art-orbit orbit-two" />
      <div className="login-art-footer"><span>UOkay · Let's Talk.</span><span>Admin access · 18+</span></div>
    </section>
    <section className="login-panel">
      <div className="login-panel-inner">
        <div className="mobile-brand"><Brand /></div>
        <span className="eyebrow">SECURE ADMIN ACCESS</span>
        <h2>Welcome back</h2>
        <p className="login-intro">Sign in with your UOkay administrator account.</p>
        {notice ? <div className="notice" role="status"><span className="notice-icon" aria-hidden="true">✓</span><div><strong>Password changed</strong><p>{notice}</p></div></div> : null}
        <form onSubmit={submit} className="login-form">
          <label htmlFor="admin-email">Work email</label>
          <input id="admin-email" type="email" autoComplete="username" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@uokay.com" required />
          <label htmlFor="admin-password">Password</label>
          <input id="admin-password" type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} placeholder="Enter your password" required />
          {error && <div className="inline-error" role="alert"><span aria-hidden="true">!</span>{error}</div>}
          <button className="button button-primary login-submit" type="submit" disabled={busy}>
            {busy ? <><span className="spinner" /> Signing in…</> : <>Continue <span aria-hidden="true">↗</span></>}
          </button>
        </form>
        <div className="login-security"><span className="shield-icon">✓</span><span>Access is restricted to authorized UOkay administrators.</span></div>
        <div className="login-footnote">No local or demo sign-in is enabled. Admin authentication must be provided by the API.</div>
      </div>
    </section>
  </main>;
}

function AdminApp({ session, onSignOut, onPasswordChanged }: { session: AdminSession; onSignOut: () => void; onPasswordChanged: () => void }) {
  const [active, setActive] = useState<SectionId>("overview");
  const [page, setPage] = useState(1);
  const [payload, setPayload] = useState<ApiPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [refreshRevision, setRefreshRevision] = useState(0);
  const [memberFilters, setMemberFilters] = useState<AdminMemberFilters>({});
  const role = session.admin?.role;
  const visibleSections = sections.filter((section) => canViewAdminSection(role, section.id, session.admin?.canIssueQaOtpCodes));
  const activeSection = visibleSections.find((section) => section.id === active) ?? visibleSections[0] ?? sections[0]!;
  const visibleIds = new Set(visibleSections.map((section) => section.id));
  const rows = useMemo(() => payload ? unwrapRows(payload) : [], [payload]);
  const record = !Array.isArray(payload) && payload ? payload : {};
  const resourcePage = active === "overview" || active === "spin" ? undefined : page;

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError("");
    setPayload(null);
    const loadResource = active === "spin"
      ? getSpinRewardConfig(session.accessToken).then((config) => config as unknown as ApiPayload)
      : active === "qa-codes"
        ? Promise.resolve({ items: [] } as ApiPayload)
        : active === "settings"
          ? Promise.resolve({} as ApiPayload)
      : getAdminResource(activeSection.endpoint!, session.accessToken, resourcePage, active === "users" ? memberFilters : undefined);
    loadResource
      .then((data) => { if (alive) setPayload(data); })
      .catch((reason: unknown) => {
        if (!alive) return;
        const result = friendlyError(reason);
        setError(result.message);
        if (reason instanceof AdminApiError && [401, 403].includes(reason.status)) onSignOut();
      })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [active, activeSection.endpoint, memberFilters, onSignOut, refreshRevision, resourcePage, session.accessToken]);

  const initials = (session.admin?.displayName ?? session.admin?.email ?? "Admin").slice(0, 1).toUpperCase();
  const stats = isRecord(record.metrics) ? record.metrics : isRecord(record.stats) ? record.stats : isRecord(record.summary) ? record.summary : {};

  return <div className="console-layout">
    <aside className="sidebar">
      <div className="sidebar-brand"><Brand /></div>
      <div className="workspace-picker"><span className="workspace-avatar">U</span><span className="workspace-copy"><strong>UOkay India</strong><small>Workspace</small></span><span className="chevron">⌄</span></div>
      <div className="nav-label">WORKSPACE</div>
      <nav aria-label="Admin sections" className="side-nav">
        {visibleSections.map((section, index) => <button key={section.id} onClick={() => { setPage(1); setActive(section.id); }} className={`nav-item ${active === section.id ? "active" : ""} ${section.id === "reports" ? "nav-separated" : ""}`} aria-current={active === section.id ? "page" : undefined}>
          <span className="nav-icon" aria-hidden="true">{section.icon}</span><span>{section.label}</span>
        </button>)}
      </nav>
      <div className="sidebar-bottom"><div className="system-status"><span className="status-dot status-dot-muted" /><span>Admin API status</span><small>Unverified</small></div>{visibleIds.has("reports") ? <button className="help-link" type="button" onClick={() => setActive("reports")}><span>?</span> Safety & support</button> : null}<div className="sidebar-caption">UOkay Console <span>v0.1</span></div></div>
    </aside>

    <main className="console-main">
      <header className="topbar">
        <div className="breadcrumbs"><span>Workspace</span><span className="crumb-sep">/</span><strong>{activeSection.label}</strong></div>
        <div className="topbar-actions"><span className="environment-tag"><span />Local environment</span><div className="profile-menu"><span className="user-avatar">{initials}</span><span className="profile-copy"><strong>{session.admin?.displayName ?? session.admin?.email ?? "Administrator"}</strong><small>{session.admin?.role ?? "Admin"}</small></span><button className="logout-button" onClick={onSignOut}>Sign out</button></div></div>
      </header>
      <div className="page-content">
        <div className="page-heading"><div><span className="eyebrow">UOKAY OPERATIONS</span><h1>{activeSection.label}</h1><p>{activeSection.description}</p></div><button className="button button-quiet" onClick={() => setRefreshRevision((value) => value + 1)} aria-label="Refresh section">↻ <span>Refresh</span></button></div>
        {active === "overview" ? <Overview stats={stats} loading={loading} error={error} rows={rows} visibleIds={visibleIds} onNavigate={(id) => { if (!visibleIds.has(id)) return; setPage(1); setActive(id); }} /> : active === "spin" ? <SpinAdminSection config={loading || error ? null : record as unknown as SpinRewardConfig} configLoading={loading} configError={error} token={session.accessToken} page={page} refreshRevision={refreshRevision} onPage={setPage} onRefresh={() => setRefreshRevision((value) => value + 1)} onSignOut={onSignOut} /> : active === "qa-codes" ? <QaOtpAdminSection token={session.accessToken} onSignOut={onSignOut} /> : active === "settings" ? <AdminSettingsSection token={session.accessToken} onPasswordChanged={onPasswordChanged} onSignOut={onSignOut} /> : <DataSection section={activeSection} loading={loading} error={error} rows={rows} page={Number(record.page ?? page)} pageSize={Number(record.pageSize ?? 20)} total={Number(record.total ?? rows.length)} totals={isRecord(record.totals) ? record.totals : {}} onPage={setPage} token={session.accessToken} canReview={session.admin?.role === "ADMIN" || session.admin?.role === "MODERATOR"} canManageSupport={session.admin?.role === "ADMIN" || session.admin?.role === "SUPPORT"} memberFilters={memberFilters} onMemberFilters={(filters) => { setPage(1); setMemberFilters(filters); }} onRefresh={() => setRefreshRevision((value) => value + 1)} />}
        <footer className="page-footer"><span>UOkay · Let's Talk.</span><span>Data shown here comes from the secured admin API. Empty or unavailable data is never filled with sample values.</span></footer>
      </div>
    </main>
  </div>;
}

function Overview({ stats, loading, error, rows, visibleIds, onNavigate }: { stats: Record<string, unknown>; loading: boolean; error: string; rows: Record<string, unknown>[]; visibleIds: Set<SectionId>; onNavigate: (id: SectionId) => void }) {
  const cards = getOverviewMetricCards(stats);
  return <div className="overview-content">
    <div className="stats-grid">
      {cards.map((card, index) => <div className="stat-card" key={card.key}>
        <div className="stat-top"><span>{card.label}</span><span className={`stat-mark stat-mark-${index + 1}`}>{card.icon}</span></div>
        <div className="stat-value">{loading ? <span className="skeleton skeleton-value" /> : displayValue(card.value, card.label)}</div>
        <div className="stat-note">{error ? "Unavailable" : loading ? "Loading" : card.value === undefined || card.value === null ? "No API data available" : "Current API value"}</div>
      </div>)}
    </div>
    {error && <div className="notice notice-error" role="status"><span className="notice-icon">!</span><div><strong>Live data unavailable</strong><p>{error}</p></div></div>}
    <div className="content-grid">
      <section className="panel panel-wide"><div className="panel-heading"><div><span className="panel-kicker">ACTIVITY</span><h2>Recent activity</h2><p>Recent operational events from the API.</p></div>{visibleIds.has("calls") ? <button className="text-button" onClick={() => onNavigate("calls")}>View calls <span>→</span></button> : null}</div>
        {loading ? <div className="loading-row"><span className="spinner spinner-dark" /> Loading activity…</div> : rows.length ? <DataTable rows={rows.slice(0, 5)} /> : <EmptyState title="Activity feed not available" detail={error ? "Recent activity cannot load because the admin API is unavailable." : "The current overview API returns live counts only; an event feed is not implemented yet."} icon="◌" />}
      </section>
      {visibleIds.has("reports") ? <section className="panel panel-side"><div className="panel-heading"><div><span className="panel-kicker">TRUST & SAFETY</span><h2>Review queue</h2><p>Reports requiring attention.</p></div><span className="queue-icon">◇</span></div>
        <div className="safety-callout"><div className="safety-symbol">✓</div><div><strong>Review with care</strong><p>Every report deserves a thoughtful, consistent review.</p></div></div>
        <button className="button button-outline full-width" onClick={() => onNavigate("reports")}>Open safety queue <span>→</span></button>
      </section> : null}
    </div>
    <section className="panel quick-panel"><div className="panel-heading"><div><span className="panel-kicker">QUICK ACCESS</span><h2>Operations</h2></div></div><div className="quick-links">{sections.filter((item) => item.id !== "overview" && visibleIds.has(item.id)).map((item) => <button className="quick-link" key={item.id} onClick={() => onNavigate(item.id)}><span className="quick-icon">{item.icon}</span><span><strong>{item.label}</strong><small>{item.description}</small></span><span className="quick-arrow">↗</span></button>)}</div></section>
  </div>;
}

function DataSection({ section, loading, error, rows, page, pageSize, total, totals, onPage, token, canReview, canManageSupport, memberFilters, onMemberFilters, onRefresh }: { section: Section; loading: boolean; error: string; rows: Record<string, unknown>[]; page: number; pageSize: number; total: number; totals: Record<string, unknown>; onPage: (page: number) => void; token: string; canReview: boolean; canManageSupport: boolean; memberFilters: AdminMemberFilters; onMemberFilters: (filters: AdminMemberFilters) => void; onRefresh: () => void }) {
  const totalPages = Math.max(1, Math.ceil(total / Math.max(1, pageSize)));
  return <section className="panel data-panel"><div className="panel-heading"><div><span className="panel-kicker">{section.label.toUpperCase()}</span><h2>{section.label} records</h2><p>Records returned by the secured admin API.</p></div><span className="record-count">{loading ? "Loading" : error ? "Unavailable" : `${total} ${total === 1 ? "record" : "records"}`}</span></div>
    {error && <div className="notice notice-error data-error" role="status"><span className="notice-icon">!</span><div><strong>Data unavailable</strong><p>{error}</p></div></div>}
    {section.id === "finance" && <div className="notice data-error"><span className="notice-icon">i</span><div><strong>Local simulation · DEMO_UCOINS</strong><p>These ledger credits have no cash value. They cannot be purchased, redeemed, or paid out.</p></div></div>}
    {section.id === "finance" && Object.keys(totals).length > 0 && <div className="finance-summary">{Object.entries(totals).map(([key, value]) => <div className="finance-stat" key={key}><span>{key.replace(/([A-Z])/g, " $1").replace(/[_-]/g, " ")}</span><strong>{displayValue(value, key)}</strong><small>Demo ledger · no cash value</small></div>)}</div>}
    {section.id === "users" ? <MemberSearchForm filters={memberFilters} onApply={onMemberFilters} /> : null}
    {loading ? <div className="loading-large"><span className="spinner spinner-dark" /> Loading {section.label.toLowerCase()}…</div> : rows.length ? section.id === "users" ? <MembersQueue rows={rows} token={token} canReview={canReview} onRefresh={onRefresh} /> : section.id === "creators" ? <CreatorQueue rows={rows} token={token} canReview={canReview} onRefresh={onRefresh} /> : section.id === "reports" ? <ReportQueue rows={rows} token={token} canReview={canReview} onRefresh={onRefresh} /> : section.id === "contact" || section.id === "deletions" ? <PublicRequestQueue kind={section.id === "contact" ? "contact-inquiries" : "account-deletion-requests"} rows={rows} token={token} canManage={canManageSupport} onRefresh={onRefresh} /> : <DataTable rows={rows} /> : <EmptyState title={error ? "Endpoint not available" : `No ${section.label.toLowerCase()} yet`} detail={error ? "This view will populate after its admin API endpoint is implemented and authorized." : "When the API returns records, they will appear here."} icon={section.icon} />}
    {!loading && !error && total > pageSize && <div className="pagination"><span>Showing {((page - 1) * pageSize) + 1}–{Math.min(page * pageSize, total)} of {total}</span><div><button type="button" disabled={page <= 1} onClick={() => onPage(page - 1)}>Previous</button><span>Page {page} of {totalPages}</span><button type="button" disabled={page >= totalPages} onClick={() => onPage(page + 1)}>Next</button></div></div>}
  </section>;
}

type SpinRewardDraft = { draftKey: string; id?: string; displayName: string; color: string; sortOrder: string; credits: string; percent: string };
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function newSpinRewardDraft(sortOrder: number): SpinRewardDraft {
  return { draftKey: `new-${crypto.randomUUID()}`, displayName: "New Reward", color: "#EC008C", sortOrder: String(sortOrder), credits: "", percent: "" };
}

function SpinAdminSection({ config, configLoading, configError, token, page, refreshRevision, onPage, onRefresh, onSignOut }: { config: SpinRewardConfig | null; configLoading: boolean; configError: string; token: string; page: number; refreshRevision: number; onPage: (page: number) => void; onRefresh: () => void; onSignOut: () => void }) {
  const [enabled, setEnabled] = useState(false);
  const [cooldownHours, setCooldownHours] = useState("24");
  const [rewards, setRewards] = useState<SpinRewardDraft[]>([]);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [saveNotice, setSaveNotice] = useState("");
  const [userIdInput, setUserIdInput] = useState("");
  const [userIdFilter, setUserIdFilter] = useState("");
  const [filterError, setFilterError] = useState("");
  const [claims, setClaims] = useState<SpinClaimsPage | null>(null);
  const [claimsLoading, setClaimsLoading] = useState(true);
  const [claimsError, setClaimsError] = useState("");

  useEffect(() => {
    if (!config) return;
    setEnabled(config.enabled);
    setCooldownHours(String(config.cooldownHours));
    setRewards(config.rewards.map((reward) => ({ draftKey: reward.id, id: reward.id, displayName: reward.displayName, color: reward.color, sortOrder: String(reward.sortOrder), credits: String(reward.credits), percent: (reward.weightBasisPoints / 100).toFixed(2) })));
    setSaveError("");
  }, [config]);

  useEffect(() => {
    let alive = true;
    setClaimsLoading(true);
    setClaimsError("");
    getSpinClaims(token, page, userIdFilter || undefined)
      .then((result) => { if (alive) setClaims(result); })
      .catch((reason: unknown) => {
        if (!alive) return;
        setClaimsError(friendlyError(reason).message);
        if (reason instanceof AdminApiError && [401, 403].includes(reason.status)) onSignOut();
      })
      .finally(() => { if (alive) setClaimsLoading(false); });
    return () => { alive = false; };
  }, [onSignOut, page, refreshRevision, token, userIdFilter]);

  const cooldown = Number(cooldownHours);
  const basisPoints = rewards.map((reward) => parsePercentBasisPoints(reward.percent));
  const totalBasisPoints = basisPoints.reduce<number>((sum, value) => sum + (value ?? 0), 0);
  const validationError = validateSpinDraft(cooldownHours, rewards, totalBasisPoints);

  function updateReward(index: number, field: keyof SpinRewardDraft, value: string) {
    setRewards((current) => current.map((reward, itemIndex) => {
      if (itemIndex !== index) return reward;
      const updated = { ...reward, [field]: value };
      if (field === "credits" && value === "0" && (!reward.displayName.trim() || reward.displayName === "New Reward")) updated.displayName = "Better Luck";
      return updated;
    }));
    setSaveNotice("");
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaveError("");
    setSaveNotice("");
    if (validationError) return;
    setSaving(true);
    try {
      await updateSpinRewardConfig(token, {
        enabled,
        cooldownHours: cooldown,
        rewards: rewards.map((reward) => ({ ...(reward.id ? { id: reward.id } : {}), displayName: reward.displayName.trim(), color: reward.color, sortOrder: Number(reward.sortOrder), credits: Number(reward.credits), weightBasisPoints: parsePercentBasisPoints(reward.percent) ?? 0 })),
      });
      setSaveNotice("Spin & Win settings saved for the local demo.");
      onRefresh();
    } catch (reason) {
      setSaveError(reason instanceof AdminApiError ? reason.message : "Could not save Spin & Win settings.");
      if (reason instanceof AdminApiError && [401, 403].includes(reason.status)) onSignOut();
    } finally {
      setSaving(false);
    }
  }

  function applyClaimFilter(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const candidate = userIdInput.trim();
    if (candidate && !UUID_PATTERN.test(candidate)) {
      setFilterError("Enter a valid member UUID, or clear the field to view all claims.");
      return;
    }
    setFilterError("");
    setUserIdFilter(candidate);
    onPage(1);
  }

  function clearClaimFilter() {
    setUserIdInput("");
    setUserIdFilter("");
    setFilterError("");
    onPage(1);
  }

  const totalPages = Math.max(1, Math.ceil((claims?.total ?? 0) / (claims?.pageSize ?? 20)));
  const firstClaim = claims && claims.total > 0 ? ((page - 1) * claims.pageSize) + 1 : 0;
  const lastClaim = claims ? Math.min(page * claims.pageSize, claims.total) : 0;

  return <div className="spin-admin-grid">
    <section className="panel data-panel spin-admin-panel">
      <div className="panel-heading"><div><span className="panel-kicker">REWARD POLICY</span><h2>Spin &amp; Win configuration</h2><p>Set local demo reward eligibility, cooldown and weighted outcomes.</p></div><span className="spin-demo-tag">DEMO_UCOINS · no cash value</span></div>
      {configError ? <div className="notice notice-error" role="alert"><span className="notice-icon">!</span><div><strong>Configuration unavailable</strong><p>{configError}</p></div></div> : null}
      {configLoading ? <div className="loading-large"><span className="spinner spinner-dark" /> Loading reward configuration…</div> : config ? <form className="spin-config-form" onSubmit={(event) => void save(event)}>
        <div className="spin-config-fields">
          <label className="spin-enabled"><input type="checkbox" checked={enabled} onChange={(event) => { setEnabled(event.target.checked); setSaveNotice(""); }} /><span><strong>Reward claims enabled</strong><small>Applies to the local demo spin endpoint.</small></span></label>
          <label className="spin-cooldown">Cooldown hours<input type="number" min={1} max={8760} step={1} value={cooldownHours} onChange={(event) => { setCooldownHours(event.target.value); setSaveNotice(""); }} /></label>
        </div>
        <div className="spin-reward-heading"><div><strong>Reward outcomes</strong><small>Chance shares total exactly 100.00%. One 0-credit Better Luck outcome is allowed.</small></div><button className="button button-quiet" type="button" disabled={rewards.length >= 20} onClick={() => { setRewards((current) => [...current, newSpinRewardDraft(current.length ? Math.max(...current.map((reward) => Number(reward.sortOrder) || 0)) + 1 : 0)]); setSaveNotice(""); }}>Add outcome</button></div>
        <div className="spin-reward-list">{rewards.map((reward, index) => <div className="spin-reward-row" key={reward.draftKey}>
          <label>Display name<input aria-label={`Outcome ${index + 1} display name`} type="text" maxLength={80} value={reward.displayName} onChange={(event) => updateReward(index, "displayName", event.target.value)} /></label>
          <label>Wheel color<input aria-label={`Outcome ${index + 1} color`} className="spin-color-input" type="color" value={/^#[\da-f]{6}$/i.test(reward.color) ? reward.color : "#EC008C"} onChange={(event) => updateReward(index, "color", event.target.value)} /></label>
          <label>Sort order<input aria-label={`Outcome ${index + 1} sort order`} type="number" min={0} max={10000} step={1} value={reward.sortOrder} onChange={(event) => updateReward(index, "sortOrder", event.target.value)} /></label>
          <label>{reward.credits === "0" ? `${reward.displayName || "Better Luck"} · DEMO_UCOINS` : "DEMO_UCOINS"}<input aria-label={`Outcome ${index + 1} demo UCoins`} type="number" min={0} max={2_000_000_000} step={1} value={reward.credits} onChange={(event) => updateReward(index, "credits", event.target.value)} />{reward.credits === "0" ? <small className="spin-zero-reward-note">No demo credits awarded</small> : null}</label>
          <label>Chance (%)<input aria-label={`Outcome ${index + 1} chance percent`} type="number" min={0.01} max={100} step={0.01} value={reward.percent} onChange={(event) => updateReward(index, "percent", event.target.value)} /></label>
          <span className="spin-basis-points">{parsePercentBasisPoints(reward.percent) === null ? "— bp" : `${parsePercentBasisPoints(reward.percent)} bp`}</span>
          <button className="button button-quiet spin-remove" type="button" aria-label={`Remove outcome ${index + 1}`} disabled={rewards.length <= 1} onClick={() => { setRewards((current) => current.filter((_, itemIndex) => itemIndex !== index)); setSaveNotice(""); }}>Remove</button>
        </div>)}</div>
        <div className={`spin-probability-total ${validationError ? "invalid" : "valid"}`}><span>Total probability</span><strong>{(totalBasisPoints / 100).toFixed(2)}%</strong><small>{Math.round(totalBasisPoints)} / 10,000 basis points</small></div>
        {validationError ? <div className="notice notice-error spin-form-message" role="alert"><span className="notice-icon">!</span><div><strong>Review configuration</strong><p>{validationError}</p></div></div> : null}
        {saveError ? <div className="notice notice-error spin-form-message" role="alert"><span className="notice-icon">!</span><div><strong>Settings not saved</strong><p>{saveError}</p></div></div> : null}
        {saveNotice ? <div className="notice spin-success" role="status"><span className="notice-icon">✓</span><div><strong>Saved</strong><p>{saveNotice}</p></div></div> : null}
        <div className="spin-save-row"><small>Last updated {displayValue(config.updatedAt, "updatedAt")}. Saving updates the local demo policy.</small><button className="button button-primary" type="submit" disabled={saving || Boolean(validationError) || !config}>{saving ? "Saving…" : "Save configuration"}</button></div>
      </form> : null}
    </section>

    <section className="panel data-panel spin-claims-panel">
      <div className="panel-heading"><div><span className="panel-kicker">CLAIM ACTIVITY</span><h2>Spin &amp; Win claims</h2><p>Server-recorded reward claims; values are demo credits only.</p></div><span className="record-count">{claimsLoading ? "Loading" : claimsError ? "Unavailable" : `${claims?.total ?? 0} claims`}</span></div>
      <form className="spin-claim-filter" onSubmit={applyClaimFilter}>
        <label>Filter by member UUID<input value={userIdInput} maxLength={36} onChange={(event) => setUserIdInput(event.target.value)} placeholder="Optional member UUID" /></label>
        <button className="button button-primary" type="submit">Apply filter</button><button className="button button-quiet" type="button" onClick={clearClaimFilter}>Clear</button>
      </form>
      {filterError ? <div className="notice notice-error" role="alert"><span className="notice-icon">!</span><div><strong>Invalid member filter</strong><p>{filterError}</p></div></div> : null}
      {claimsError ? <div className="notice notice-error" role="alert"><span className="notice-icon">!</span><div><strong>Claim activity unavailable</strong><p>{claimsError}</p></div></div> : null}
      {claimsLoading ? <div className="loading-large"><span className="spinner spinner-dark" /> Loading claim activity…</div> : claimsError ? null : claims?.items.length ? <div className="table-scroll"><table><thead><tr><th>Claimed</th><th>Member</th><th>Reward</th><th>Claim ID</th></tr></thead><tbody>{claims.items.map((claim) => <SpinClaimRow key={claim.id} claim={claim} />)}</tbody></table></div> : <EmptyState title="No spin claims found" detail={userIdFilter ? "This member has no recorded claims." : "No Spin & Win claims have been recorded yet."} icon="◌" />}
      {!claimsLoading && !claimsError && claims && claims.total > 0 ? <div className="pagination"><span>Showing {firstClaim}–{lastClaim} of {claims.total}</span><div><button type="button" disabled={page <= 1} onClick={() => onPage(page - 1)}>Previous</button><span>Page {page} of {totalPages}</span><button type="button" disabled={page >= totalPages} onClick={() => onPage(page + 1)}>Next</button></div></div> : null}
    </section>
  </div>;
}

function SpinClaimRow({ claim }: { claim: SpinClaim }) {
  return <tr><td>{displayValue(claim.claimedAt, "claimedAt")}</td><td>{claim.user.nickname}<br /><small>{claim.user.id}{claim.user.isDevelopmentSeed ? " · Local test account" : ""}</small></td><td>{claim.credits} DEMO_UCOINS</td><td><code>{claim.id}</code></td></tr>;
}

function validateSpinDraft(cooldownHours: string, rewards: SpinRewardDraft[], totalBasisPoints: number): string {
  const cooldown = Number(cooldownHours);
  if (!Number.isInteger(cooldown) || cooldown < 1 || cooldown > 8760) return "Cooldown must be a whole number from 1 to 8,760 hours.";
  if (rewards.length < 1 || rewards.length > 20) return "Provide between 1 and 20 reward outcomes.";
  const creditAmounts: number[] = [];
  for (const [index, reward] of rewards.entries()) {
    const credits = Number(reward.credits);
    const basisPoints = parsePercentBasisPoints(reward.percent);
    const sortOrder = Number(reward.sortOrder);
    if (!reward.displayName.trim() || reward.displayName.trim().length > 60) return `Outcome ${index + 1} needs a display name of 1 to 60 characters.`;
    if (!/^#[\da-f]{6}$/i.test(reward.color)) return `Outcome ${index + 1} needs a valid six-digit hex color.`;
    if (!reward.sortOrder.trim() || !Number.isSafeInteger(sortOrder) || sortOrder < 0 || sortOrder > 19) return `Outcome ${index + 1} sort order must be a whole number from 0 to 19.`;
    if (!reward.credits.trim() || !Number.isSafeInteger(credits) || credits < 0 || credits > 2_000_000_000) return `Outcome ${index + 1} credits must be a whole number from 0 to 2,000,000,000 DEMO_UCOINS.`;
    if (basisPoints === null || basisPoints < 1 || basisPoints > 10_000) return `Outcome ${index + 1} chance must use a value from 0.01% to 100.00%, in 0.01% steps.`;
    creditAmounts.push(credits);
  }
  if (new Set(creditAmounts).size !== creditAmounts.length) return "Each outcome must use a unique UCoin amount.";
  if (new Set(rewards.map((reward) => Number(reward.sortOrder))).size !== rewards.length) return "Each outcome must use a unique sort order.";
  if (!Number.isSafeInteger(totalBasisPoints) || totalBasisPoints !== 10_000) return "Outcome chances must total exactly 100.00% (10,000 basis points).";
  return "";
}

function parsePercentBasisPoints(value: string): number | null {
  if (!/^\d{1,3}(?:\.\d{1,2})?$/.test(value)) return null;
  const [whole, fraction = ""] = value.split(".");
  const basisPoints = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  return Number.isSafeInteger(basisPoints) ? basisPoints : null;
}

function PublicRequestQueue({ kind, rows, token, canManage, onRefresh }: { kind: "contact-inquiries" | "account-deletion-requests"; rows: Record<string, unknown>[]; token: string; canManage: boolean; onRefresh: () => void }) {
  const [busyId, setBusyId] = useState("");
  const [error, setError] = useState("");
  async function update(row: Record<string, unknown>, status: PublicSupportStatus) {
    if (typeof row.id !== "string") return;
    setBusyId(row.id); setError("");
    try { await updatePublicRequestStatus(kind, row.id, status, token); onRefresh(); }
    catch (cause) { setError(cause instanceof AdminApiError ? cause.message : "Could not update this request."); }
    finally { setBusyId(""); }
  }
  return <>
    {kind === "account-deletion-requests" ? <div className="notice data-error"><span className="notice-icon">!</span><div><strong>Verify identity before action</strong><p>A public deletion request records intent only. Do not delete an account until the requester’s ownership is verified and retention obligations are reviewed.</p></div></div> : null}
    {error ? <div className="notice notice-error" role="alert"><span className="notice-icon">!</span><div><strong>Request not updated</strong><p>{error}</p></div></div> : null}
    <div className="table-scroll"><table><thead><tr><th>Received</th><th>Name / email</th>{kind === "contact-inquiries" ? <><th>Subject</th><th>Message</th></> : <><th>Account phone</th><th>Request note</th></>}<th>Status</th><th>Action</th></tr></thead><tbody>{rows.map((row, index) => <tr key={String(row.id ?? index)}><td>{displayValue(row.createdAt, "createdAt")}</td><td>{displayValue(row.name, "name")}<br />{displayValue(row.email, "email")}</td>{kind === "contact-inquiries" ? <><td>{displayValue(row.subject, "subject")}</td><td>{displayValue(row.message, "message")}</td></> : <><td>{displayValue(row.accountPhoneE164, "accountPhoneE164")}</td><td>{displayValue(row.message, "message")}</td></>}<td>{displayValue(row.status, "status")}</td><td>{canManage && typeof row.id === "string" ? <div className="row-actions"><button className="button button-quiet" disabled={Boolean(busyId)} onClick={() => void update(row, "IN_PROGRESS")}>Review</button><button className="button button-primary" disabled={Boolean(busyId)} onClick={() => void update(row, "RESOLVED")}>Resolve</button><button className="button button-quiet" disabled={Boolean(busyId)} onClick={() => void update(row, "SPAM")}>Spam</button>{busyId === row.id ? <span>Saving…</span> : null}</div> : "View only"}</td></tr>)}</tbody></table></div>
  </>;
}

function MemberSearchForm({ filters, onApply }: { filters: AdminMemberFilters; onApply: (filters: AdminMemberFilters) => void }) {
  const [q, setQ] = useState(filters.q ?? "");
  const [status, setStatus] = useState(filters.status ?? "");
  const [developmentSeed, setDevelopmentSeed] = useState(filters.developmentSeed ?? "");
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    onApply({ ...(q.trim() ? { q: q.trim() } : {}), ...(status ? { status } : {}), ...(developmentSeed ? { developmentSeed } : {}) });
  }
  function clear() {
    setQ(""); setStatus(""); setDevelopmentSeed(""); onApply({});
  }
  return <form className="member-search" onSubmit={submit} aria-label="Filter members">
    <label>Search nickname or member ID<input value={q} onChange={(event) => setQ(event.target.value)} maxLength={64} placeholder="Type a nickname or UUID" /></label>
    <label>Account status<select value={status} onChange={(event) => setStatus(event.target.value)}><option value="">All statuses</option><option value="ACTIVE">Active</option><option value="SUSPENDED">Suspended</option><option value="DELETION_PENDING">Deletion pending</option></select></label>
    <label>Account type<select value={developmentSeed} onChange={(event) => setDevelopmentSeed(event.target.value)}><option value="">All accounts</option><option value="false">Members</option><option value="true">Local test accounts</option></select></label>
    <div className="member-search-actions"><button className="button button-primary" type="submit">Apply filters</button><button className="button button-quiet" type="button" onClick={clear}>Clear</button></div>
  </form>;
}

function CreatorQueue({ rows, token, canReview, onRefresh }: { rows: Record<string, unknown>[]; token: string; canReview: boolean; onRefresh: () => void }) {
  const [busyId, setBusyId] = useState("");
  const [error, setError] = useState("");
  async function review(row: Record<string, unknown>, status: "APPROVED" | "REJECTED") {
    if (typeof row.id !== "string") return;
    setBusyId(row.id); setError("");
    try { await reviewCreatorApplication(row.id, status, token); onRefresh(); }
    catch (cause) { setError(cause instanceof AdminApiError ? cause.message : "Could not update this application."); }
    finally { setBusyId(""); }
  }
  return <>
    {error ? <div className="notice notice-error" role="alert"><span className="notice-icon">!</span><div><strong>Review not saved</strong><p>{error}</p></div></div> : null}
    <div className="table-scroll"><table><thead><tr><th>Applicant</th><th>Host name</th><th>Introduction</th><th>Status</th><th>Action</th></tr></thead><tbody>{rows.map((row, index) => <tr key={String(row.id ?? index)}><td>{displayValue(row.nickname, "nickname")}</td><td>{displayValue(row.displayName, "displayName")}</td><td>{displayValue(row.introduction, "introduction")}</td><td>{displayValue(row.status, "status")}</td><td>{row.status === "PENDING" && canReview ? <div className="row-actions"><button className="button button-primary" disabled={Boolean(busyId)} onClick={() => void review(row, "APPROVED")}>{busyId === row.id ? "Saving…" : "Approve"}</button><button className="button button-quiet" disabled={Boolean(busyId)} onClick={() => void review(row, "REJECTED")}>Reject</button></div> : row.status === "PENDING" ? "Review role required" : "—"}</td></tr>)}</tbody></table></div>
  </>;
}

function ReportQueue({ rows, token, canReview, onRefresh }: { rows: Record<string, unknown>[]; token: string; canReview: boolean; onRefresh: () => void }) {
  const [busyId, setBusyId] = useState("");
  const [error, setError] = useState("");
  async function review(row: Record<string, unknown>, status: AdminSafetyReportStatus) {
    if (typeof row.id !== "string") return;
    setBusyId(row.id); setError("");
    try { await reviewSafetyReport(row.id, status, token); onRefresh(); }
    catch (cause) { setError(cause instanceof AdminApiError ? cause.message : "Could not update this report."); }
    finally { setBusyId(""); }
  }
  return <>
    {error ? <div className="notice notice-error" role="alert"><span className="notice-icon">!</span><div><strong>Review not saved</strong><p>{error}</p></div></div> : null}
    <div className="table-scroll"><table><thead><tr><th>Reporter</th><th>Reported member</th><th>Category</th><th>Details</th><th>Status</th><th>Action</th></tr></thead><tbody>{rows.map((row, index) => {
      const reporter = isRecord(row.reporter) ? displayValue(row.reporter.nickname, "nickname") : "—";
      const subject = isRecord(row.subject) ? displayValue(row.subject.nickname, "nickname") : "—";
      const status = row.status;
      const active = status === "OPEN" || status === "REVIEWING";
      return <tr key={String(row.id ?? index)}><td>{reporter}</td><td>{subject}</td><td>{displayValue(row.category, "category")}</td><td>{displayValue(row.details, "details")}</td><td>{displayValue(status, "status")}</td><td>{active && canReview && typeof row.id === "string" ? <div className="row-actions">
        {status === "OPEN" ? <button className="button button-primary" disabled={Boolean(busyId)} onClick={() => void review(row, "REVIEWING")}>{busyId === row.id ? "Saving…" : "Review"}</button> : null}
        <button className="button button-primary" disabled={Boolean(busyId)} onClick={() => void review(row, "RESOLVED")}>{busyId === row.id ? "Saving…" : "Resolve"}</button>
        <button className="button button-quiet" disabled={Boolean(busyId)} onClick={() => void review(row, "DISMISSED")}>Dismiss</button>
      </div> : active ? "Review role required" : "—"}</td></tr>;
    })}</tbody></table></div>
  </>;
}

function MembersQueue({ rows, token, canReview, onRefresh }: { rows: Record<string, unknown>[]; token: string; canReview: boolean; onRefresh: () => void }) {
  const [busyId, setBusyId] = useState("");
  const [error, setError] = useState("");
  const [saved, setSaved] = useState("");
  const [detailId, setDetailId] = useState("");
  const [detail, setDetail] = useState<Record<string, unknown> | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState("");
  async function toggleDetails(id: string) {
    if (detailId === id) { setDetailId(""); setDetail(null); return; }
    setDetailId(id); setDetail(null); setDetailError(""); setDetailLoading(true);
    try { setDetail(await getAdminUserDetails(id, token)); }
    catch (cause) { setDetailError(cause instanceof AdminApiError ? cause.message : "Could not load member details."); }
    finally { setDetailLoading(false); }
  }
  async function updateAccess(row: Record<string, unknown>, status: "ACTIVE" | "SUSPENDED") {
    if (typeof row.id !== "string") return;
    setBusyId(row.id); setError(""); setSaved("");
    try {
      const result = await updateAdminUserAccess(row.id, status, token);
      setSaved(result.status === "SUSPENDED" ? `Member suspended. ${result.revokedSessions} active session${result.revokedSessions === 1 ? "" : "s"} revoked.` : "Member reactivated.");
      onRefresh();
    }
    catch (cause) { setError(cause instanceof AdminApiError ? cause.message : "Could not update member access."); }
    finally { setBusyId(""); }
  }
  return <>
    {error ? <div className="notice notice-error" role="alert"><span className="notice-icon">!</span><div><strong>Access change not saved</strong><p>{error}</p></div></div> : null}
    {saved ? <div className="notice" role="status"><span className="notice-icon">✓</span><div><strong>Access updated</strong><p>{saved}</p></div></div> : null}
    <div className="table-scroll"><table><thead><tr><th>Member</th><th>Phone</th><th>Account</th><th>Access</th><th>Presence</th><th>Created</th><th>Action</th></tr></thead><tbody>{rows.map((row, index) => {
      const status = row.status;
      const canChange = canReview && typeof row.id === "string" && (status === "ACTIVE" || status === "SUSPENDED");
      const createdAt = typeof row.createdAt === "string" ? new Date(row.createdAt).toLocaleDateString() : "—";
      return <Fragment key={String(row.id ?? index)}><tr><td>{displayValue(row.nickname, "nickname")}</td><td>{displayValue(row.phoneMasked, "phoneMasked")}</td><td>{row.isDevelopmentSeed === true ? "Local test" : "Member"}</td><td>{displayValue(status, "status")}</td><td>{displayValue(row.presencePreference, "presencePreference")}{typeof row.presencePreferenceExpiresAt === "string" ? <small> · until {new Date(row.presencePreferenceExpiresAt).toLocaleString()}</small> : null}</td><td>{createdAt}</td><td><div className="row-actions">{canReview && typeof row.id === "string" ? <button className="button button-quiet" onClick={() => void toggleDetails(row.id as string)} aria-expanded={detailId === row.id}>{detailId === row.id ? "Hide details" : "Details"}</button> : null}{canChange ? <>
        <button className={status === "ACTIVE" ? "button button-quiet" : "button button-primary"} disabled={Boolean(busyId)} onClick={() => void updateAccess(row, status === "ACTIVE" ? "SUSPENDED" : "ACTIVE")}>{busyId === row.id ? "Saving…" : status === "ACTIVE" ? "Suspend" : "Reactivate"}</button>
      </> : status === "DELETION_PENDING" ? <span>Deletion pending</span> : null}</div></td></tr>{detailId === row.id ? <tr className="member-detail-row"><td colSpan={7}>{detailLoading ? <p>Loading member details…</p> : detailError ? <div className="inline-error" role="alert">{detailError}</div> : detail?.id === row.id ? <MemberDetail detail={detail} /> : null}</td></tr> : null}</Fragment>;
    })}</tbody></table></div>
  </>;
}

function MemberDetail({ detail }: { detail: Record<string, unknown> }) {
  const activity = isRecord(detail.activity) ? detail.activity : {};
  const accessHistory = Array.isArray(detail.accessHistory) ? detail.accessHistory.filter(isRecord) : [];
  return <div className="member-detail"><div><h3>Member details</h3><p>{displayValue(detail.phoneMasked, "phoneMasked")} · Joined {typeof detail.createdAt === "string" ? new Date(detail.createdAt).toLocaleDateString() : "—"} · Last seen {typeof detail.lastSeenAt === "string" ? new Date(detail.lastSeenAt).toLocaleString() : "Not recorded"} · Presence {displayValue(detail.presencePreference, "presencePreference")}{typeof detail.presencePreferenceExpiresAt === "string" ? ` until ${new Date(detail.presencePreferenceExpiresAt).toLocaleString()}` : ""}</p><div className="member-activity">{Object.entries(activity).map(([key, value]) => <span key={key}><strong>{displayValue(value, key)}</strong>{key.replace(/([A-Z])/g, " $1").toLowerCase()}</span>)}</div></div><div><h4>Recent access decisions</h4>{accessHistory.length ? <ul>{accessHistory.map((entry, index) => <li key={`${String(entry.action)}-${index}`}><strong>{displayValue(entry.action, "action")}</strong><span>{typeof entry.createdAt === "string" ? new Date(entry.createdAt).toLocaleString() : "—"}</span><small>{displayValue(entry.administrator, "administrator")} · {displayValue(entry.administratorRole, "role")}</small></li>)}</ul> : <p>No access changes recorded.</p>}</div></div>;
}

function DataTable({ rows }: { rows: Record<string, unknown>[] }) {
  const columns = Array.from(new Set(rows.flatMap((row) => Object.keys(row)))).slice(0, 5);
  if (!columns.length) return <EmptyState title="No fields returned" detail="The API returned records without displayable fields." icon="◌" />;
  return <div className="table-scroll"><table><thead><tr>{columns.map((column) => <th key={column}>{column.replace(/([A-Z])/g, " $1").replace(/[_-]/g, " ")}</th>)}</tr></thead><tbody>{rows.map((row, index) => <tr key={String(row.id ?? row.userId ?? row.callId ?? index)}>{columns.map((column) => <td key={column}>{displayValue(row[column], column)}</td>)}</tr>)}</tbody></table></div>;
}

function EmptyState({ title, detail, icon }: { title: string; detail: string; icon: string }) {
  return <div className="empty-state"><div className="empty-icon">{icon}</div><strong>{title}</strong><p>{detail}</p></div>;
}

export default function App() {
  const [session, setSession] = useState<AdminSession | null>(null);
  const [loginNotice, setLoginNotice] = useState("");
  const signOut = useMemo(() => () => setSession(null), []);
  const passwordChanged = useMemo(() => () => {
    setLoginNotice("Your previous admin session has been revoked. Sign in again with your new password.");
    setSession(null);
  }, []);
  return session
    ? <AdminApp session={session} onSignOut={signOut} onPasswordChanged={passwordChanged} />
    : <Login notice={loginNotice} onSignedIn={(next) => { setLoginNotice(""); setSession(next); }} />;
}
