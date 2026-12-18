# UOkay public website

This is UOkay’s informational and marketing website. The consumer experience stays in the Android and iOS app. This package contains no consumer login, profiles, chat, rooms, calls, matchmaking, wallet, or transaction history. The secured admin portal remains in `apps/admin`.

## Shared brand system

Use the same approved palette as the mobile Welcome screen. The public-site stylesheet mirrors the canonical mobile color roles as CSS custom properties in `src/styles.css`. Keep brand actions pink, secondary emphasis electric blue, restrained decoration purple, page surfaces light, and text navy. Header, footer, and in-page brand marks use the original transparent UOkay logo assets copied from `apps/mobile/assets`, with contain scaling to preserve their proportions. Do not recreate the scripted logo with typed text, CSS shapes, or the app icon.

## Local development

From the repository root:

```powershell
pnpm --filter @uokay/website dev
pnpm --filter @uokay/website build
pnpm --filter @uokay/website typecheck
```

## Configuration

Set these values in the website build environment when available:

- `VITE_PUBLIC_SITE_URL`: verified canonical public origin, used to generate `robots.txt` sitemap reference and absolute sitemap entries. Without it, the website does not publish a guessed domain.
- `VITE_PUBLIC_API_URL`: public API origin. Forms post to `/public/contact-inquiries` and `/public/account-deletion-requests` relative to this origin; if omitted, they use the website origin.
- `VITE_SUPPORT_EMAIL`: optional verified support email displayed on the Contact page. When absent, the page says that contact information is not configured.

The contact form includes native browser field validation, length checks, status feedback, and a honeypot field. Client-side controls are not spam protection by themselves: the API must validate input, rate-limit requests, protect against automated abuse, and avoid logging sensitive form contents. The API endpoints are integration contracts only; this frontend does not implement their backend or claim requests succeed when the endpoints are unavailable.

## Pages

- `/` home
- `/about`
- `/contact`
- `/community-guidelines`
- `/privacy`
- `/terms`
- `/help`
- `/refunds`
- `/account-deletion`
- `/download`

Unknown URLs and legacy consumer paths lead to the Download App page. Store actions remain labelled Coming Soon until verified Play Store and App Store URLs are supplied.

Privacy, terms, refund, and community guideline text is draft content and requires product, safety, and legal review before production publication. Confirm the host and deployment rewrite rules preserve these client-side public routes.
