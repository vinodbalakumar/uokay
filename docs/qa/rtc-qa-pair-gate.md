# QA-only direct-call RTC pair gate

This development-only route is for the two operator-approved QA accounts, not public users. It does not activate media, change DNS or firewall rules, enable recordings, or enable real billing.

## Required deployment prerequisites

- Isolated self-hosted LiveKit with explicit room creation, auto-create disabled, TLS/WSS hostname and chain verified, and private QA-device media routing verified separately.
- Preserve the current local signaling service and keep public LiveKit room media disabled.
- Supply the two **distinct internal UUIDs** from the designated owner-approved QA accounts and existing protected QA OTP credential file. Do not put identifiers or keys in the repository or logs.
- Development API configuration only:

```dotenv
NODE_ENV=development
RTC_PROVIDER=local
LIVEKIT_PUBLIC_MEDIA_READY=false
LIVEKIT_CALL_ROOMS_EXPLICIT_ONLY=true
LIVEKIT_QA_PAIR_ENABLED=true
LIVEKIT_QA_PAIR_USER_IDS=<first internal UUID>,<second internal UUID>
QA_OTP_CREDENTIALS_FILE=<existing protected absolute credentials file>
LIVEKIT_URL=wss://<private-qa-hostname>
LIVEKIT_API_KEY=<isolated QA LiveKit key>
LIVEKIT_API_SECRET=<isolated QA LiveKit secret>
```

The hostname must resolve to the approved isolated endpoint for both QA devices **and** the API; do not substitute an insecure WebSocket URL or bypass certificate verification. The server URL and the key/secret must refer to the same isolated service. The gate is **off by default**. When enabled, misconfiguration or missing account eligibility fails closed to local signaling; token issuance fails closed. The QA gate cannot coexist with the public-media/global LiveKit mode. Random matching remains local in QA mode.

Both account records must be active, marked QA, adults, non-seed, have terms/privacy consent, and exactly match the configured UUIDs and protected owner credential bindings. Existing call availability, receiver acceptance, blocking, session membership, and activity checks remain enforced. Only the two specific direct-call participants can obtain scoped short-lived microphone/camera/publish and subscribe grants. Tokens are issued only for an active call, eligibility is rechecked before and after room provisioning, webhooks retain signature and persisted room/participant validation, and cleanup touches only the configured pair on the isolated service. Billing remains disabled; no recording grant is introduced.

## QA verification and rollback

1. Before rollout, verify the intended API image and configuration with no unrelated-user changes. Use protected credentials and do not print them.
2. Start direct QA audio in each direction, accept, verify media packets/actual sound on the two virtual QA devices, and end; repeat for video. Verify explicit room membership, token rejection for an unrelated account, expired token rejection, and cleanup. Never treat signaling or participant join events as proof of delivered media.
3. Before disabling/replacing the pair configuration, end all QA calls and verify isolated rooms and active participants are gone. Restore the previous API image/configuration, and remove the temporary isolated endpoint and exact scoped private network overrides according to the approved network rollback plan.
4. Real billing and recording are explicitly outside scope.

Source-level tests cover positive/reverse pair eligibility, unrelated and self calls, account/consent/age/identity revocation, missing credentials, invalid configuration, direct-call provider selection, token claims and the post-room eligibility recheck, webhooks and pair-scoped cleanup. Native calls and deployment are separate tests and are not claimed here.

## Alternative owner-approved QA device pair

For a QA account already registered, active, adult-consented and designated in the existing QA target list but whose OTP credential entry remains an enrollment placeholder, use a **separate** ACL-restricted read-only RTC binding file. `LIVEKIT_QA_PAIR_OWNER_BINDINGS_FILE` points to an absolute path inside the API container. The owner-approved proof file has exactly `{ "scope": "QA_RTC_PAIR_ONLY", "accounts": [{ "userId": "<uuid1>", "phoneE164": "<phone1>" }, { "userId": "<uuid2>", "phoneE164": "<phone2>" }] }`, containing exactly the configured distinct pair. Never add OTP codes, copy to the repository, expose identifiers, or use the file outside RTC. If configured, malformed/missing/mismatched RTC proof fails closed without falling back to OTP. Original OTP configuration, enrollment, other accounts and billing remain untouched. Legacy explicitly configured OTP-bound pair remains supported when no RTC-only binding file is supplied. The runtime owner approval and native route prerequisites still apply; this does not enable media by itself.
