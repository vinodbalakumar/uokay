# Local development and operations

**Status:** Initial local runbook. Verify commands against the integrated package scripts before release.

## Start

```powershell
Copy-Item .env.example .env
# Create a local database named uokay and set DATABASE_URL and JWT_ACCESS_SECRET in .env.
# For a local PostgreSQL role named postgres, a typical database creation command is:
& 'C:\Program Files\PostgreSQL\18\bin\createdb.exe' -h localhost -p 5432 -U postgres uokay
pnpm install
pnpm docker:up
pnpm db:migrate
pnpm db:seed
pnpm dev
```

The mobile app runs in a separate terminal with `pnpm dev:mobile`; it targets an installed UOkay development build. Expo Go does not include LiveKit's native call module. Build an Android development client locally with `pnpm --filter @uokay/mobile exec expo run:android` when a complete Android SDK is installed. An iOS development client must be built on macOS with Xcode. On a physical phone, set `EXPO_PUBLIC_API_URL`, `LIVEKIT_URL`, and `UOKAY_LAN_IP` in `.env` to the workstation's reachable private LAN address; do not expose the API or database to the internet.

This setup uses the system-installed PostgreSQL service and the UOkay database `uokay` at `localhost:5432`; integration tests use a separate `uokay_test` database on that same service. Docker Compose starts only UOkay's Valkey cache and LiveKit audio/video server. Do not point UOkay at another project's database. There is no PostgreSQL Compose service or Docker start script.

LiveKit is a local development server. For phone access, set `UOKAY_LAN_IP` and `LIVEKIT_URL` in `.env` to the workstation's private Wi-Fi address, and set `EXPO_PUBLIC_API_URL` to the API URL on that host. The server uses TCP 7880 for signaling, TCP 7881 as a media fallback, and UDP 7882 for media. On Windows, run `scripts/windows/Allow-UOkayLocalNetwork.ps1` from an Administrator PowerShell to allow only devices on the local subnet to reach the API, Metro, and LiveKit ports. Phone and workstation must be on the same Wi-Fi network; guest Wi-Fi or client isolation can still block device-to-device traffic.

## Health checks

```powershell
docker compose ps
pg_isready -h localhost -p 5432 -U postgres -d uokay
docker compose exec valkey valkey-cli ping
Invoke-RestMethod http://localhost:8080/health
```

## Stop and restart

- Stop only UOkay's Valkey and LiveKit containers: `pnpm docker:down`.
- Restart the cache and local media server: `pnpm docker:up`.
- PostgreSQL is managed by the installed system service, outside Docker Compose.
- `docker compose down -v` removes the local Valkey volume; do not use it unless intentionally resetting Valkey data. It does not manage PostgreSQL.

## Backup and restore

Backups may contain personal data. Keep them outside Git, restrict access, and delete them when no longer needed. The rehearsal below uses the installed PostgreSQL command-line tools (`pg_dump`, `pg_restore`, `createdb`, `dropdb`, and `psql`) to make a temporary custom-format backup of `uokay`, restore it into a randomly named temporary database on the same local system service, compare public table and completed-migration counts, then remove only that temporary database and backup artifact. On Windows, the script finds PostgreSQL tools under `Program Files\PostgreSQL` or on `PATH`.

```powershell
pnpm db:backup-rehearsal
```

To preserve the generated backup for a manual recovery exercise, run `node apps/api/scripts/backup-restore-rehearsal.mjs --keep`; the script still removes its temporary restore database. The printed file path is in the user temp folder, not the repository. Delete it after use. This check proves the local dump can be restored and has matching schema/migration counts; it is not an off-host backup, point-in-time recovery, or production restore test.

## Database documentation

From the repository root, run:

```powershell
node apps/api/scripts/generate-database-docs.mjs
```

This standalone command does not require a package script. It verifies the Prisma model names and columns, the system PostgreSQL `uokay` catalog, and migration directories against the read-only PostgreSQL catalog before writing documentation. It reads no application rows and changes no database schema or data.

## Integration smoke

With the local services and API running, run `pnpm test:integration` only when you intend to create smoke-test records. It creates random accounts, a room, and a chat in `uokay`; those records remain in the database. It does not send SMS, activate a microphone, or transmit audio.

## Development boundaries

- Never use these local values in QA or production.
- Production deploy, public distribution, real money movement, and production customer data are disabled.
- RTC and payment adapters are local simulations until reviewed integration credentials exist.
- Do not shut down unrelated containers or databases.
