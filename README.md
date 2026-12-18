# UOkay

**UOkay — Let's Talk.**

An original India-first, adults-only social audio/video product. This repository is a new greenfield checkout: the configured GitHub repository had no commits or branches when inspected. The current work is local development on `develop`.

## Development status

- Product implementation is in progress.
- One-to-one audio/video calls use a local LiveKit server in development. Room voice media and real payment providers are not configured.
- Production deployment, real payments, real payouts, and public distribution are disabled.

## Local setup

Requirements: Node.js 24.11+, pnpm 10+, PostgreSQL on localhost:5432, Docker Desktop for Valkey and LiveKit.

```powershell
Copy-Item .env.example .env
# Set DATABASE_URL to your local UOkay PostgreSQL database and replace the JWT placeholder.
pnpm install
pnpm db:migrate
pnpm db:seed
pnpm docker:up
pnpm dev
```

The React Native app is started separately with `pnpm dev:mobile`, which targets an installed UOkay development build. Expo Go cannot load the native LiveKit call module. The public website is `pnpm dev:website` on port 4173; admin remains on port 5173. The API and admin app read local configuration from `.env`; do not put real credentials there.

The API connects to the UOkay database named `uokay` on host PostgreSQL at port 5432. Docker Compose starts Valkey on 6379 and LiveKit signaling/media on TCP 7880 and UDP 7882. The test database is `uokay_test` on the same host PostgreSQL instance.

## Applications

| App | Local URL / command | Status |
|---|---|---|
| API | http://localhost:8080 | In progress |
| Admin | http://localhost:5173 | In progress |
| Public website | http://localhost:4173 | Informational and support only |
| Mobile | `pnpm dev:mobile` | In progress |

The mobile app is Android/iOS only. It has no React Native Web dependency, web build, or browser consumer routes. Public informational pages live in `apps/website`; secure staff operations live in `apps/admin`.

## Documentation

- [Engineering documentation index](docs/README.md)
- [MVP product requirements](docs/product/requirements.md)
- [Architecture and decisions](docs/architecture/overview.md)
- [Initial API contracts](docs/architecture/api-contracts.md)
- [Implementation status](docs/IMPLEMENTATION-STATUS.md)
- [Current state and next actions](docs/CURRENT-STATE.md)
- [Risks and known limitations](docs/KNOWN-LIMITATIONS.md)
