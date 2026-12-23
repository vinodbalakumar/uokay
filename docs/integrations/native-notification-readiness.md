# Native notification readiness

## Current behavior on `develop`

| Event | Current behavior | Native push status |
| --- | --- | --- |
| Favourite becomes available | The server writes a private `FAVOURITE_AVAILABLE` inbox item after an eligible offline-to-online edge. Consent is per owner, defaults off, and duplicate/cooldown, presence privacy, busy state, and block checks are server-side. Opening the inbox item routes to Favourites. | No device token or remote delivery. The in-app event is implemented and tested. |
| New device replaces a session | Confirmation is required before switching. The prior refresh session is revoked atomically and old API requests receive `SESSION_REPLACED`. | No delivery to the revoked device; it learns the replacement on its next API request. |
| Incoming call | The app polls/revalidates calls while foregrounded and plays its current in-app ringtone for a ringing incoming call. The receiver can accept or decline through the existing call API. | Background ringing and native call notification are not implemented. |

The mobile app has no notification SDK, device-token registration API/table, provider send adapter, or native push handlers. The EAS project ID in `apps/mobile/app.json` is not APNs/FCM configuration. There is no provider credential in the repository configuration. Do not claim background call delivery, session replacement push, or remote favourite alerts.

## Provider prerequisites

Before implementation, the product owner must select a delivery model (direct APNs/FCM or an approved push service) and provide an approved development project. Keep credentials in the provider's secret store; never commit them, put them in `.env.example`, or log device tokens.

- **Android / FCM:** a Firebase project with Android app ID `com.uokay.app`, FCM HTTP v1 enabled, and a development service identity authorized to send to that project. The app config/service file and server credential must belong to the same project.
- **iOS / APNs:** an Apple Developer team for bundle ID `com.uokay.app`, Push Notifications capability and signing profile, plus an APNs auth key (Key ID and Team ID) authorized for the selected sandbox/production environment. Incoming-call presentation may require PushKit and CallKit design, entitlement, and review; a normal alert push does not wake the app into an accepted call.
- **Native test builds:** install the selected notification package, regenerate native projects with the approved config, and build a custom development client. Expo Go is not evidence for native remote push. iOS build and device tests require the Apple signing environment/macOS.
- **Backend:** add account-owned device registrations with authenticated register/rotate/revoke operations, token uniqueness and provider/environment fields; invalidate registrations at sign-out and confirmed session switch; add durable outbox delivery state, idempotency, expiry/TTL, bounded retry, provider error handling, and deletion/privacy policy. Keep favourite notifications gated by the existing default-off consent. Call and session replacement alerts require separate product/privacy approval and narrowly scoped payloads.
- **Product/privacy:** approve the in-app disclosure and OS permission timing before any native permission request. No permission request or new disclosure is included by this readiness work.

## Runnable provider-independent tests

From the repository root after the frozen workspace install:

```powershell
pnpm --filter @uokay/api db:generate
cd apps/api
node --experimental-vm-modules node_modules/jest/bin/jest.js --runInBand src/notifications.service.spec.ts src/auth-session-takeover.spec.ts src/calls.service.spec.ts src/user-auth.guard.spec.ts
cd ../mobile
node --experimental-strip-types --test tests/favourite-online-notification.test.mjs tests/session-switch-compat.test.mjs tests/session-switch-copy.test.mjs tests/session-http.test.mjs tests/call-media-status.test.mjs
```

The API tests use mocks and do not send messages or call a provider. The mobile tests verify in-app navigation, session compatibility/copy, refresh behavior, and current call media state. Neither set verifies APNs/FCM delivery.

## Commands after credentials and implementation are approved

These commands are intentionally **not run**. They can change dependencies, native project files, account credentials, or create native builds, so first confirm the provider project, signing access, permission disclosure, and test devices:

```powershell
pnpm --filter @uokay/mobile exec expo install expo-notifications
pnpm --filter @uokay/mobile exec expo prebuild --platform android
pnpm --filter @uokay/mobile exec expo prebuild --platform ios
pnpm --filter @uokay/mobile exec expo run:android
pnpm --filter @uokay/mobile exec expo run:ios
```

Use a provider sandbox and synthetic test accounts to verify token rotation and deletion, each event's owner/device isolation, duplicate suppression, expired-call TTL, session-switch delivery before token retirement, permission denial, deep-link navigation, and delivery failures. Physical iOS/Android builds and delivery remain separate acceptance evidence.
