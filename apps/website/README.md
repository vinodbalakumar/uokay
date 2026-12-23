# UOkay public website

This is UOkay’s informational and marketing website. The consumer experience stays in the Android and iOS app. This package contains no consumer login, profiles, chat, rooms, calls, matchmaking, wallet, or transaction history. The secured admin portal remains in `apps/admin`.

## Shared brand system

The public website uses an editorial Pearl/off-white (`#F9F7FC`), Midnight navy (`#10121F`), soft pink (`#F04491`), electric blue (`#4776FF`), and plum (`#28172E`) palette. Website tokens are scoped to this stylesheet; mobile app tokens remain unchanged. Header, footer, and in-page brand marks use the original transparent UOkay logo assets copied from `apps/mobile/assets`, with contain scaling to preserve their proportions. Do not recreate the scripted logo with typed text, CSS shapes, or the app icon.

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
- `/help`
- `/account-deletion`
- `/download`

Unknown URLs and legacy consumer paths lead to the app availability page. There are no store links or public downloads until verified Play Store and App Store listings exist. The app remains in development.

Privacy, terms, refund, and community guideline text is draft content. Those direct paths remain available for internal review but are excluded from public navigation and the generated sitemap until owners approve publication. Confirm the host and deployment rewrite rules preserve the linked public routes.
