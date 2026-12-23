# Native notification readiness

## Current behavior on `develop`

| Event | Current behavior | Native push status |
| --- | --- | --- |
| Favourite becomes available | The server writes a private `FAVOURITE_AVAILABLE` inbox item after an eligible offline-to-online edge. Consent is per owner, defaults off, and duplicate/cooldown, presence privacy, busy state, and block checks are server-side. Opening the inbox item routes to Favourites. | No device token or remote delivery. The in-app event is implemented and tested. |
| New device replaces a session | Confirmation is required before switching. The prior refresh session is revoked atomically and old API requests receive `SESSION_REPLACED`. | No delivery to the revoked device; it learns the replacement on its next API request. |
| Incoming call | The app polls/revalidates calls while foregrounded and plays its current in-app ringtone for a ringing incoming call. The receiver can accept or decline through the existing call API. | Background ringing and native call notification are not implemented. |

The API has an authenticated device-token registration table and lifecycle. It binds each encrypted provider token to an authenticated refresh session, account, and installation UUID. Refresh rotation transfers the binding; sign-out and confirmed session replacement delete the affected registration. Cross-account or cross-install token reuse conflicts. Direct FCM HTTP v1 and APNs token-auth adapters use built-in Node APIs, with bounded retry/backoff for provider 429/5xx responses, generic event text, strict event-specific data keys, and stale-token deletion for FCM `UNREGISTERED` and APNs invalid-token responses. Per-install `authorizedEvents` is the explicit event allowlist; favourite availability additionally checks the existing default-off account preference. The Expo SDK 58 client requests OS permission only after the user enables favourite alerts, obtains native APNs/FCM tokens (never an Expo relay token), and uses the authenticated register/unregister helpers. Existing grants are synchronized without prompting; denial is not repeatedly prompted on that install, refreshed tokens are re-registered, and notification taps open Favourites after account restoration. Missing native project configuration/API availability fails closed while the in-app preference and inbox remain available.

Migration `20261223170000_native_push_delivery_outbox` adds a durable per-notification/per-installation delivery ledger with unique idempotency keys, `FOR UPDATE SKIP LOCKED` claiming, leases, bounded retries, terminal states, and generic error codes. A genuine eligible favourite offline-to-available edge creates the private in-app item and native outbox deliveries in the same database transaction, but only for currently registered installations explicitly authorized for `FAVOURITE_AVAILABLE`. A five-second API worker drains due rows only when both an encryption key and a working provider are configured. Before sending it rechecks active owner/session, current preference and event authorization, surviving favourite relationship, target visibility/fresh presence and busy state, and bidirectional blocks. Expired, revoked, opted-out, blocked, removed-favourite, hidden, stale, or busy rows are cancelled. Provider failures retry at bounded intervals up to five attempts; provider-invalid tokens are revoked. Payloads contain route metadata only; APNs/FCM use generic lock-screen copy. When provider configuration is absent, rows remain pending and no token is read. Only `FAVOURITE_AVAILABLE` is currently queued. Session-replacement delivery is incompatible with current-session registration revocation, and incoming call alerts lack approved background-call handling; neither is falsely dispatched as a call-ringing feature.

## Provider prerequisites

The approved delivery direction is direct APNs/FCM; no additional notification service is used. Provider projects and credentials are not present. Keep credentials in an approved secret store; never commit them or log device tokens.

- **Android / FCM:** a Firebase project with Android app ID `com.uokay.app`, FCM HTTP v1 enabled, and a development service identity authorized to send to that project. The app config/service file and server credential must belong to the same project.
- **iOS / APNs:** an Apple Developer team for bundle ID `com.uokay.app`, Push Notifications capability and signing profile, plus an APNs auth key (Key ID and Team ID) authorized for the selected sandbox/production environment. Incoming-call presentation may require PushKit and CallKit design, entitlement, and review; a normal alert push does not wake the app into an accepted call.
- **Native test builds:** `expo-notifications@~58.1.12` and its app config plugin are installed; resolved Expo config reports SDK `58.0.0`. Regenerate native projects and build a custom development client only after provider credentials/signing are available. Expo Go is not evidence for native remote push. iOS build and device tests require the Apple signing environment/macOS.
- **Backend/provider prerequisites:** migration `20261223160000_native_push_device_registrations` adds private account/session/installation-bound registrations, provider/environment fields, event authorizations, token-hash uniqueness, and encrypted token columns. Migration `20261223170000_native_push_delivery_outbox` adds the private durable outbox and worker states. `PUT /api/v1/notifications/devices/:installationId` registers or rotates; `DELETE` on that route revokes the current authenticated session's registration. A 32-byte base64 `NATIVE_PUSH_TOKEN_ENCRYPTION_KEY` is required to accept registrations; unset/invalid key fails closed. Raw provider tokens are not returned or logged. Optional FCM config uses `NATIVE_PUSH_FCM_PROJECT_ID`, `NATIVE_PUSH_FCM_CLIENT_EMAIL`, and `NATIVE_PUSH_FCM_PRIVATE_KEY`; optional APNs config uses `NATIVE_PUSH_APNS_TEAM_ID`, `NATIVE_PUSH_APNS_KEY_ID`, `NATIVE_PUSH_APNS_TOPIC`, and `NATIVE_PUSH_APNS_PRIVATE_KEY`. Incomplete/invalid provider config stays unavailable. Mock tests cover producer enqueue, provider protocols, idempotent claiming, consent/privacy rechecks, retry behavior, invalid token classification, and safe event payloads. Provider credentials are absent, so no delivery is being sent. Call and session replacement alerts still need their platform lifecycle/privacy design and event wiring.
- **Product/privacy:** the existing Favourites alert card is the explicit user action and disclosure for enabling the default-off preference; OS permission is requested only after that action. Native permission UX has unit tests but was not exercised on-device. No new OS permission is requested on startup.

## Runnable provider-independent tests

From the repository root after the frozen workspace install:

```powershell
$env:DATABASE_URL = "postgresql://schema_only:unused@127.0.0.1:5432/uokay_schema_only"
pnpm --filter @uokay/api db:generate
cd apps/api
node --experimental-vm-modules node_modules/jest/bin/jest.js --runInBand src/native-push.service.spec.ts src/native-push.providers.spec.ts src/notifications.service.spec.ts src/auth-session-takeover.spec.ts src/calls.service.spec.ts src/user-auth.guard.spec.ts
cd ../mobile
node --experimental-strip-types --test tests/favourite-online-notification.test.mjs tests/session-switch-compat.test.mjs tests/session-switch-copy.test.mjs tests/session-http.test.mjs tests/call-media-status.test.mjs
```

The API tests use mocks and do not send messages or call a provider. They cover invalid token/installation rejection, encryption, cross-account collision, favourite preference denial, session-bound registration cleanup/rebind, account sign-out/switch cleanup, and no-provider no-delivery. The mobile tests verify in-app navigation, session compatibility/copy, refresh behavior, and current call media state. Neither set verifies APNs/FCM delivery.

## Isolated PostgreSQL/API integration

`pnpm --filter @uokay/api test:native-push:integration` runs the compiled API against a disposable PostgreSQL database whose name begins with `uokay_favourite_notification_it_` and whose host must be loopback. It applies no migrations itself: deploy the migration chain only to a freshly created throwaway database, build the API, and then run the command. The runner uses synthetic users/tokens, removes fixtures, and does not send notifications.

For the test, set `DATABASE_URL` to that throwaway database, set a temporary `JWT_ACCESS_SECRET` (32+ characters), and set `NATIVE_PUSH_TOKEN_ENCRYPTION_KEY` to a temporary 32-byte base64 key. This PowerShell example creates and removes only its named container:

```powershell
$ErrorActionPreference = "Stop"
$runId = [guid]::NewGuid().ToString("N").Substring(0, 12)
$containerName = "uokay-native-push-it-$runId"
$dbName = "uokay_favourite_notification_it_$runId"
$dbPassword = [guid]::NewGuid().ToString("N") + "local"
$null = docker run -d --rm --name $containerName -e "POSTGRES_USER=uokay_test" -e "POSTGRES_PASSWORD=$dbPassword" -e "POSTGRES_DB=$dbName" -p "127.0.0.1::5432" postgres:18-alpine
try {
  $ready = $false
  for ($attempt = 0; $attempt -lt 60; $attempt++) {
    $null = docker exec $containerName pg_isready -U uokay_test -d $dbName 2>$null
    if ($LASTEXITCODE -eq 0) { $ready = $true; break }
    Start-Sleep -Seconds 1
  }
  if (-not $ready) { throw "Disposable PostgreSQL did not become ready." }
  $mapped = docker port $containerName 5432/tcp
  if ($mapped -notmatch "127\.0\.0\.1:(\d+)") { throw "PostgreSQL was not bound to loopback." }
  $port = $Matches[1]
  $env:DATABASE_URL = "postgresql://uokay_test:${dbPassword}@127.0.0.1:${port}/${dbName}?schema=public"
  $env:JWT_ACCESS_SECRET = [guid]::NewGuid().ToString("N") + [guid]::NewGuid().ToString("N")
  $env:NATIVE_PUSH_TOKEN_ENCRYPTION_KEY = [Convert]::ToBase64String([byte[]](0..31))
  pnpm --filter @uokay/api db:deploy
  pnpm --filter @uokay/api build
  pnpm --filter @uokay/api test:native-push:integration
} finally {
  docker stop $containerName 2>$null | Out-Null
  Remove-Item Env:DATABASE_URL,Env:JWT_ACCESS_SECRET,Env:NATIVE_PUSH_TOKEN_ENCRYPTION_KEY -ErrorAction SilentlyContinue
}
```

Never point this runner at a shared or live database. The temporary encryption key is test-only and is removed from the shell environment at the end.

## Commands after credentials and implementation are approved

These commands are intentionally **not run**. The Expo package and config are already installed, and `expo config --type public` was validated. Prebuild/native build can change generated native project files and requires provider project/signing access and test devices:

```powershell
pnpm --filter @uokay/mobile exec expo prebuild --platform android
pnpm --filter @uokay/mobile exec expo prebuild --platform ios
pnpm --filter @uokay/mobile exec expo run:android
pnpm --filter @uokay/mobile exec expo run:ios
```

After choosing a provider, create a 32-byte token-encryption key without printing or checking it into source (for an approved local secret store, `node -e "console.log(require('node:crypto').randomBytes(32).toString('base64'))"`). Use a provider sandbox and synthetic test accounts to verify token rotation and deletion, each event's owner/device isolation, duplicate suppression, expired-call TTL, session-switch delivery before token retirement, permission denial, deep-link navigation, and delivery failures. Physical iOS/Android builds and delivery remain separate acceptance evidence.
