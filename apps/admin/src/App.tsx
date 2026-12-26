import { FormEvent, Fragment, useEffect, useMemo, useRef, useState } from "react";
import { AdminApiError, getAdminHealth, getAdminResource, getAdminUserDetails, getSpinClaims, getSpinRewardConfig, reviewCreatorApplication, reviewSafetyReport, signIn, updateAdminUserAccess, updatePublicRequestStatus, updateSpinRewardConfig, type AdminHealth, type AdminMemberFilters, type AdminSafetyReportStatus, type AdminSession, type ApiPayload, type PublicSupportStatus, type SpinClaim, type SpinClaimsPage, type SpinRewardConfig, type SpinRewardOption } from "./api";
import { canViewAdminSection, type AdminSectionId } from "./access";
import { getOverviewMetricCards } from "./overview-metrics";
import { QaOtpAdminSection } from "./QaOtpAdminSection";
import { AdminSettingsSection } from "./AdminSettingsSection";
import { ReleaseNotesSection } from "./ReleaseNotesSection";
import { AdvertiserAnalyticsSection } from "./AdvertiserAnalyticsSection";
import { RevenueReadinessSection } from "./RevenueReadinessSection";
import { Icon, type IconName } from "./Icon";

type SectionId = AdminSectionId;
type Section = { id: SectionId; label: string; icon: IconName; endpoint?: string; description: string; group: string };

const sections: Section[] = [
  { id: "overview", label: "Overview", icon: "overview", endpoint: "/admin/overview", description: "Live operational counts from the secured API.", group: "Workspace" },
  { id: "users", label: "Members", icon: "users", endpoint: "/admin/users", description: "Account access and member safety.", group: "Operations" },
  { id: "creators", label: "Creator applications", icon: "creators", endpoint: "/admin/creators", description: "Review host applications. Identity verification is not available here.", group: "Operations" },
  { id: "calls", label: "Calls", icon: "calls", endpoint: "/admin/calls", description: "Call lifecycle records and provider labels.", group: "Operations" },
  { id: "rooms", label: "Live rooms", icon: "rooms", endpoint: "/admin/rooms", description: "Rooms, hosts, and participant reports.", group: "Operations" },
  { id: "reports", label: "Trust & safety", icon: "reports", endpoint: "/admin/reports", description: "Review reports and recorded moderation decisions.", group: "Trust & safety" },
  { id: "deletions", label: "Account deletion", icon: "deletions", endpoint: "/admin/account-deletion-requests", description: "Review requests and verify ownership before action.", group: "Trust & safety" },
  { id: "contact", label: "Contact inquiries", icon: "contact", endpoint: "/admin/contact-inquiries", description: "Review public website contact requests.", group: "Trust & safety" },
  { id: "revenue-readiness", label: "Revenue readiness", icon: "finance", endpoint: "/admin/revenue-readiness", description: "Verified revenue sources, conversion and measurement readiness.", group: "Monetization" },
  { id: "finance", label: "UCoins ledger", icon: "finance", endpoint: "/admin/finance", description: "Non-redeemable UCoins ledger. Purchases and payouts unavailable.", group: "Monetization" },
  { id: "spin", label: "Spin & Win", icon: "spin", endpoint: "/admin/spin/config", description: "Configure rewards and review non-redeemable claims.", group: "Monetization" },
  { id: "advertiser-analytics", label: "Advertiser analytics", icon: "activity", endpoint: "/admin/advertiser-analytics", description: "Campaign, video and aggregate playback evidence. Billing disabled.", group: "Monetization" },
  { id: "release-notes", label: "Release notes", icon: "release-notes", endpoint: "/admin/release-notes", description: "Manage versioned platform notes with explicit publication.", group: "Content" },
  { id: "audit", label: "Audit log", icon: "audit", endpoint: "/admin/audit-logs", description: "Review recorded administrator decisions.", group: "System" },
  { id: "qa-codes", label: "QA sign-in codes", icon: "qa-codes", description: "Issue temporary codes for approved development QA accounts.", group: "System" },
  { id: "settings", label: "Settings", icon: "settings", description: "Manage account security, team access and media settings.", group: "System" },
];

const navigationGroups = ["Workspace", "Operations", "Trust & safety", "Monetization", "Content", "System"];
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

function Brand({ onDark = false }: { onDark?: boolean }) {
  return <div className="brand">
    <img className="brand-logo" src={`${import.meta.env.BASE_URL}brand/${onDark ? "uokay-logo-light.png" : "uokay-logo-dark.png"}`} alt="UOkay" />
    <span className="brand-word">Console<span>ADMIN WORKSPACE</span></span>
  </div>;
}

function Login({ onSignedIn, notice }: { onSignedIn: (session: AdminSession) => void; notice?: string }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [passwordVisible, setPasswordVisible] = useState(false);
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
      <Brand onDark />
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
          <div className="login-password-wrap"><input id="admin-password" name="password" type={passwordVisible ? "text" : "password"} autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} placeholder="Enter your password" required /><button className="password-visibility" type="button" aria-label={`${passwordVisible ? "Hide" : "Show"} password`} aria-pressed={passwordVisible} onClick={() => setPasswordVisible((shown) => !shown)}>{passwordVisible ? "Hide" : "Show"}</button></div>
          {error && <div className="inline-error" role="alert"><span aria-hidden="true">!</span>{error}</div>}
          <button className="button button-primary login-submit" type="submit" disabled={busy}>
            {busy ? <><span className="spinner" /> Signing in…</> : <>Continue <span aria-hidden="true">↗</span></>}
          </button>
        </form>
        <div className="login-security"><span className="shield-icon">✓</span><span>Access is restricted to authorized UOkay administrators.</span></div>
        <div className="login-footnote">Administrator sign-in requires server authentication.</div>
      </div>
    </section>
  </main>;
}

type ThemePreference = "system" | "light" | "dark";

function useAdminTheme(): [ThemePreference, (next: ThemePreference) => void] {
  const [preference, setPreference] = useState<ThemePreference>(() => {
    try {
      const saved = window.localStorage.getItem("uokay-admin-theme");
      return saved === "light" || saved === "dark" ? saved : "system";
    } catch { return "system"; }
  });
  useEffect(() => {
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const apply = () => { document.documentElement.dataset.theme = preference === "system" ? (media.matches ? "dark" : "light") : preference; };
    apply();
    media.addEventListener("change", apply);
    return () => media.removeEventListener("change", apply);
  }, [preference]);
  const choose = (next: ThemePreference) => {
    setPreference(next);
    try { if (next === "system") window.localStorage.removeItem("uokay-admin-theme"); else window.localStorage.setItem("uokay-admin-theme", next); } catch { /* Preference is optional; never block the console. */ }
  };
  return [preference, choose];
}

function AdminApp({ session, onSignOut, onPasswordChanged, theme, onThemeChange }: { session: AdminSession; onSignOut: () => void; onPasswordChanged: () => void; theme: ThemePreference; onThemeChange: (next: ThemePreference) => void }) {
  const [active, setActive] = useState<SectionId>("overview");
  const [page, setPage] = useState(1);
  const [payload, setPayload] = useState<ApiPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [refreshRevision, setRefreshRevision] = useState(0);
  const [memberFilters, setMemberFilters] = useState<AdminMemberFilters>({});
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => window.matchMedia("(max-width: 880px)").matches);
  const [navSearch, setNavSearch] = useState("");
  const [health, setHealth] = useState<AdminHealth | null>(null);
  const [healthUnavailable, setHealthUnavailable] = useState(false);
  const role = session.admin?.role;
  const visibleSections = sections.filter((section) => canViewAdminSection(role, section.id, session.admin?.canIssueQaOtpCodes));
  const activeSection = visibleSections.find((section) => section.id === active) ?? visibleSections[0] ?? sections[0]!;
  const visibleIds = new Set(visibleSections.map((section) => section.id));
  const rows = useMemo(() => payload ? unwrapRows(payload) : [], [payload]);
  const record = !Array.isArray(payload) && payload ? payload : {};
  const resourcePage = active === "overview" || active === "spin" || active === "revenue-readiness" ? undefined : page;

  useEffect(() => {
    let alive = true;
    const check = () => getAdminHealth().then((result) => { if (alive) { setHealth(result); setHealthUnavailable(false); } }).catch(() => { if (alive) { setHealth(null); setHealthUnavailable(true); } });
    void check();
    const timer = window.setInterval(() => { void check(); }, 60_000);
    return () => { alive = false; window.clearInterval(timer); };
  }, []);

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
          : active === "release-notes"
            ? Promise.resolve({ items: [] } as ApiPayload)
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
    <aside className={`sidebar ${sidebarCollapsed ? "is-collapsed" : ""}`}>
      <div className="sidebar-head"><div className="sidebar-brand"><Brand onDark /></div><button className="sidebar-collapse icon-button" type="button" aria-label={sidebarCollapsed ? "Expand navigation" : "Collapse navigation"} aria-pressed={sidebarCollapsed} onClick={() => setSidebarCollapsed((value) => !value)}><Icon name="menu" size={18} /></button></div>
      <div className="workspace-picker"><span className="workspace-avatar">U</span><span className="workspace-copy"><strong>UOkay Development</strong><small>Administrator workspace</small></span><Icon name="chevron" size={16} /></div>
      <nav aria-label="Admin sections" className="side-nav">
        {navigationGroups.map((group) => {
          const groupSections = visibleSections.filter((section) => section.group === group);
          if (!groupSections.length) return null;
          return <div className="nav-group" key={group}>
            <div className="nav-group-label">{group}</div>
            {groupSections.map((section) => <button key={section.id} title={sidebarCollapsed ? section.label : undefined} onClick={() => { setPage(1); setActive(section.id); setNavSearch(""); setSidebarCollapsed(window.matchMedia("(max-width: 880px)").matches); }} className={`nav-item ${active === section.id ? "active" : ""}`} aria-current={active === section.id ? "page" : undefined}>
              <span className="nav-icon"><Icon name={section.icon} size={18} /></span><span className="nav-item-label">{section.label}</span>
            </button>)}
          </div>;
        })}
      </nav>
      <div className="sidebar-bottom">
        <div className={`system-health ${health?.status === "ok" ? "is-healthy" : healthUnavailable ? "is-unavailable" : "is-checking"}`} role="status"><span className="health-dot" /><span className="health-copy"><strong>{health?.status === "ok" ? "API connected" : healthUnavailable ? "API unavailable" : "Checking API"}</strong><small>{health?.dependencies?.postgres === "ok" ? "Database responding" : health?.status === "ok" ? "Health endpoint responding" : healthUnavailable ? "Check connection" : "Live status"}</small></span><span className="health-indicator" aria-hidden="true" /></div>
        <div className="sidebar-scope"><Icon name="shield" size={16} /><span><strong>Protected workspace</strong><small>Access and changes are role checked.</small></span></div>
        <div className="sidebar-caption">UOkay Console <span>Admin</span></div>
      </div>
    </aside>
    <button className="sidebar-backdrop" type="button" aria-label="Close navigation" hidden={sidebarCollapsed} onClick={() => setSidebarCollapsed(true)} />

    <main className="console-main" id="main-content" tabIndex={-1}>
      <header className="topbar">
        <div className="topbar-leading">
          <button className="mobile-nav-trigger icon-button" type="button" aria-label={sidebarCollapsed ? "Open navigation" : "Close navigation"} aria-pressed={!sidebarCollapsed} onClick={() => setSidebarCollapsed((value) => !value)}><Icon name="menu" size={20} /></button>
          <div><div className="breadcrumbs"><span>{activeSection.group}</span><span className="crumb-sep">/</span><strong>{activeSection.label}</strong></div><small className="topbar-context">UOkay administrator workspace</small></div>
        </div>
        <form className="nav-search" role="search" onSubmit={(event) => { event.preventDefault(); const query = navSearch.trim().toLowerCase(); if (!query) return; const match = visibleSections.find((section) => section.label.toLowerCase().includes(query)); if (match) { setPage(1); setActive(match.id); setNavSearch(""); } }}>
          <Icon name="search" size={17} /><input aria-label="Search admin sections" list="admin-section-suggestions" value={navSearch} onChange={(event) => setNavSearch(event.target.value)} placeholder="Find a section…" /><datalist id="admin-section-suggestions">{visibleSections.map((section) => <option key={section.id} value={section.label} />)}</datalist><kbd>Enter</kbd>
        </form>
        <div className="topbar-actions">
          <span className="environment-tag"><span aria-hidden="true" />Development</span>
          <span className="notification-unavailable" title="Admin notification delivery is not configured"><Icon name="bell" size={18} /><span className="sr-only">Admin notification delivery is unavailable</span></span>
          <label className="theme-picker"><span className="sr-only">Color theme</span><Icon name={theme === "light" ? "sun" : theme === "dark" ? "moon" : "monitor"} size={16} /><select aria-label="Color theme" value={theme} onChange={(event) => onThemeChange(event.target.value as ThemePreference)}><option value="system">System</option><option value="light">Light</option><option value="dark">Dark</option></select></label>
          <details className="profile-menu"><summary><span className="user-avatar">{initials}</span><span className="profile-copy"><strong>{session.admin?.displayName ?? session.admin?.email ?? "Administrator"}</strong><small>{session.admin?.role ?? "Admin"}</small></span><Icon name="chevron" size={15} /></summary><div className="profile-menu-popover"><div><strong>{session.admin?.displayName ?? "Administrator"}</strong><small>{session.admin?.email ?? "Signed-in administrator"}</small></div><button type="button" onClick={() => { setActive("settings"); setPage(1); }}>Change password</button><button type="button" className="profile-signout" onClick={onSignOut}>Sign out</button></div></details>
        </div>
      </header>
      <div className="page-content">
        <div className="page-heading"><div><span className="eyebrow">UOKAY OPERATIONS</span><h1>{activeSection.label}</h1><p>{activeSection.description}</p></div><button className="button button-quiet refresh-button" onClick={() => setRefreshRevision((value) => value + 1)} aria-label="Refresh section"><Icon name="refresh" size={16} /><span>Refresh</span></button></div>
        {active === "overview" ? <Overview stats={stats} loading={loading} error={error} rows={rows} visibleIds={visibleIds} generatedAt={typeof record.generatedAt === "string" ? record.generatedAt : undefined} onNavigate={(id) => { if (!visibleIds.has(id)) return; setPage(1); setActive(id); }} /> : active === "spin" ? <SpinAdminSection config={loading || error ? null : record as unknown as SpinRewardConfig} configLoading={loading} configError={error} token={session.accessToken} page={page} refreshRevision={refreshRevision} onPage={setPage} onRefresh={() => setRefreshRevision((value) => value + 1)} onSignOut={onSignOut} /> : active === "qa-codes" ? <QaOtpAdminSection token={session.accessToken} onSignOut={onSignOut} /> : active === "settings" ? <AdminSettingsSection token={session.accessToken} role={session.admin?.role} onPasswordChanged={onPasswordChanged} onSignOut={onSignOut} /> : active === "revenue-readiness" ? <RevenueReadinessSection loading={loading} error={error} report={record} /> : active === "advertiser-analytics" ? <AdvertiserAnalyticsSection token={session.accessToken} loading={loading} error={error} report={record} onRefresh={() => setRefreshRevision(value => value + 1)} onPage={setPage} /> : active === "release-notes" ? <ReleaseNotesSection token={session.accessToken} onSignOut={onSignOut} /> : <DataSection section={activeSection} loading={loading} error={error} rows={rows} page={Number(record.page ?? page)} pageSize={Number(record.pageSize ?? 20)} total={Number(record.total ?? rows.length)} totals={isRecord(record.totals) ? record.totals : {}} onPage={setPage} token={session.accessToken} canReview={session.admin?.role === "ADMIN" || session.admin?.role === "MODERATOR"} canManageSupport={session.admin?.role === "ADMIN" || session.admin?.role === "SUPPORT"} memberFilters={memberFilters} onMemberFilters={(filters) => { setPage(1); setMemberFilters(filters); }} onRefresh={() => setRefreshRevision((value) => value + 1)} />}
        <footer className="page-footer"><span>UOkay · Let's Talk.</span><span>Data shown here comes from the secured admin API. Empty or unavailable data is never filled with sample values.</span></footer>
      </div>
    </main>
  </div>;
}

export function Overview({ stats, loading, error, rows, visibleIds, onNavigate, generatedAt }: { stats: Record<string, unknown>; loading: boolean; error: string; rows: Record<string, unknown>[]; visibleIds: Set<SectionId>; onNavigate: (id: SectionId) => void; generatedAt?: string | undefined }) {
  const cards = getOverviewMetricCards(stats);
  const updated = generatedAt && Number.isFinite(Date.parse(generatedAt)) ? new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(new Date(generatedAt)) : null;
  const coverage = [
    { title: "Revenue & payouts", detail: "Real-money totals are not available from this overview." },
    { title: "Delivery & monetization", detail: "Production campaign billing and notification delivery are not verified here." },
    { title: "Retention & geography", detail: "Historical and geographic trends are not returned." },
    { title: "Live call review", detail: "Hidden listening and recording are not available." },
  ];
  const shortcuts = sections.filter(item => ["users","reports","calls","rooms","revenue-readiness"].includes(item.id) && visibleIds.has(item.id));
  return <div className="overview-content">
    <section className="panel executive-board" aria-label="Current operational metrics">
      <div className="executive-heading"><div><span className="panel-kicker">EXECUTIVE SNAPSHOT</span><h2>Operations at a glance</h2><p>Current operational data from the secured Admin API.</p></div><div className="snapshot-meta"><span className={`snapshot-status ${error ? "is-unavailable" : loading ? "is-loading" : "is-live"}`}><span />{error ? "Snapshot unavailable" : loading ? "Refreshing snapshot" : "Live API snapshot"}</span><small>{updated ? `Updated ${updated}` : "Timestamp not returned"}</small></div></div>
      {error && <div className="notice notice-error" role="status"><span className="notice-icon">!</span><div><strong>Live data unavailable</strong><p>{error}</p></div></div>}
      <dl className="metric-board">{cards.map((card,index)=><div className="metric-cell" key={card.key}><dt><span className={`stat-mark stat-mark-${index+1}`}><Icon name={card.icon} size={17}/></span>{card.label}</dt><dd>{loading?<span className="skeleton skeleton-value"/>:error?"—":displayValue(card.value,card.label)}</dd><small>{error?"Unavailable":loading?"Loading":card.value===undefined||card.value===null?"Metric not returned":"Current API value"}</small></div>)}</dl>
    </section>
    <section className="panel operations-board"><div className="panel-heading"><div><span className="panel-kicker">OPERATIONS</span><h2>Work queues</h2><p>Jump directly to the records you are permitted to review.</p></div></div>
      <div className="operations-layout"><div className="operation-queue"><span className="panel-kicker">TRUST &amp; SAFETY</span><strong>{loading||error?"—":displayValue(stats.pendingReports,"pendingReports")}</strong><span>Reports open or in review</span>{visibleIds.has("reports")?<button className="button button-secondary" onClick={()=>onNavigate("reports")}>Open safety queue <Icon name="arrow-right" size={15}/></button>:null}</div>
      <div className="operations-links">{shortcuts.map(item=><button className="operation-link" key={item.id} onClick={()=>onNavigate(item.id)}><span className="quick-icon"><Icon name={item.icon} size={18}/></span><span><strong>{item.label}</strong><small>{item.description}</small></span><Icon name="arrow-right" size={16}/></button>)}</div></div>
      {rows.length>0&&!loading&&!error?<div className="activity-feed"><h3>Recent operational activity</h3><DataTable rows={rows.slice(0,6)}/></div>:<p className="board-note">{error?"Activity is unavailable while the snapshot cannot load.":"Historical activity and charts are not returned by the overview endpoint."}</p>}
    </section>
    <section className="panel coverage-panel"><div className="panel-heading"><div><span className="panel-kicker">DATA COVERAGE</span><h2>Integration readiness</h2><p>Unavailable data is not replaced with sample values.</p></div></div><div className="coverage-list">{coverage.map(item=><div key={item.title}><strong>{item.title}</strong><span>{item.detail}</span><span className="account-status account-neutral">Not available</span></div>)}</div></section>
  </div>;
}
function DataSection({ section, loading, error, rows, page, pageSize, total, totals, onPage, token, canReview, canManageSupport, memberFilters, onMemberFilters, onRefresh }: { section: Section; loading: boolean; error: string; rows: Record<string, unknown>[]; page: number; pageSize: number; total: number; totals: Record<string, unknown>; onPage: (page: number) => void; token: string; canReview: boolean; canManageSupport: boolean; memberFilters: AdminMemberFilters; onMemberFilters: (filters: AdminMemberFilters) => void; onRefresh: () => void }) {
  const totalPages = Math.max(1, Math.ceil(total / Math.max(1, pageSize)));
  return <section className="panel data-panel"><div className="panel-heading"><div><span className="panel-kicker">{section.label.toUpperCase()}</span><h2>{section.label} records</h2><p>Records returned by the secured admin API.</p></div><span className="record-count">{loading ? "Loading" : error ? "Unavailable" : `${total} ${total === 1 ? "record" : "records"}`}</span></div>
    {error && <div className="notice notice-error data-error" role="status"><span className="notice-icon">!</span><div><strong>Data unavailable</strong><p>{error}</p></div></div>}
    {section.id === "finance" && <div className="notice data-error"><span className="notice-icon">i</span><div><strong>Local simulation · DEMO_UCOINS</strong><p>These ledger credits have no cash value. They cannot be purchased, redeemed, or paid out.</p></div></div>}
    {section.id === "finance" && Object.keys(totals).length > 0 && <div className="finance-summary">{Object.entries(totals).map(([key, value]) => <div className="finance-stat" key={key}><span>{key.replace(/([A-Z])/g, " $1").replace(/[_-]/g, " ")}</span><strong>{displayValue(value, key)}</strong><small>UCoins ledger · no cash value</small></div>)}</div>}
    {section.id === "users" ? <MemberSearchForm filters={memberFilters} onApply={onMemberFilters} /> : null}
    {loading ? <div className="loading-large"><span className="spinner spinner-dark" /> Loading {section.label.toLowerCase()}…</div> : rows.length ? section.id === "users" ? <MembersQueue rows={rows} token={token} canReview={canReview} onRefresh={onRefresh} /> : section.id === "creators" ? <CreatorQueue rows={rows} token={token} canReview={canReview} onRefresh={onRefresh} /> : section.id === "reports" ? <ReportQueue rows={rows} token={token} canReview={canReview} onRefresh={onRefresh} /> : section.id === "contact" || section.id === "deletions" ? <PublicRequestQueue kind={section.id === "contact" ? "contact-inquiries" : "account-deletion-requests"} rows={rows} token={token} canManage={canManageSupport} onRefresh={onRefresh} /> : <DataTable rows={rows} /> : <EmptyState title={error ? "Endpoint not available" : `No ${section.label.toLowerCase()} yet`} detail={error ? "The API could not provide records. Check connectivity or access and retry." : "When the API returns records, they will appear here."} icon={section.icon} />}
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
      setSaveNotice("Spin & Win settings saved.");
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
      <div className="panel-heading"><div><span className="panel-kicker">REWARD POLICY</span><h2>Spin &amp; Win configuration</h2><p>Set reward eligibility, cooldown and weighted outcomes.</p></div><span className="spin-demo-tag">DEMO_UCOINS · no cash value</span></div>
      {configError ? <div className="notice notice-error" role="alert"><span className="notice-icon">!</span><div><strong>Configuration unavailable</strong><p>{configError}</p></div></div> : null}
      {configLoading ? <div className="loading-large"><span className="spinner spinner-dark" /> Loading reward configuration…</div> : config ? <form className="spin-config-form" onSubmit={(event) => void save(event)}>
        <div className="spin-config-fields">
          <label className="spin-enabled"><input type="checkbox" checked={enabled} onChange={(event) => { setEnabled(event.target.checked); setSaveNotice(""); }} /><span><strong>Reward claims enabled</strong><small>Applies to non-redeemable reward claims.</small></span></label>
          <label className="spin-cooldown">Cooldown hours<input type="number" min={1} max={8760} step={1} value={cooldownHours} onChange={(event) => { setCooldownHours(event.target.value); setSaveNotice(""); }} /></label>
        </div>
        <div className="spin-reward-heading"><div><strong>Reward outcomes</strong><small>Chance shares total exactly 100.00%. One 0-credit Better Luck outcome is allowed.</small></div><button className="button button-quiet" type="button" disabled={rewards.length >= 20} onClick={() => { setRewards((current) => [...current, newSpinRewardDraft(current.length ? Math.max(...current.map((reward) => Number(reward.sortOrder) || 0)) + 1 : 0)]); setSaveNotice(""); }}>Add outcome</button></div>
        <div className="spin-reward-list">{rewards.map((reward, index) => <div className="spin-reward-row" key={reward.draftKey}>
          <label>Display name<input aria-label={`Outcome ${index + 1} display name`} type="text" maxLength={80} value={reward.displayName} onChange={(event) => updateReward(index, "displayName", event.target.value)} /></label>
          <label>Wheel color<input aria-label={`Outcome ${index + 1} color`} className="spin-color-input" type="color" value={/^#[\da-f]{6}$/i.test(reward.color) ? reward.color : "#EC008C"} onChange={(event) => updateReward(index, "color", event.target.value)} /></label>
          <label>Sort order<input aria-label={`Outcome ${index + 1} sort order`} type="number" min={0} max={10000} step={1} value={reward.sortOrder} onChange={(event) => updateReward(index, "sortOrder", event.target.value)} /></label>
          <label>{reward.credits === "0" ? `${reward.displayName || "Better Luck"} · DEMO_UCOINS` : "UCoins"}<input aria-label={`Outcome ${index + 1} UCoins`} type="number" min={0} max={2_000_000_000} step={1} value={reward.credits} onChange={(event) => updateReward(index, "credits", event.target.value)} />{reward.credits === "0" ? <small className="spin-zero-reward-note">No credits awarded</small> : null}</label>
          <label>Chance (%)<input aria-label={`Outcome ${index + 1} chance percent`} type="number" min={0.01} max={100} step={0.01} value={reward.percent} onChange={(event) => updateReward(index, "percent", event.target.value)} /></label>
          <span className="spin-basis-points">{parsePercentBasisPoints(reward.percent) === null ? "— bp" : `${parsePercentBasisPoints(reward.percent)} bp`}</span>
          <button className="button button-quiet spin-remove" type="button" aria-label={`Remove outcome ${index + 1}`} disabled={rewards.length <= 1} onClick={() => { setRewards((current) => current.filter((_, itemIndex) => itemIndex !== index)); setSaveNotice(""); }}>Remove</button>
        </div>)}</div>
        <div className={`spin-probability-total ${validationError ? "invalid" : "valid"}`}><span>Total probability</span><strong>{(totalBasisPoints / 100).toFixed(2)}%</strong><small>{Math.round(totalBasisPoints)} / 10,000 basis points</small></div>
        {validationError ? <div className="notice notice-error spin-form-message" role="alert"><span className="notice-icon">!</span><div><strong>Review configuration</strong><p>{validationError}</p></div></div> : null}
        {saveError ? <div className="notice notice-error spin-form-message" role="alert"><span className="notice-icon">!</span><div><strong>Settings not saved</strong><p>{saveError}</p></div></div> : null}
        {saveNotice ? <div className="notice spin-success" role="status"><span className="notice-icon">✓</span><div><strong>Saved</strong><p>{saveNotice}</p></div></div> : null}
        <div className="spin-save-row"><small>Last updated {displayValue(config.updatedAt, "updatedAt")}. Saving updates reward policy.</small><button className="button button-primary" type="submit" disabled={saving || Boolean(validationError) || !config}>{saving ? "Saving…" : "Save configuration"}</button></div>
      </form> : null}
    </section>

    <section className="panel data-panel spin-claims-panel">
      <div className="panel-heading"><div><span className="panel-kicker">CLAIM ACTIVITY</span><h2>Spin &amp; Win claims</h2><p>Server-recorded reward claims; credits have no cash value.</p></div><span className="record-count">{claimsLoading ? "Loading" : claimsError ? "Unavailable" : `${claims?.total ?? 0} claims`}</span></div>
      <form className="spin-claim-filter" onSubmit={applyClaimFilter}>
        <label>Filter by member UUID<input value={userIdInput} maxLength={36} onChange={(event) => setUserIdInput(event.target.value)} placeholder="Optional member UUID" /></label>
        <button className="button button-primary" type="submit">Apply filter</button><button className="button button-quiet" type="button" onClick={clearClaimFilter}>Clear</button>
      </form>
      {filterError ? <div className="notice notice-error" role="alert"><span className="notice-icon">!</span><div><strong>Invalid member filter</strong><p>{filterError}</p></div></div> : null}
      {claimsError ? <div className="notice notice-error" role="alert"><span className="notice-icon">!</span><div><strong>Claim activity unavailable</strong><p>{claimsError}</p></div></div> : null}
      {claimsLoading ? <div className="loading-large"><span className="spinner spinner-dark" /> Loading claim activity…</div> : claimsError ? null : claims?.items.length ? <div className="table-scroll"><table><thead><tr><th>Claimed</th><th>Member</th><th>Reward</th><th>Claim ID</th></tr></thead><tbody>{claims.items.map((claim) => <SpinClaimRow key={claim.id} claim={claim} />)}</tbody></table></div> : <EmptyState title="No spin claims found" detail={userIdFilter ? "This member has no recorded claims." : "No Spin & Win claims have been recorded yet."} icon="activity" />}
      {!claimsLoading && !claimsError && claims && claims.total > 0 ? <div className="pagination"><span>Showing {firstClaim}–{lastClaim} of {claims.total}</span><div><button type="button" disabled={page <= 1} onClick={() => onPage(page - 1)}>Previous</button><span>Page {page} of {totalPages}</span><button type="button" disabled={page >= totalPages} onClick={() => onPage(page + 1)}>Next</button></div></div> : null}
    </section>
  </div>;
}

function SpinClaimRow({ claim }: { claim: SpinClaim }) {
  return <tr><td>{displayValue(claim.claimedAt, "claimedAt")}</td><td>{claim.user.nickname}<br /><small>{claim.user.id}{claim.user.isDevelopmentSeed ? " · Local test account" : ""}</small></td><td>{claim.credits} UCoins</td><td><code>{claim.id}</code></td></tr>;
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
    if (!reward.credits.trim() || !Number.isSafeInteger(credits) || credits < 0 || credits > 2_000_000_000) return `Outcome ${index + 1} credits must be a whole number from 0 to 2,000,000,000 UCoins.`;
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
    <div className="table-scroll"><table><thead><tr><th>Applicant</th><th>Host name</th><th>Introduction</th><th>Room title</th><th>Language</th><th>Room purpose</th><th>Interests</th><th>Status</th><th>Action</th></tr></thead><tbody>{rows.map((row, index) => <tr key={String(row.id ?? index)}><td>{displayValue(row.nickname, "nickname")}</td><td>{displayValue(row.displayName, "displayName")}</td><td>{displayValue(row.introduction, "introduction")}</td><td>{displayValue(row.plannedRoomTitle,"plannedRoomTitle")}</td><td>{displayValue(row.plannedRoomLanguage,"plannedRoomLanguage")}</td><td>{displayValue(row.plannedRoomPurpose,"plannedRoomPurpose")}</td><td>{Array.isArray(row.plannedRoomInterests)?row.plannedRoomInterests.join(", "):"—"}</td><td>{displayValue(row.status, "status")}</td><td>{row.status === "PENDING" && canReview ? <div className="row-actions"><button className="button button-primary" disabled={Boolean(busyId)} onClick={() => void review(row, "APPROVED")}>{busyId === row.id ? "Saving…" : "Approve"}</button><button className="button button-quiet" disabled={Boolean(busyId)} onClick={() => void review(row, "REJECTED")}>Reject</button></div> : row.status === "PENDING" ? "Review role required" : "—"}</td></tr>)}</tbody></table></div>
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
  const [pendingAccess, setPendingAccess] = useState<{id:string; expectedStatus:"ACTIVE"|"SUSPENDED"; status:"ACTIVE"|"SUSPENDED"; name:string; phone:string} | null>(null);
  const confirmLock = useRef(false);
  const confirmRef = useRef<HTMLDivElement>(null);
  useEffect(() => { if (pendingAccess) confirmRef.current?.focus(); }, [pendingAccess]);
  function askAccess(row: Record<string, unknown>) {
    if (!canReview || typeof row.id !== "string" || (row.status !== "ACTIVE" && row.status !== "SUSPENDED")) return;
    setError(""); setSaved("");
    setPendingAccess({id:row.id,expectedStatus:row.status,status:row.status==="ACTIVE"?"SUSPENDED":"ACTIVE",
      name:displayValue(row.nickname,"nickname"),phone:displayValue(row.phoneMasked,"phoneMasked")});
  }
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
  async function confirmAccess() {
    const action = pendingAccess;
    if (!action || !canReview || confirmLock.current) return;
    confirmLock.current = true;
    setBusyId(action.id); setError(""); setSaved("");
    try {
      const result = await updateAdminUserAccess(action.id, action.status, token, action.expectedStatus);
      setSaved(result.status === "SUSPENDED" ? `Member suspended. ${result.revokedSessions} active session${result.revokedSessions === 1 ? "" : "s"} revoked.` : "Member reactivated. They can sign in again.");
      setPendingAccess(null); onRefresh();
    } catch (cause) {
      setError(cause instanceof AdminApiError ? cause.message : "Could not update member access.");
      setPendingAccess(null); onRefresh();
    } finally { confirmLock.current = false; setBusyId(""); }
  }
  return <>
    {error ? <div className="notice notice-error" role="alert"><span className="notice-icon">!</span><div><strong>Access change not saved</strong><p>{error}</p></div></div> : null}
    {saved ? <div className="notice" role="status"><span className="notice-icon">✓</span><div><strong>Access updated</strong><p>{saved}</p></div></div> : null}
    {pendingAccess ? <div ref={confirmRef} tabIndex={-1} className="access-confirmation" role="region" aria-label="Review member access change">
      <div><span className="panel-kicker">REVIEW ACCESS CHANGE</span><h3>{pendingAccess.status === "SUSPENDED" ? "Suspend account?" : "Restore account access?"}</h3>
      <p><strong>{pendingAccess.name}</strong> · {pendingAccess.phone}</p>
      <p>{pendingAccess.status === "SUSPENDED" ? "Suspension blocks sign-in and revokes active sessions. Account data is retained." : "Restoring access allows sign-in again. Previous sessions stay revoked."}</p></div>
      <div className="row-actions"><button type="button" className="button button-quiet" disabled={Boolean(busyId)} onClick={()=>setPendingAccess(null)}>Cancel</button>
      <button type="button" className={pendingAccess.status==="SUSPENDED"?"button button-danger":"button button-primary"} disabled={Boolean(busyId)} onClick={()=>void confirmAccess()}>{busyId?"Saving…":pendingAccess.status==="SUSPENDED"?"Confirm suspension":"Confirm restoration"}</button></div>
    </div> : null}
    <div className="table-scroll"><table><thead><tr><th>Member</th><th>Phone</th><th>Account</th><th>Access</th><th>Presence</th><th>Created</th><th>Action</th></tr></thead><tbody>{rows.map((row, index) => {
      const status = row.status;
      const canChange = canReview && typeof row.id === "string" && (status === "ACTIVE" || status === "SUSPENDED");
      const createdAt = typeof row.createdAt === "string" ? new Date(row.createdAt).toLocaleDateString() : "—";
      return <Fragment key={String(row.id ?? index)}><tr><td className="member-name"><strong>{displayValue(row.nickname, "nickname")}</strong></td><td>{displayValue(row.phoneMasked, "phoneMasked")}</td><td>{row.isDevelopmentSeed === true ? "Local test" : "Member"}</td><td><span className={`account-status ${status==="ACTIVE"?"account-active":status==="SUSPENDED"?"account-suspended":"account-neutral"}`}>{status==="ACTIVE"?"Active":status==="SUSPENDED"?"Suspended":status==="DELETION_PENDING"?"Deletion pending":displayValue(status,"status")}</span></td><td>{displayValue(row.presencePreference, "presencePreference")}{typeof row.presencePreferenceExpiresAt === "string" ? <small> · until {new Date(row.presencePreferenceExpiresAt).toLocaleString()}</small> : null}</td><td>{createdAt}</td><td><div className="row-actions">{canReview && typeof row.id === "string" ? <button className="button button-quiet" onClick={() => void toggleDetails(row.id as string)} aria-expanded={detailId === row.id}>{detailId === row.id ? "Hide details" : "Details"}</button> : null}{canChange ? <>
        <button className="button button-quiet" disabled={Boolean(busyId) || Boolean(pendingAccess)} onClick={() => askAccess(row)}>{busyId === row.id ? "Saving…" : status === "ACTIVE" ? "Suspend account" : "Restore access"}</button>
      </> : status === "DELETION_PENDING" ? <span>Deletion pending</span> : null}</div></td></tr>{detailId === row.id ? <tr className="member-detail-row"><td colSpan={7}>{detailLoading ? <p>Loading member details…</p> : detailError ? <div className="inline-error" role="alert">{detailError}</div> : detail?.id === row.id ? <MemberDetail detail={detail} /> : null}</td></tr> : null}</Fragment>;
    })}</tbody></table></div>
  </>;
}

function MemberDetail({ detail }: { detail: Record<string, unknown> }) {
  const activity = isRecord(detail.activity) ? detail.activity : {};
  const accessHistory = Array.isArray(detail.accessHistory) ? detail.accessHistory.filter(isRecord) : [];
  return <div className="member-detail"><div><h3>Member details</h3><p>{displayValue(detail.phoneMasked, "phoneMasked")} · Joined {typeof detail.createdAt === "string" ? new Date(detail.createdAt).toLocaleDateString() : "—"} · Last seen {typeof detail.lastSeenAt === "string" ? new Date(detail.lastSeenAt).toLocaleString() : "Not recorded"} · Presence {displayValue(detail.presencePreference, "presencePreference")}{typeof detail.presencePreferenceExpiresAt === "string" ? ` until ${new Date(detail.presencePreferenceExpiresAt).toLocaleString()}` : ""}</p><div className="member-activity">{Object.entries(activity).map(([key, value]) => <span key={key}><strong>{displayValue(value, key)}</strong>{key.replace(/([A-Z])/g, " $1").toLowerCase()}</span>)}</div></div><div><h4>Recent access decisions</h4>{accessHistory.length ? <ul>{accessHistory.map((entry, index) => <li key={`${String(entry.action)}-${index}`}><strong>{displayValue(entry.action, "action")}</strong><span>{typeof entry.createdAt === "string" ? new Date(entry.createdAt).toLocaleString() : "—"}</span><small>{displayValue(entry.administrator, "administrator")} · {displayValue(entry.administratorRole, "role")}</small></li>)}</ul> : <p>No access changes recorded.</p>}</div></div>;
}

export function DataTable({ rows }: { rows: Record<string, unknown>[] }) {
  const keys = Array.from(new Set(rows.flatMap(row=>Object.keys(row))));
  const preferred = ["nickname","displayName","phoneMasked","status","action","mode","provider","category","title","language","createdAt","startedAt","endedAt","updatedAt","durationSeconds","connectedDurationSeconds","credits","amount","targetType","administratorRole","id"];
  const safe = keys.filter(key=>!/password|secret|tokenHash|credential|rawPhone|phoneE164|privateKey|accessToken|refreshToken|otpCode|verificationCode/i.test(key));
  const columns = [...preferred.filter(key=>safe.includes(key)), ...safe.filter(key=>!preferred.includes(key))].slice(0,10);
  const heading=(key:string)=>key.replace(/([A-Z])/g," $1").replace(/[_-]/g," ").replace(/^./,char=>char.toUpperCase());
  function cell(value:unknown,key:string) {
    if (typeof value==="string" && /At$/.test(key) && Number.isFinite(Date.parse(value))) return new Intl.DateTimeFormat(undefined,{dateStyle:"medium",timeStyle:"short"}).format(new Date(value));
    if (typeof value==="string" && key==="status") return <span className={`account-status ${value==="ACTIVE"||value==="LIVE"||value==="APPROVED"?"account-active":value==="SUSPENDED"||value==="REJECTED"?"account-suspended":"account-neutral"}`}>{value.replace(/_/g," ")}</span>;
    return displayValue(value,key);
  }
  if (!columns.length) return <EmptyState title="No fields returned" detail="The API returned records without displayable fields." icon="activity" />;
  return <div className="table-scroll"><table><caption className="sr-only">Records returned by the secured Admin API</caption><thead><tr>{columns.map(column=><th scope="col" key={column}>{heading(column)}</th>)}</tr></thead><tbody>{rows.map((row,index)=><tr key={String(row.id??row.userId??row.callId??index)}>{columns.map(column=><td key={column}>{cell(row[column],column)}</td>)}</tr>)}</tbody></table></div>;
}

function EmptyState({ title, detail, icon }: { title: string; detail: string; icon: IconName }) {
  return <div className="empty-state"><div className="empty-icon"><Icon name={icon} size={18} /></div><strong>{title}</strong><p>{detail}</p></div>;
}

export default function App() {
  const [session, setSession] = useState<AdminSession | null>(null);
  const [loginNotice, setLoginNotice] = useState("");
  const [theme, setTheme] = useAdminTheme();
  const signOut = useMemo(() => () => setSession(null), []);
  const passwordChanged = useMemo(() => () => {
    setLoginNotice("Your previous admin session has been revoked. Sign in again with your new password.");
    setSession(null);
  }, []);
  return session
    ? <AdminApp session={session} onSignOut={signOut} onPasswordChanged={passwordChanged} theme={theme} onThemeChange={setTheme} />
    : <Login notice={loginNotice} onSignedIn={(next) => { setLoginNotice(""); setSession(next); }} />;
}
