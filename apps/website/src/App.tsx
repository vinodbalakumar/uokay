import { useEffect, useState, type FormEvent } from "react";

type Page = "home" | "about" | "contact" | "community-guidelines" | "privacy" | "terms" | "help" | "refunds" | "account-deletion" | "download";
type FormState = { status: "idle" | "sending" | "success" | "error"; message: string };

const pages: { path: Page; label: string; title: string; description: string }[] = [
  { path: "home", label: "Home", title: "UOkay — make room for a good conversation", description: "Meet through thoughtful audio and video conversations in an adults-only community." },
  { path: "about", label: "About", title: "About UOkay", description: "Why UOkay makes space for real voices, new perspectives, and respectful connection." },
  { path: "community-guidelines", label: "Our community", title: "UOkay Community Guidelines", description: "The standards that help make UOkay conversations respectful, safe, and welcoming for adults." },
  { path: "help", label: "Help & FAQs", title: "Help and frequently asked questions", description: "Find answers about UOkay, account safety, calls, and getting support." },
  { path: "contact", label: "Contact", title: "Contact UOkay", description: "Send a question to the UOkay team using the support contact form." },
  { path: "download", label: "Download", title: "Get the UOkay app", description: "UOkay is made for Android and iPhone. Store availability will be announced here." },
  { path: "privacy", label: "Privacy", title: "UOkay Privacy Policy", description: "Learn how UOkay handles personal information, permissions, privacy, and account deletion." },
  { path: "terms", label: "Terms", title: "UOkay Terms of Use", description: "Read the terms for using UOkay and participating in its community." },
  { path: "refunds", label: "Refunds", title: "Refund and Cancellation Policy", description: "Information about digital purchases, cancellations, and refund requests for UOkay." },
  { path: "account-deletion", label: "Delete account", title: "Request UOkay account deletion", description: "Learn how to request deletion of your UOkay account and associated information." },
];

const supportEmail = import.meta.env.VITE_SUPPORT_EMAIL?.trim();
const apiOrigin = import.meta.env.VITE_PUBLIC_API_URL?.replace(/\/$/, "") ?? "";
const siteOrigin = import.meta.env.VITE_PUBLIC_SITE_URL?.replace(/\/$/, "") ?? "";

function pathPage(pathname: string): Page {
  const part = pathname.replace(/\/+$/, "").split("/").pop() || "home";
  if (["login", "register", "auth", "profile", "connect", "discovery", "discover", "calls", "call", "rooms", "room", "wallet", "coins", "chat", "messages", "recents", "history", "home-app"].includes(part)) return "download";
  const found = pages.find(page => page.path === part);
  return found?.path ?? (part === "home" ? "home" : "download");
}

function Brand({ footer = false }: { footer?: boolean }) {
  return <a className={`brand${footer ? " brand-footer" : ""}`} href="/" aria-label="UOkay home"><img src={footer ? "/uokay-logo-dark.png" : "/uokay-logo-light.png"} alt="UOkay" /></a>;
}

function StoreButton({ store }: { store: "Google Play" | "App Store" }) {
  return <div className="store-button" aria-label={`${store}, coming soon`}><span className="store-symbol" aria-hidden="true">{store === "Google Play" ? "▶" : "●"}</span><span><small>{store === "Google Play" ? "GET IT ON" : "COMING SOON ON"}</small><strong>{store}</strong></span><span className="coming-soon">Coming soon</span></div>;
}

function Header({ page }: { page: Page }) {
  const [menuOpen, setMenuOpen] = useState(false);
  useEffect(() => setMenuOpen(false), [page]);
  return <header className="site-header"><div className="nav-wrap"><Brand /><button className="menu-toggle" type="button" aria-expanded={menuOpen} aria-controls="site-nav" onClick={() => setMenuOpen(value => !value)}><span className="sr-only">{menuOpen ? "Close" : "Open"} navigation menu</span><span /><span /><span /></button><nav id="site-nav" className={menuOpen ? "nav-links nav-open" : "nav-links"} aria-label="Main navigation">
    <a className={page === "about" ? "nav-active" : ""} href="/about">About</a><a className={page === "community-guidelines" ? "nav-active" : ""} href="/community-guidelines">Community</a><a className={page === "help" ? "nav-active" : ""} href="/help">Help</a><a className={page === "contact" ? "nav-active" : ""} href="/contact">Contact</a><a className="nav-cta" href="/download">Get the app <span aria-hidden="true">↗</span></a>
  </nav></div></header>;
}

function Footer() {
  return <footer className="site-footer"><div className="footer-main"><div className="footer-brand"><Brand footer /><p>Good conversations begin when people feel welcome, heard, and in control.</p><p className="adult-note"><span aria-hidden="true">18+</span> An adults-only community</p></div><div className="footer-column"><h2>Explore</h2><a href="/about">About UOkay</a><a href="/download">Download the app</a><a href="/community-guidelines">Community guidelines</a></div><div className="footer-column"><h2>Support</h2><a href="/help">Help & FAQs</a><a href="/contact">Contact us</a><a href="/account-deletion">Account deletion</a><a href="/refunds">Refunds & cancellations</a></div><div className="footer-column"><h2>Legal</h2><a href="/privacy">Privacy policy</a><a href="/terms">Terms of use</a></div></div><div className="footer-bottom"><span>© {new Date().getFullYear()} UOkay. All rights reserved.</span><span>Made for more thoughtful conversations.</span></div></footer>;
}

function PhonePreview() {
  return <div className="preview-stage" aria-hidden="true"><div className="preview-glow" /><div className="phone phone-back"><div className="phone-notch" /><div className="phone-screen back-screen"><span className="tiny-eyebrow">UOKAY · CONNECT</span><div className="tiny-profile"><span className="tiny-avatar avatar-two">A</span><span><b>Meet someone new</b><small>Available for a conversation</small></span></div><div className="tiny-call" /><div className="tiny-card" /><div className="tiny-card short" /></div></div><div className="phone phone-front"><div className="phone-notch" /><div className="phone-screen"><div className="preview-top"><img className="mini-logo" src="/uokay-logo-light.png" alt="" /><span className="mini-pill">18+</span></div><div className="preview-greeting">A good conversation<br /><b>starts here.</b></div><div className="preview-caption">Choose how you’d like to connect today.</div><div className="preview-call preview-audio"><span className="round-icon">◖</span><span><b>Audio call</b><small>Listen, share, connect</small></span><span className="arrow">→</span></div><div className="preview-call preview-video"><span className="round-icon">▣</span><span><b>Video call</b><small>Meet face to face</small></span><span className="arrow">→</span></div><div className="preview-safety"><span>✦</span> Respectful by design</div><div className="preview-tabs"><i>⌂</i><i>⌕</i><i>◉</i><i>◷</i></div></div></div><div className="floating-note"><span className="live-dot" /> Meet at your own pace</div></div>;
}

function Home() {
  return <><section className="hero"><div className="hero-orb orb-one" /><div className="hero-orb orb-two" /><div className="hero-inner"><div className="hero-copy"><span className="eyebrow"><span className="eyebrow-line" /> A little more human</span><h1>Good conversations<br />start with <em>hello.</em></h1><p>UOkay brings adults together for open, respectful audio and video conversations. Meet a new perspective, share a laugh, and see where a good conversation goes.</p><div className="hero-actions"><a className="button button-primary" href="/download">Discover UOkay <span aria-hidden="true">↗</span></a><a className="text-link" href="/about">Get to know us <span aria-hidden="true">→</span></a></div><div className="hero-trust"><span className="trust-icon">18+</span><span>Adults only</span><span className="trust-divider" /><span>Built around choice and respect</span></div></div><PhonePreview /></div><div className="hero-swoosh" /></section>
    <section className="intro section-wrap"><div className="section-kicker">A better way to connect</div><div className="intro-grid"><h2>Less scrolling.<br /><span>More listening.</span></h2><div><p className="lead">Some of the best connections begin with a voice, a question, and a little curiosity.</p><p>UOkay is a mobile-first place to meet through real-time conversation. Find the kind of connection that feels right to you, and take part on your own terms.</p><a className="arrow-link" href="/about">More about UOkay <span aria-hidden="true">→</span></a></div></div></section>
    <section className="feature-band"><div className="section-wrap"><div className="section-heading"><div><div className="section-kicker">A conversation, your way</div><h2>Hear the difference.</h2></div><p>Choose how you show up. Every feature starts with clear choices and respect for the person on the other end.</p></div><div className="feature-grid"><article className="feature-item"><div className="feature-icon icon-audio" aria-hidden="true">◖</div><h3>Audio that feels easy</h3><p>Start with a voice and a conversation. No pressure to be anything but yourself.</p></article><article className="feature-item"><div className="feature-icon icon-video" aria-hidden="true">▣</div><h3>Video when you’re ready</h3><p>Connect face to face when you want to. You stay in control of when video is on.</p></article><article className="feature-item"><div className="feature-icon icon-safety" aria-hidden="true">✦</div><h3>Respect comes first</h3><p>Clear community standards, reporting, and blocking help you shape your experience.</p></article></div></div></section>
    <section className="community-callout section-wrap"><div className="callout-art" aria-hidden="true"><div className="callout-ring ring-a" /><div className="callout-ring ring-b" /><div className="callout-heart">♡</div></div><div className="callout-copy"><div className="section-kicker">For grown-up conversations</div><h2>A community feels better when everyone belongs.</h2><p>UOkay is for adults 18 and older. We ask everyone to treat other people with kindness, respect boundaries, and speak up when something doesn’t feel right.</p><a className="arrow-link" href="/community-guidelines">Read our community guidelines <span aria-hidden="true">→</span></a></div></section>
    <section className="download-strip"><div className="download-strip-inner"><div><div className="section-kicker">Your next good conversation</div><h2>UOkay, when you are.</h2><p>We’re getting the app ready for its store launch.</p></div><div className="store-row"><StoreButton store="Google Play" /><StoreButton store="App Store" /></div></div></section></>;
}

function PageHero({ eyebrow, title, intro }: { eyebrow: string; title: string; intro: string }) {
  return <section className="page-hero"><div className="page-hero-inner"><div className="section-kicker">{eyebrow}</div><h1>{title}</h1><p>{intro}</p></div><div className="page-hero-shape" aria-hidden="true" /></section>;
}

function About() {
  return <><PageHero eyebrow="The idea behind UOkay" title="More than a match. A moment that matters." intro="UOkay makes space for adults to meet through genuine conversation, one voice and one perspective at a time." /><main className="content-wrap"><section className="story-grid"><div><div className="section-kicker">Why we’re here</div><h2>Connection can start with a simple question.</h2></div><div><p className="lead">We believe meeting someone new can feel comfortable, human, and full of possibility.</p><p>UOkay is being built as a mobile social communication app for adults. It brings together audio and video conversations, shared rooms, and ways to discover new people, with clear choices about how you participate.</p><p>Our goal is to make it easier to meet beyond your usual circles while keeping respect, personal choice, and community safety at the center.</p></div></section><section className="values-grid"><article><span>01</span><h3>Start with respect</h3><p>Every person deserves a conversation without harassment, pressure, or discrimination.</p></article><article><span>02</span><h3>Stay in control</h3><p>People choose how they connect and can leave, report, or block when they need to.</p></article><article><span>03</span><h3>Keep it human</h3><p>Real voices and thoughtful listening can make a new connection feel more natural.</p></article></section><div className="notice-box"><strong>Still growing</strong><p>UOkay is in development. Some features and store availability are not yet live. We’ll update this website as the mobile app becomes available.</p><a href="/download" className="arrow-link">Get launch updates <span>→</span></a></div></main></>;
}

function Contact() {
  const [state, setState] = useState<FormState>({ status: "idle", message: "" });
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    if (String(data.get("website") || "").trim()) return;
    if (String(data.get("name") || "").trim().length < 2 || String(data.get("subject") || "").trim().length < 3 || String(data.get("message") || "").trim().length < 10) { setState({ status: "error", message: "Enter a name of at least 2 characters, a subject of at least 3 characters, and a message of at least 10 characters." }); return; }
    setState({ status: "sending", message: "Sending your message…" });
    try {
      const response = await fetch(`${apiOrigin}/public/contact-inquiries`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: String(data.get("name")).trim(), email: String(data.get("email")).trim(), subject: String(data.get("subject")).trim(), message: String(data.get("message")).trim(), website: String(data.get("website") || "").trim() }) });
      if (!response.ok) throw new Error(response.status === 429 ? "Too many requests. Please wait a little and try again." : "We couldn’t send your message right now. Please try again later.");
      form.reset(); setState({ status: "success", message: "Your message was received. Thank you for reaching out." });
    } catch (error) { setState({ status: "error", message: error instanceof Error ? error.message : "We couldn’t send your message right now." }); }
  }
  return <><PageHero eyebrow="We’re here to help" title="Talk to the UOkay team." intro="Send a question, share feedback, or let us know how we can help. Fields marked required need to be completed." /><main className="content-wrap form-layout"><form className="contact-form" onSubmit={submit}><label>Your name<input name="name" autoComplete="name" minLength={2} maxLength={120} required /></label><label>Email address<input type="email" name="email" autoComplete="email" minLength={5} maxLength={254} required /></label><label>Subject<input name="subject" minLength={3} maxLength={160} required /></label><label>Message<textarea name="message" rows={6} minLength={10} maxLength={4000} required /></label><label className="honeypot" aria-hidden="true">Leave this field blank<input name="website" tabIndex={-1} autoComplete="off" /></label><button className="button button-primary" type="submit" disabled={state.status === "sending"}>{state.status === "sending" ? "Sending…" : "Send message"}<span aria-hidden="true">→</span></button><p className={`form-status status-${state.status}`} role="status" aria-live="polite">{state.message}</p><p className="form-note">Your details are used to respond to this inquiry. Please don’t include passwords, payment card details, or sensitive health information.</p></form><aside className="contact-aside"><span className="contact-aside-icon" aria-hidden="true">✉</span><h2>Customer support</h2><p>For account and app questions, use this form. We’ll publish a direct support contact when it is configured.</p>{supportEmail ? <a className="support-email" href={`mailto:${supportEmail}`}>{supportEmail}</a> : <p className="config-note"><strong>Support email not configured.</strong><br />Set <code>VITE_SUPPORT_EMAIL</code> to publish a customer support address.</p>}<div className="aside-divider" /><p>Need to close an account? <a href="/account-deletion">Read the deletion instructions</a>.</p></aside></main></>;
}

function AccountDeletion() {
  const [state, setState] = useState<FormState>({ status: "idle", message: "" });
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const form = event.currentTarget; const data = new FormData(form);
    const phoneRaw = String(data.get("accountPhone") || "").trim();
    const accountPhoneE164 = phoneRaw.replace(/[\s().-]/g, "");
    if (phoneRaw && !/^\+[1-9]\d{7,14}$/.test(accountPhoneE164)) { setState({ status: "error", message: "Enter the account phone with its country code, such as +91 98765 43210, or leave it blank." }); return; }
    if (String(data.get("name") || "").trim().length < 2) { setState({ status: "error", message: "Enter the account holder’s name (at least 2 characters)." }); return; }
    if (data.get("confirm") !== "on") { setState({ status: "error", message: "Confirm that you want to request account deletion." }); return; }
    setState({ status: "sending", message: "Submitting your request…" });
    try {
      const response = await fetch(`${apiOrigin}/public/account-deletion-requests`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: String(data.get("name")).trim(), email: String(data.get("email")).trim(), ...(accountPhoneE164 ? { accountPhoneE164 } : {}), ...(String(data.get("message") || "").trim() ? { message: String(data.get("message")).trim() } : {}), website: String(data.get("website") || "").trim() }) });
      if (!response.ok) throw new Error(response.status === 429 ? "Too many requests. Please wait a little and try again." : "We couldn’t submit the request right now. Please try again later.");
      form.reset(); setState({ status: "success", message: "Your deletion request was received. Keep access to your account until the request is verified and processed." });
    } catch (error) { setState({ status: "error", message: error instanceof Error ? error.message : "We couldn’t submit the request right now." }); }
  }
  return <><PageHero eyebrow="Your account, your choice" title="Request account deletion." intro="You can request deletion of your UOkay account here. We’ll need to verify that the request belongs to you before making account changes." /><main className="content-wrap deletion-layout"><div className="prose"><h2>What happens next?</h2><ol><li>Send the request using the email address or phone number associated with your account.</li><li>Keep access to the account until UOkay confirms the request and any identity checks are complete.</li><li>Some information may need to be retained for a limited time where required for safety, dispute resolution, or legal obligations.</li></ol><div className="notice-box"><strong>Prefer the app?</strong><p>If you can sign in, you may also find account controls in the app settings. This public form is available if you can’t access the app.</p></div></div><form className="contact-form" onSubmit={submit}><label>Account holder name<input name="name" autoComplete="name" minLength={2} maxLength={120} required /></label><label>Account email<input type="email" name="email" autoComplete="email" minLength={5} maxLength={254} required /></label><label>Account phone number <span>(optional, include country code)</span><input type="tel" name="accountPhone" autoComplete="tel" maxLength={32} placeholder="+91 98765 43210" /><small>Use international format starting with +. Spaces and punctuation will be removed.</small></label><label>Message <span>(optional)</span><textarea name="message" rows={3} maxLength={1000} /></label><label className="check-label"><input type="checkbox" name="confirm" required /> I confirm I want to request deletion of my UOkay account.</label><label className="honeypot" aria-hidden="true">Leave this field blank<input name="website" tabIndex={-1} autoComplete="off" /></label><button className="button button-primary" type="submit" disabled={state.status === "sending"}>{state.status === "sending" ? "Submitting…" : "Submit deletion request"}<span aria-hidden="true">→</span></button><p className={`form-status status-${state.status}`} role="status" aria-live="polite">{state.message}</p><p className="form-note">Submitting sends the details above to UOkay’s account deletion request endpoint. Don’t include your password.</p></form></main></>;
}

function Community() {
  return <><PageHero eyebrow="A community built on respect" title="Good conversations need good boundaries." intro="These guidelines apply to everyone using UOkay. They are designed to keep people safe, respected, and in control of their experience." /><main className="content-wrap prose legal-draft"><div className="review-banner"><span aria-hidden="true">✦</span><p>Community standards are in development and require legal and safety review before production publication.</p></div><h2>Be 18 or older</h2><p>UOkay is intended only for adults who are at least 18 years old. Don’t misrepresent your age or help someone under 18 use the service.</p><h2>Treat people with respect</h2><p>Harassment, threats, hate, discrimination, stalking, sexual coercion, and repeated unwanted contact are not acceptable. Respect a person’s boundaries and end a conversation when asked.</p><h2>Protect privacy</h2><p>Don’t share another person’s personal information, capture or distribute their image or voice without permission, impersonate someone, or pressure people to move to another service.</p><h2>Keep conversations appropriate</h2><p>Don’t use UOkay to share illegal content, exploit others, spam, scam, solicit, or promote harmful activity. Content and conversations must follow applicable laws and platform rules.</p><h2>Use safety tools</h2><p>You can leave a call, report behavior that concerns you, and block an account. Reports may be reviewed by authorized moderators. Don’t use reporting tools to harass or retaliate against another person.</p><h2>Enforcement</h2><p>UOkay may remove content, limit features, suspend, or terminate accounts in response to serious or repeated violations, subject to applicable law and our final published terms.</p><p>For help with a safety concern, <a href="/contact">contact UOkay</a>. If you are in immediate danger, contact local emergency services.</p></main></>;
}

function Legal({ kind }: { kind: "privacy" | "terms" | "refunds" }) {
  if (kind === "privacy") return <><PageHero eyebrow="Your information and choices" title="Privacy matters in every conversation." intro="This draft explains the privacy topics UOkay intends to address. It is not a final policy and must be reviewed against the live product and applicable law before publication." /><main className="content-wrap prose legal-draft"><ReviewBanner /><h2>Information we may collect</h2><p>Depending on features you use, UOkay may process account details, profile information, language and discovery preferences, device and diagnostic information, support requests, and service activity.</p><h2>Calls and permissions</h2><p>Microphone and camera access are requested when you choose to join an audio or video call. The app uses those permissions to provide the call. This draft makes no claim that calls are recorded or that operating-system screenshot controls are guaranteed.</p><h2>Payments</h2><p>If paid features are introduced, payment details should be handled by the relevant app store or payment provider. UOkay should receive only the information needed to confirm and support a transaction. Final payment flows and retention practices must be documented before launch.</p><h2>Why information is used</h2><p>Information may be used to operate accounts and features, support users, prevent abuse, enforce policies, maintain security, and meet legal obligations. Any analytics, personalization, or sharing practices must be described accurately in the final policy.</p><h2>Retention and deletion</h2><p>UOkay intends to keep information only as long as needed for the purposes described in the final policy, including safety, legal, and dispute obligations. See <a href="/account-deletion">account deletion</a> to submit a request.</p><h2>Your choices and rights</h2><p>Privacy rights depend on where you live. The final policy will explain available access, correction, deletion, and complaint options and how to exercise them.</p><p className="review-note">Before launch, confirm the real database, analytics, call-media, payment, retention, and data-subject request practices with counsel.</p></main></>;
  if (kind === "terms") return <><PageHero eyebrow="Using UOkay" title="A few ground rules for a good conversation." intro="These draft terms describe the intended UOkay service. They need legal review and product-specific details before anyone relies on them." /><main className="content-wrap prose legal-draft"><ReviewBanner /><h2>Eligibility and accounts</h2><p>UOkay is intended for people who are at least 18 years old. Account holders are responsible for keeping account details accurate, protecting access, and reporting suspected misuse.</p><h2>Using the service</h2><p>Use UOkay lawfully and follow the community guidelines. Don’t interfere with the service, violate another person’s rights, or use the app to harass, deceive, exploit, or harm others.</p><h2>Audio, video, and rooms</h2><p>Calls and rooms depend on network access and device permissions. You choose when to join and whether to enable camera or microphone features. Don’t record, redistribute, or use another person’s voice or image without permission.</p><h2>Virtual items and purchases</h2><p>If coins, gifts, or other digital items are offered, they are in-app digital features, not money, stored value, or an investment. Final purchase, expiration, transfer, and refund terms must match the actual app-store and product implementation.</p><h2>Safety and account restrictions</h2><p>UOkay may investigate reports and restrict accounts or features for policy violations, safety risks, or legal requirements. Any appeal and notice process must be described in the final terms.</p><h2>Availability and changes</h2><p>Features may change while UOkay is in development. The final terms will specify governing law, dispute handling, liability limits, and effective date after legal review.</p></main></>;
  return <><PageHero eyebrow="Digital purchases" title="Refunds and cancellations." intro="This page provides preliminary information only. The final policy must match the product, billing provider, and consumer laws where UOkay is offered." /><main className="content-wrap prose legal-draft"><ReviewBanner /><h2>Store purchases</h2><p>Purchases made through Google Play or Apple’s App Store are generally managed by the store where the purchase was completed. Request cancellation or a refund through that store’s support flow where applicable.</p><h2>UOkay support</h2><p>For help locating a transaction or understanding an in-app purchase, <a href="/contact">contact UOkay</a> and include the transaction date and store receipt reference. Never send full card details or passwords.</p><h2>Under review</h2><p>UOkay’s coin, gift, and refund policies are not final. No purchase feature is being offered through this website. The published policy will explain eligibility, timelines, and how local consumer rights apply.</p></main></>;
}

function ReviewBanner() { return <div className="review-banner"><span aria-hidden="true">✦</span><p>Draft information. Legal review required before production publication.</p></div>; }

function Help() {
  const items = [
    ["Is UOkay available to download?", "Not yet. The Android and iOS store links will appear on the download page when the apps are published."],
    ["Who can use UOkay?", "UOkay is an adults-only service intended for people aged 18 and older."],
    ["Can I choose audio or video?", "The mobile app is designed around audio and video conversations. You choose whether to join and when camera features are enabled."],
    ["How do I report or block someone?", "Reporting and blocking are planned as in-app safety tools. If you need help now, contact UOkay through the support form."],
    ["How do I delete my account?", "Use the account deletion request page. A request must be verified before account changes are made."],
    ["Where can I ask about a purchase?", "Use the contact form and include the app-store receipt reference. Do not send payment card numbers or account passwords."],
  ];
  return <><PageHero eyebrow="Help, without the runaround" title="Questions? Start here." intro="Find quick answers about the UOkay app and community. If you still need help, our contact form is open." /><main className="content-wrap help-layout"><div className="faq-list">{items.map(([question, answer]) => <details key={question}><summary>{question}<span aria-hidden="true">＋</span></summary><p>{answer}</p></details>)}</div><aside className="help-card"><span className="contact-aside-icon">✦</span><h2>Still need a hand?</h2><p>Tell us what’s going on and the UOkay team will take a look.</p><a className="button button-primary" href="/contact">Contact support <span>→</span></a><a className="help-secondary" href="/account-deletion">Request account deletion</a></aside></main></>;
}

function Download() {
  return <><PageHero eyebrow="A good conversation is on its way" title="Meet UOkay on mobile." intro="UOkay is being built for Android phones and tablets, iPhone, and iPad. Store availability will be announced here when the apps are ready." /><main className="content-wrap download-page"><div className="download-card"><div className="download-logo"><Brand /></div><h2>Coming soon</h2><p>We’re preparing the UOkay mobile apps for launch. Check back for verified store links.</p><div className="store-row"><StoreButton store="Google Play" /><StoreButton store="App Store" /></div><div className="download-footnote">This website is informational. It does not provide login, calls, rooms, chat, profiles, or other in-app features.</div></div><div className="download-info"><h2>Made for your phone and tablet.</h2><p>The UOkay experience is designed for Android and iOS. This website is a place to learn about the app, find support, and read our community information.</p><a className="arrow-link" href="/community-guidelines">See how we care for the community <span>→</span></a></div></main></>;
}

function App() {
  const [page, setPage] = useState<Page>(() => pathPage(window.location.pathname));
  useEffect(() => {
    const navigate = () => { setPage(pathPage(window.location.pathname)); window.scrollTo(0, 0); };
    window.addEventListener("popstate", navigate);
    const canonicalPath = page === "home" ? "/" : `/${page}`;
    if (window.location.pathname !== canonicalPath) window.history.replaceState({}, "", canonicalPath);
    document.title = pages.find(item => item.path === page)?.title ?? pages[0]!.title;
    const description = pages.find(item => item.path === page)?.description ?? pages[0]!.description;
    document.querySelector('meta[name="description"]')?.setAttribute("content", description);
    document.querySelector('meta[property="og:title"]')?.setAttribute("content", document.title);
    document.querySelector('meta[property="og:description"]')?.setAttribute("content", description);
    if (siteOrigin) {
      let ogUrl = document.querySelector('meta[property="og:url"]');
      if (!ogUrl) { ogUrl = document.createElement("meta"); ogUrl.setAttribute("property", "og:url"); document.head.appendChild(ogUrl); }
      ogUrl.setAttribute("content", `${siteOrigin}${canonicalPath}`);
    }
    return () => window.removeEventListener("popstate", navigate);
  }, [page]);

  useEffect(() => {
    const navigateLink = (event: MouseEvent) => {
      const anchor = (event.target as HTMLElement).closest("a");
      if (!anchor || anchor.target || anchor.origin !== window.location.origin || !anchor.pathname.startsWith("/")) return;
      event.preventDefault();
      const destination = pathPage(anchor.pathname);
      const canonicalPath = destination === "home" ? "/" : `/${destination}`;
      window.history.pushState({}, "", `${canonicalPath}${anchor.search}${anchor.hash}`);
      setPage(destination); window.scrollTo(0, 0);
    };
    document.addEventListener("click", navigateLink);
    return () => document.removeEventListener("click", navigateLink);
  }, []);

  let body;
  switch (page) {
    case "home": body = <Home />; break;
    case "about": body = <About />; break;
    case "contact": body = <Contact />; break;
    case "community-guidelines": body = <Community />; break;
    case "privacy": body = <Legal kind="privacy" />; break;
    case "terms": body = <Legal kind="terms" />; break;
    case "help": body = <Help />; break;
    case "refunds": body = <Legal kind="refunds" />; break;
    case "account-deletion": body = <AccountDeletion />; break;
    case "download": body = <Download />; break;
    default: body = <Home />;
  }
  return <><a className="skip-link" href="#main">Skip to content</a><Header page={page} /><div id="main">{body}</div><Footer /></>;
}

export default App;
