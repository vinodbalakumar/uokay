# Public website and support intake

**Status:** Local implementation; production release is not enabled.

## Frontend boundaries

- `apps/mobile` is a React Native app for Android phones/tablets and iPhone/iPad. It has no React Native Web dependency or browser consumer build.
- `apps/website` is a public React/Vite site for About, Contact, Help/FAQ, account deletion requests, and app availability.
- `apps/admin` remains the separate secured operations portal. Consumer login, profiles, matchmaking, calls, rooms, chat, wallet, and transaction screens are not public-site features.
- Legacy consumer web paths are mapped to the public Download App page.

## Shared brand system

The public site uses an editorial Pearl/off-white (`#F9F7FC`), Midnight navy (`#10121F`), soft pink (`#F04491`), electric blue (`#4776FF`), and plum (`#28172E`) palette. Website tokens are local to `apps/website/src/styles.css`; mobile tokens are unchanged. Header and footer use the original scripted UOkay logo assets from the mobile app, preserving their proportions with contain scaling. Follow the [shared UOkay design system](mobile-design-system.md) when adding or updating site pages.

## Public intake endpoints

API base path: `/api/v1`.

| Method and path | Authentication | Payload | Result |
| --- | --- | --- | --- |
| `POST /public/contact-inquiries` | Public | `name` (2–120), `email` (valid, max 254), `subject` (3–160), `message` (10–4000), optional honeypot `website` | `202` with `received` and reference on stored requests |
| `POST /public/account-deletion-requests` | Public | `name`, `email`, optional E.164 `accountPhoneE164`, optional `message` (max 1000), optional honeypot `website` | `202` with received reference; request does not delete or disable an account |

Both endpoints rate-limit to five submissions per source address per rolling hour across both forms. The database stores a keyed HMAC of the source address for this rate limit, not the raw address. A honeypot submission returns a generic receipt without storing a request. Request bodies are validated by Nest's global whitelist and reject unrecognized fields.

Website requests are CORS-allowed only for `PUBLIC_WEB_ORIGIN`; admin browser origins use the separate `ADMIN_WEB_ORIGIN`. Configure comma-separated origins as needed. CORS is not an authorization boundary: admin request queues remain protected by admin JWT and role checks.

## Persistence and admin review

- `ContactInquiry` stores the sender's name, email, subject and message, status, timestamps, and HMAC IP key.
- `AccountDeletionRequest` stores requester name/email, optional UOkay account phone, optional reason, status, timestamps, and HMAC IP key.
- Both tables have status/time and IP/time indexes; deletion requests additionally index email/time. No existing user or financial tables are reset or modified by this migration.
- Staff can review and update requests through `/admin/contact-inquiries` and `/admin/account-deletion-requests`. ADMIN and SUPPORT can read/manage support queues; MODERATOR cannot access these queues. Every status change is written atomically with an admin audit record.
- A public deletion request is only a request. Staff must verify account ownership and review applicable retention obligations before using the authenticated in-app deletion flow or taking any account action.
- No email delivery provider is configured. The website displays a support email only when `VITE_SUPPORT_EMAIL` contains a verified address; otherwise it explains that contact details are not configured.

## Legal and production limits

Privacy, terms, refund, and community text is original draft content with a visible review notice. Direct routes remain available for review, but the public navigation and sitemap omit them until owners approve publication. Legal counsel and product owners must reconcile the drafts with implemented data flows and applicable requirements. Store links are not shown until verified listings exist; the site states that the app is in development. No production host, company address, phone number, support email, store URL, or service statistic is invented.

The intake tables currently have no automated deletion/retention job and there is no email confirmation/verification workflow. Define approved retention periods, notification/delivery, identity verification and deletion handling before production.
