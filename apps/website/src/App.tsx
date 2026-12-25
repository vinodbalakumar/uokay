import { useEffect, useState, type FormEvent } from "react";

type Page = "home" | "about" | "contact" | "community-guidelines" | "privacy" | "terms" | "help" | "refunds" | "account-deletion" | "download";
type FormState = { status: "idle" | "sending" | "success" | "error"; message: string };

const pages: { path: Page; label: string; title: string; description: string }[] = [
  { path: "home", label: "Home", title: "UOkay | Meet new people, make real connections", description: "Learn about UOkay, a mobile app in development for adults, and find contact and account request information." },
  { path: "about", label: "About", title: "About UOkay", description: "Learn about the idea behind UOkay, a mobile app in development for adults." },
  { path: "community-guidelines", label: "Our community", title: "Community guidelines draft | UOkay", description: "The standards that help make UOkay conversations respectful, safe, and welcoming for adults." },
  { path: "help", label: "Help & FAQs", title: "Help and frequently asked questions", description: "Find answers about UOkay and getting support." },
  { path: "contact", label: "Contact", title: "Contact UOkay", description: "Send a question to the UOkay team using the support contact form." },
  { path: "download", label: "Download", title: "UOkay app availability", description: "UOkay is a mobile app in development. Verified store links will be shared here when available." },
  { path: "privacy", label: "Privacy", title: "Privacy information draft | UOkay", description: "Learn how UOkay handles personal information, permissions, privacy, and account deletion." },
  { path: "terms", label: "Terms", title: "Terms draft | UOkay", description: "Read the terms for using UOkay and participating in its community." },
  { path: "refunds", label: "Refunds", title: "Refund information draft | UOkay", description: "Information about digital purchases, cancellations, and refund requests for UOkay." },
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

function AvailabilityNote() {
  return <p className="availability-note" role="status"><span aria-hidden="true" /> Mobile app in development. Verified store links will be shared here when available.</p>;
}

function Header({ page }: { page: Page }) {
  const [menuOpen, setMenuOpen] = useState(false);
  useEffect(() => setMenuOpen(false), [page]);
  return <header className="site-header"><div className="nav-wrap"><Brand /><button className="menu-toggle" type="button" aria-expanded={menuOpen} aria-controls="site-nav" onClick={() => setMenuOpen(value => !value)}><span className="sr-only">{menuOpen ? "Close" : "Open"} navigation menu</span><span /><span /><span /></button><nav id="site-nav" className={menuOpen ? "nav-links nav-open" : "nav-links"} aria-label="Main navigation">
    <a className={page === "about" ? "nav-active" : ""} href="/about" aria-current={page === "about" ? "page" : undefined}>About</a><a className={page === "help" ? "nav-active" : ""} href="/help" aria-current={page === "help" ? "page" : undefined}>Help</a><a className={page === "contact" ? "nav-active" : ""} href="/contact" aria-current={page === "contact" ? "page" : undefined}>Contact</a><a className="nav-cta" href="/download">App availability <span aria-hidden="true">→</span></a>
  </nav></div></header>;
}

function Footer() {
  return <footer className="site-footer"><div className="footer-main"><div className="footer-brand"><Brand footer /><p>Good conversations begin when people feel welcome, heard, and in control.</p><p className="adult-note"><span aria-hidden="true">18+</span> An adults-only community</p></div><div className="footer-column"><h2>Explore</h2><a href="/about">About UOkay</a><a href="/download">App availability</a><a href="/help">Help &amp; FAQs</a></div><div className="footer-column"><h2>Get in touch</h2><a href="/contact">Contact</a><a href="/account-deletion">Account deletion request</a><p>Privacy and community documents are under review and will be linked here when approved.</p></div></div><div className="footer-bottom"><span>&copy; {new Date().getFullYear()} UOkay.</span><span>Made for more thoughtful conversations.</span></div></footer>;
}

function Home() {
  return <main className="home-page"><section className="hero"><div className="hero-inner"><div className="hero-copy"><span className="eyebrow"><span className="eyebrow-line" /> A mobile app in development</span><h1>Meet new people.<br /><em>Make real connections.</em></h1><p>UOkay is being built for adults who want to meet through thoughtful conversation. A voice, a fresh point of view, and the freedom to take part at your own pace.</p><div className="hero-actions"><a className="button button-primary" href="/about">About UOkay <span aria-hidden="true">→</span></a><a className="text-link" href="/contact">Contact the team <span aria-hidden="true">→</span></a></div><div className="hero-trust"><span className="trust-icon">18+</span><span>Adults only</span><span className="trust-divider" /><span>Built around choice and respect</span></div></div><div className="editorial-art" aria-hidden="true"><span className="art-disc" /><span className="art-arc" /><span className="art-petal" /><span className="art-stem" /><span className="art-caption">A new point of view</span></div></div></section>
    <section className="intro section-wrap"><div className="section-kicker">A more human way to meet</div><div className="intro-grid editorial-intro-grid"><h2>Connection can start with a simple question.</h2><div><p className="lead">Some connections begin with a voice, a question, and a little curiosity.</p><p>UOkay is a mobile social app in development. This website introduces the idea and gives you a place to find support and practical information.</p><a className="arrow-link" href="/about">Get to know UOkay <span aria-hidden="true">→</span></a></div></div></section>
    <section className="feature-band"><div className="section-wrap"><div className="section-heading"><div><div className="section-kicker">Made for conversation</div><h2>Connection, on your terms.</h2></div><p>The mobile app is being built around choice, respect, and thoughtful conversation.</p></div><div className="feature-grid principle-grid"><article className="feature-item principle-card"><div className="feature-icon" aria-hidden="true">01</div><h3>Stay curious</h3><p>Make room for new perspectives and the stories behind them.</p></article><article className="feature-item principle-card"><div className="feature-icon" aria-hidden="true">02</div><h3>Choose your pace</h3><p>Personal choice and boundaries should shape how people take part.</p></article><article className="feature-item principle-card"><div className="feature-icon" aria-hidden="true">03</div><h3>Lead with respect</h3><p>Every person deserves to be treated with dignity and care.</p></article></div></div></section>
    <section className="availability-section section-wrap"><div><div className="section-kicker">Made for your phone</div><h2>UOkay is on its way.</h2><p>UOkay is being developed for Android and iOS. Verified store listings will appear here when they are available.</p></div><div className="availability-panel"><AvailabilityNote /><a className="arrow-link" href="/download">See app availability <span aria-hidden="true">→</span></a></div></section></main>;
}

function PageHero({ eyebrow, title, intro }: { eyebrow: string; title: string; intro: string }) {
  return <section className="page-hero"><div className="page-hero-inner"><div className="section-kicker">{eyebrow}</div><h1>{title}</h1><p>{intro}</p></div><div className="page-hero-shape" aria-hidden="true" /></section>;
}

function About() {
  return <><PageHero eyebrow="The idea behind UOkay" title="More than a match. A moment that matters." intro="UOkay is a mobile app in development, shaped around thoughtful conversation and respectful connection for adults." /><main className="content-wrap"><section className="story-grid"><div><div className="section-kicker">Why we’re here</div><h2>Connection can start with a simple question.</h2></div><div><p className="lead">We believe meeting someone new can feel comfortable, human, and full of possibility.</p><p>UOkay is being built as a mobile social app for adults, with conversation at its heart. This website is the place to learn about the idea and find practical support information.</p><p>Our goal is to make it easier to meet beyond your usual circles while keeping respect and personal choice at the center.</p></div></section><section className="values-grid"><article><span>01</span><h3>Start with respect</h3><p>Every person deserves to be treated with dignity and without pressure.</p></article><article><span>02</span><h3>Stay in control</h3><p>Choice and personal boundaries should shape how people take part.</p></article><article><span>03</span><h3>Keep it human</h3><p>Real voices and thoughtful listening can make a new connection feel more natural.</p></article></section><div className="notice-box"><strong>Still growing</strong><p>UOkay is in development. Some features and store availability are not yet live. We’ll update this website as the mobile app becomes available.</p><a href="/download" className="arrow-link">Check app availability <span>→</span></a></div></main></>;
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
  return <><PageHero eyebrow="Support &amp; safety" title="Contact the UOkay team." intro="Get help with your account, share feedback, or tell us about a safety or privacy concern. Fields marked required need to be completed." /><main className="content-wrap form-layout"><form className="contact-form" onSubmit={submit}><label>Your name<input name="name" autoComplete="name" minLength={2} maxLength={120} required /></label><label>Email address<input type="email" name="email" autoComplete="email" minLength={5} maxLength={254} required /></label><label>Subject<input name="subject" minLength={3} maxLength={160} placeholder="Account help, safety report, privacy complaint…" required /></label><label>Message<textarea name="message" rows={6} minLength={10} maxLength={4000} placeholder="Tell us what happened and include relevant dates or an account nickname if needed." required /></label><label className="honeypot" aria-hidden="true">Leave this field blank<input name="website" tabIndex={-1} autoComplete="off" /></label><button className="button button-primary" type="submit" disabled={state.status === "sending"}>{state.status === "sending" ? "Sending…" : "Send message"}<span aria-hidden="true">→</span></button><p className={`form-status status-${state.status}`} role="status" aria-live="polite">{state.message}</p><p className="form-note">Your details are used to respond to this inquiry. Include only information needed for your concern. Never send passwords, one-time codes, payment card details, or private images.</p></form><aside className="contact-aside"><span className="contact-aside-icon" aria-hidden="true">✉</span><h2>How we can help</h2><p><strong>Account and app support.</strong> Ask about account access, features, or technical issues using this form.</p><p><strong>Safety and privacy complaints.</strong> Choose a clear subject and describe the concern. Use the in-app report and block tools where available.</p>{supportEmail ? <a className="support-email" href={`mailto:${supportEmail}`}>{supportEmail}</a> : <p className="config-note">A direct support email has not been published yet. Please use the contact form.</p>}<div className="aside-divider" /><p><strong>Account deletion.</strong> <a href="/account-deletion">Read the deletion instructions and submit a request</a>.</p><p>This form is not an emergency service. If you are in immediate danger, contact local emergency services.</p></aside></main></>;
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
  return <><PageHero eyebrow="Your account, your choice" title="Request account deletion." intro="You can request deletion of your UOkay account here. We’ll need to verify that the request belongs to you before making account changes." /><main className="content-wrap deletion-layout"><div className="prose"><h2>What happens next?</h2><ol><li>Send the request using an email address or phone number associated with your account.</li><li>UOkay will review the request. It does not delete or disable an account automatically.</li><li>Use the contact form if you have a question about your request.</li></ol><div className="notice-box"><strong>UOkay is in development</strong><p>This website provides the public account deletion request form. It does not provide access to an account or delete one automatically.</p></div></div><form className="contact-form" onSubmit={submit}><label>Account holder name<input name="name" autoComplete="name" minLength={2} maxLength={120} required /></label><label>Account email<input type="email" name="email" autoComplete="email" minLength={5} maxLength={254} required /></label><label>Account phone number <span>(optional, include country code)</span><input type="tel" name="accountPhone" autoComplete="tel" maxLength={32} placeholder="+91 98765 43210" /><small>Use international format starting with +. Spaces and punctuation will be removed.</small></label><label>Message <span>(optional)</span><textarea name="message" rows={3} maxLength={1000} /></label><label className="check-label"><input type="checkbox" name="confirm" required /> I confirm I want to request deletion of my UOkay account.</label><label className="honeypot" aria-hidden="true">Leave this field blank<input name="website" tabIndex={-1} autoComplete="off" /></label><button className="button button-primary" type="submit" disabled={state.status === "sending"}>{state.status === "sending" ? "Submitting…" : "Submit deletion request"}<span aria-hidden="true">→</span></button><p className={`form-status status-${state.status}`} role="status" aria-live="polite">{state.message}</p><p className="form-note">Submitting sends the details above to UOkay’s account deletion request endpoint. Don’t include your password.</p></form></main></>;
}

function Community() {
  return <><PageHero eyebrow="A community built on respect" title="Good conversations need good boundaries." intro="These guidelines apply to everyone using UOkay. They are designed to keep people safe, respected, and in control of their experience." /><main className="content-wrap prose legal-draft"><div className="review-banner"><span aria-hidden="true">✦</span><p>Community standards are in development and require legal and safety review before production publication.</p></div><h2>Be 18 or older</h2><p>UOkay is intended only for adults who are at least 18 years old. Don’t misrepresent your age or help someone under 18 use the service.</p><h2>Treat people with respect</h2><p>Harassment, threats, hate, discrimination, stalking, sexual coercion, and repeated unwanted contact are not acceptable. Respect a person’s boundaries and end a conversation when asked.</p><h2>Protect privacy and personal boundaries</h2><p>Do not share another person’s contact details or other personal information without their express permission, impersonate someone, or pressure people to share phone numbers, move to another service, or meet offline. Never record, screenshot, or distribute another person’s voice, image or conversation without all affected participants’ prior, informed and voluntary consent and any other consent required by law.</p><h2>Keep conversations appropriate</h2><p>Don’t use UOkay to share illegal content, exploit others, spam, scam, solicit, or promote harmful activity. Content and conversations must follow applicable laws and platform rules.</p><h2>Use safety tools</h2><p>You can leave a call, report behavior that concerns you, and block an account. Reports may be reviewed by authorized moderators. Don’t use reporting tools to harass or retaliate against another person.</p><h2>Enforcement</h2><p>UOkay may remove content, limit features, suspend, or terminate accounts in response to serious or repeated violations, subject to applicable law and our final published terms.</p><p>For help with a safety concern, <a href="/contact">contact UOkay</a>. If you are in immediate danger, contact local emergency services.</p></main></>;
}

function Legal({ kind }: { kind: "privacy" | "terms" | "refunds" }) {
  if (kind === "privacy") return <><PageHero eyebrow="Draft | not yet approved" title="Privacy information under review." intro="This draft explains the privacy topics UOkay intends to address. It is not a final policy and must be reviewed against the live product and applicable law before publication." /><main className="content-wrap prose legal-draft"><ReviewBanner /><h2>Information we may collect</h2><p>Depending on features you use, UOkay may process account details, profile information, language and discovery preferences, device and diagnostic information, support requests, and service activity.</p><h2>Calls, permissions, and audit</h2><p>Microphone and camera access are requested when you choose to join an audio or video call. The app uses those permissions to provide the call. Call recording is not enabled in the current test build. Call lifecycle metadata, such as participant identifiers, timestamps, mode, status and duration, can be kept for safety, troubleshooting and audit. Reports and support requests may contain information you choose to provide. Any future recording would require separate, transparent consent and applicable legal safeguards. Device permissions are not recording consent.</p><h2>Information you choose to share</h2><p>If you give your phone number or other contact details to another member, that person may use or disclose them outside UOkay. UOkay cannot control how an individual or another service handles information outside the app. Share only what you intend to disclose and never share someone else’s information without permission.</p><h2>Payments</h2><p>If paid features are introduced, payment details should be handled by the relevant app store or payment provider. UOkay should receive only the information needed to confirm and support a transaction. Final payment flows and retention practices must be documented before launch.</p><h2>Why information is used</h2><p>Information may be used to operate accounts and features, support users, prevent abuse, enforce policies, maintain security, and meet legal obligations. Any analytics, personalization, or sharing practices must be described accurately in the final policy.</p><h2>Retention and deletion</h2><p>UOkay intends to keep information only as long as needed for the purposes described in the final policy, including safety, legal, and dispute obligations. See <a href="/account-deletion">account deletion</a> to submit a request.</p><h2>Your choices and rights</h2><p>Privacy rights depend on applicable law. The final policy will explain access, correction, deletion and complaint options and how to exercise them. For privacy, safety or support concerns, use the <a href="/contact">Contact form</a>. Nothing in this draft limits your non-waivable rights or remedies.</p><p className="review-note">Before launch, verify the operator and contact details, privacy and grievance contacts, database, analytics, call-media, payment, retention, data-subject requests and applicable country-specific requirements with counsel.</p></main></>;
  if (kind === "terms") return <><PageHero eyebrow="Draft | not yet approved" title="Terms under review." intro="These draft terms describe the intended UOkay service. They need legal review and product-specific details before anyone relies on them." /><main className="content-wrap prose legal-draft"><ReviewBanner /><h2>Eligibility and accounts</h2><p>UOkay is intended for people who are at least 18 years old. Account holders are responsible for keeping account details accurate, protecting access, and reporting suspected misuse.</p><h2>Using the service</h2><p>Use UOkay lawfully and follow the community guidelines. Don’t interfere with the service, violate another person’s rights, or use the app to harass, deceive, exploit, or harm others.</p><h2>Personal information and off-platform contact</h2><p>Sharing your phone number, social handle, email or other contact details is your choice. Do not pressure anyone to share details, use another service, or meet in person. Share another person’s information only with their express permission. Be cautious: never share one-time codes, passwords, payment details, or send money to someone simply because you met on UOkay.</p><h2>Independent interactions</h2><p>UOkay provides a way for adults to connect. Each person is responsible for their own conduct, communications, and private arrangements. UOkay cannot control or guarantee the safety, identity, intentions, or actions of another person, including communications, transactions, and meetings outside the app. To the extent permitted by law, UOkay is not responsible for independent off-platform conduct merely because people first met here. This does not limit UOkay’s own safety, privacy, or legal obligations, or any rights you cannot lawfully waive.</p><h2>Audio, video, rooms and recording</h2><p>Calls and rooms depend on network access and device permissions. You choose when to join and whether to enable camera or microphone features. Do not record, screenshot, reproduce, or share another person’s voice, image, or conversation without every affected participant’s prior, informed and voluntary consent and any additional consent required by applicable law. Joining a call or granting device permissions is not recording consent. Call recording is not enabled in the current test build; call lifecycle metadata may be kept for safety, troubleshooting and audit.</p><h2>Virtual items and purchases</h2><p>If coins, gifts, or other digital items are offered, they are in-app digital features, not money, stored value, or an investment. Final purchase, expiration, transfer, and refund terms must match the actual app-store and product implementation.</p><h2>Safety, complaints and account restrictions</h2><p>You can leave a call and use supported in-app report and block tools. Use the <a href="/contact">Contact form</a> for safety, privacy or support complaints, and include only necessary information. If you are in immediate danger, contact local emergency services. UOkay may investigate reports and restrict accounts or features for policy violations, safety risks or legal requirements. UOkay remains responsible for handling reports and personal data in accordance with applicable law. The final terms must describe the notice and appeal process.</p><h2>Local laws and your rights</h2><p>Features may change while UOkay is in development. Country-specific consumer, privacy, complaint and dispute requirements must be reviewed before launch. Nothing in this draft removes any non-waivable statutory rights or remedies.</p><p className="review-note">Before publication, verify the operator’s legal name and contact details, relevant grievance officer or privacy contacts, complaint and appeal process, governing law, dispute handling, liability terms and effective date after legal and safety review.</p></main></>;
  return <><PageHero eyebrow="Draft | not yet approved" title="Refund information under review." intro="This page provides preliminary information only. The final policy must match the product, billing provider, and consumer laws where UOkay is offered." /><main className="content-wrap prose legal-draft"><ReviewBanner /><h2>Store purchases</h2><p>Purchases made through Google Play or Apple’s App Store are generally managed by the store where the purchase was completed. Request cancellation or a refund through that store’s support flow where applicable.</p><h2>UOkay support</h2><p>For help locating a transaction or understanding an in-app purchase, <a href="/contact">contact UOkay</a> and include the transaction date and store receipt reference. Never send full card details or passwords.</p><h2>Under review</h2><p>UOkay’s coin, gift, and refund policies are not final. No purchase feature is being offered through this website. The published policy will explain eligibility, timelines, and how local consumer rights apply.</p></main></>;
}

function ReviewBanner() { return <div className="review-banner"><span aria-hidden="true">✦</span><p>Draft information. Legal review required before production publication.</p></div>; }

function Help() {
  const items = [
    ["Is UOkay available to download?", "Not yet. The Android and iOS store links will appear on the download page when the apps are published."],
    ["Who can use UOkay?", "UOkay is an adults-only service intended for people aged 18 and older."],
    ["Can I choose audio or video?", "The app is being designed around conversation. Feature availability will be confirmed when the mobile app is ready."],
    ["How do I report or block someone?", "For help, contact UOkay through the support form. In-app safety features will be described when the app is available."],
    ["How do I delete my account?", "Use the account deletion request page. A request must be verified before account changes are made."],
    ["Where can I ask about a purchase?", "Use the contact form for questions. UOkay is not currently offering purchases through this website."],
  ];
  return <><PageHero eyebrow="Help, without the runaround" title="Questions? Start here." intro="Find quick answers about the UOkay app and community. If you still need help, our contact form is open." /><main className="content-wrap help-layout"><div className="faq-list">{items.map(([question, answer]) => <details key={question}><summary>{question}<span aria-hidden="true">＋</span></summary><p>{answer}</p></details>)}</div><aside className="help-card"><span className="contact-aside-icon">✦</span><h2>Still need a hand?</h2><p>Tell us what’s going on and the UOkay team will take a look.</p><a className="button button-primary" href="/contact">Contact support <span>→</span></a><a className="help-secondary" href="/account-deletion">Request account deletion</a></aside></main></>;
}

function Download() {
  return <><PageHero eyebrow="A good conversation is on its way" title="Meet UOkay on mobile." intro="UOkay is being built for Android phones and tablets, iPhone, and iPad. Store availability will be announced here when the apps are ready." /><main className="content-wrap download-page"><div className="download-card"><div className="download-logo"><Brand /></div><h2>Coming soon</h2><p>We’re preparing the UOkay mobile apps for launch. Check back for verified store links.</p><AvailabilityNote /><div className="download-footnote">This website is informational. It does not provide login, calls, rooms, chat, profiles, or other in-app features.</div></div><div className="download-info"><h2>Made for your phone and tablet.</h2><p>The UOkay experience is designed for Android and iOS. This website is informational and offers support and account request forms.</p><a className="arrow-link" href="/contact">Contact UOkay <span aria-hidden="true">&rarr;</span></a></div></main></>;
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
