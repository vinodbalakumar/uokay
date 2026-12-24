# Local Android Firebase QA setup

The owner-approved UOkay QA Firebase project is on Spark ($0/month), Android package `com.uokay.app` is registered, and FCM HTTP v1 is enabled. Google Analytics and other optional products were not enabled during setup.

The Android Firebase client file is supplied separately and never stored in source control. Before generating a local Android QA native project, point Expo at the verified file:

```powershell
$env:UOKAY_QA_ANDROID_GOOGLE_SERVICES_FILE = Join-Path $env:LOCALAPPDATA 'UOkayQA\firebase-uokay-qa\google-services.json'
```

The dynamic app config fails closed on a missing or mismatched file, project, package, or a server service-account key masquerading as client settings. The Android QA workflow checks the generated native client file hash and rejects a reused stage with stale or unexpected client settings. Builds without this explicit environment variable remain provider-independent. A fresh native build is required to activate FCM; prior APKs do not contain this configuration.

The backend still requires a dedicated QA-only service identity authorized to send FCM messages, its separately protected RSA credential, and a stable 32-byte base64 token-encryption key. Never copy a server credential to mobile, source control, chat, or public files. Real sends remain disabled until backend configuration, device registration, opt-in consent, and a controlled delivery test are explicitly authorized. Current registration/outbox only supports opted-in favourite alerts; incoming call lifecycle work remains distinct.

References: [Expo FCM client configuration](https://docs.expo.dev/push-notifications/fcm-credentials/), [Firebase HTTP v1 authorization](https://firebase.google.com/docs/cloud-messaging/auth-server).
