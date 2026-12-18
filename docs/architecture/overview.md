# UOkay architecture

**Status:** Draft for implementation
**Updated:** 2026-12-12

## Product boundary

UOkay is an original social connection app for people aged 18 and older. FRND is a public product reference for broad interaction patterns only. We do not reproduce proprietary assets, private APIs, or unverified pricing/business rules.

## Initial deployment shape

```mermaid
flowchart LR
  Mobile[Expo React Native mobile app] -->|REST / local HTTP| API[NestJS API]
  PublicSite[Public informational website] -->|Public support endpoints| API
  Admin[Secured React admin portal] -->|Authenticated REST| API
  API --> DB[(PostgreSQL)]
  API --> Cache[(Valkey)]
  API --> RTC[RTC adapter: local first]
  API --> Pay[Payment adapter: local only]
```

Text view: the React Native mobile app, public informational website, and secured admin portal are separate frontends. The public site cannot access consumer account, discovery, call, room, chat, wallet, or transaction features. PostgreSQL is the source of truth; Valkey supports ephemeral presence and rate-limited state. One-to-one audio/video uses a local LiveKit server in development; group room media and payments remain local-only/non-media flows.

## Stack decisions

- TypeScript monorepo managed by pnpm.
- Mobile: Expo SDK 58 / React Native 0.88, selected as the current stable Expo SDK at implementation start.
- API: NestJS 12 on Node.js 24.
- Persistence: PostgreSQL with Prisma ORM 7 (stable line; do not take Prisma 8 release candidates for this MVP).
- Ephemeral state: Valkey-compatible Redis protocol.
- Admin: React + Vite, responsive desktop/tablet layouts.
- Public website: React + Vite in `apps/website`; marketing, app downloads, help, contact, and legal information only. No consumer web build is produced by the mobile package.
- API: REST for implemented operations. Real-time presence and call signaling are future work; no Socket.IO transport is currently implemented.

## First vertical slice

Registration (local OTP adapter) → session → profile → discovery → match request → local simulated call lifecycle → call history → report/block.

## Security and privacy decisions

- Age eligibility is enforced at account creation; no 18+ claim without a server-side birth-date/eligibility check.
- Passwords and refresh tokens are never stored in plaintext; authentication implementation must include rate limits and session revocation.
- Call media, camera, and microphone permissions are requested only in the call flow.
- Local RTC and payments are visibly marked as simulations. No secrets or real transactions are used.
- Admin actions require role checks and audit records; development seed accounts must be clearly labeled.
