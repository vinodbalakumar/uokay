# Local Android Firebase QA setup

The owner-approved UOkay QA Firebase project is on Spark ($0/month), Android package `com.uokay.app` is registered, and FCM HTTP v1 is enabled. Google Analytics and other optional products were not enabled during setup.

The Android Firebase client file is supplied separately and never stored in source control. Before generating a local Android QA native project, point Expo at the verified file:

```powershell
$env:UOKAY_QA_ANDROID_GOOGLE_SERVICES_FILE = Join-Path $env:LOCALAPPDATA 'UOkayQA\firebase-uokay-qa\google-services.json'
```

The dynamic app config fails closed on a missing or mismatched file, project, package, or a server service-account key masquerading as client settings. The Android QA workflow checks the generated native client file hash and rejects a reused stage with stale or unexpected client settings. Builds without this explicit environment variable remain provider-independent. A fresh native build is required to activate FCM; prior APKs do not contain this configuration.

The backend still requires a dedicated QA-only service identity authorized to send FCM messages, its separately protected RSA credential, and a stable 32-byte base64 token-encryption key. Never copy a server credential to mobile, source control, chat, or public files. Real sends remain disabled until backend configuration, device registration, opt-in consent, and a controlled delivery test are explicitly authorized. Current registration/outbox only supports opted-in favourite alerts; incoming call lifecycle work remains distinct.

References: [Expo FCM client configuration](https://docs.expo.dev/push-notifications/fcm-credentials/), [Firebase HTTP v1 authorization](https://firebase.google.com/docs/cloud-messaging/auth-server).

## Server credential preflight (after owner approval)

Create a dedicated QA service account `uokay-qa-fcm-sender` with only the Firebase Cloud Messaging API Admin role on the QA project; do not generate a key for the broad default Firebase Admin SDK service identity. Keep the JSON and a separately generated stable random token-encryption key in the existing restricted local QA secrets folder. On the approved local machine, verify the file identities without printing keys, modifying configuration or contacting Google:

```powershell
node scripts/qa/check-fcm-qa-credentials.mjs <protected-service-account-json-file> <protected-token-encryption-key-file>
```

This offline preflight confirms expected identity, key format and encryption key length. It does not confirm IAM authority or remote delivery. A separate explicitly approved private QA deployment and consented test-device token registration are still needed. Keep the sender disabled in production, do not reuse QA key material across projects, and revoke the service account key when QA ends.

## Incoming-call lifecycle foundation (source only)

Committed RINGING direct, matched and introduction calls can invoke a nonblocking, server-validated incoming-call send. The recipient must still be active and explicitly registered for INCOMING_CALL; blocked, stale and non-ringing calls do not dispatch. Generic payload only. The new NATIVE_INCOMING_CALL_PUSH_ENABLED setting defaults OFF. Do not enable it on any live backend yet: durable call-specific delivery and retry/expiry, independent recipient opt-in and native notification routing, background call eligibility, verified QA credentials, and controlled real-device delivery remain required. Existing in-app polling and old clients are unchanged.
