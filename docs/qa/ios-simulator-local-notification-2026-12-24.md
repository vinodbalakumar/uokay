# iOS local simulator notification and foreground presentation (2026-12-24)

## Actual local QA

- Existing iPhone 12/iOS 17.5 private simulator, installed `ab0797d`, signed-in QA account and balance 835 preserved. No Apple Developer membership, physical phone, APNs/FCM network or credentials were used.
- A single `simctl push` with a generic simulator-only title/body and **no sound** returned `Notification sent to 'com.uokay.app'`. Temporary `.apns` payload was removed.
- SpringBoard reported `willPresentNotification delivery succeeded`, application response received, and saving the notification with alert content. This verifies local injection and foreground callback only. Neither foreground screenshots nor Notification Center showed the exact synthetic alert, so visible notification presentation/OS settings are not verified. No permission was granted or changed; no token registration, contact, real funds, recording or location access. Existing simulator app was restored.

## Source change (not installed or native-tested)

- Add explicit foreground policy: signed-in same account, existing favourite-alert opt-in, already-granted OS permission, exact generic `FAVOURITE_AVAILABLE`/`favourites` server title and body; reject unknown events, arbitrary copy, extra payload data, rich media and critical alerts. Independent iOS alert/list settings respected, sound and badge always off. Deadline fail-closed; bounded duplicate identifier cache; no synthesized local alert. No permission request or provider token is made by this handler. Android SDK may suppress silent heads-up even when banner is requested; not claimed as Android native delivery.
- Expo iOS SDK serializes remote `content.data` from `userInfo.body` but direct APNs provider writes `event` and `route` at top level. Normalize the exact safe raw `trigger.payload` envelope and use it for permitted default-action Favourites navigation; maintain the narrow FCM route match on cold-start responses where transport metadata may accompany data. No change to backend transport, notification registration, remote credential requirements or OS authorization.
- Actual source unit/security tests cover opt-in/session, already-granted permission, denied/unavailable/timeout, duplicate and concurrent delivery, account change, generic content, APNs payload and FCM response. Native revalidation requires a new build, an owner-authorized existing notification permission/preference, and a scoped local synthetic equivalent of the approved favourite event. Unknown synthetic events should not display under the new policy.

This is not proof of real APNs/FCM delivery to a physical device, provider setup, or store readiness.
