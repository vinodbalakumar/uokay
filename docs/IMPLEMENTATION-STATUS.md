# Implementation status

**Updated:** 2026-12-17
**Branch:** `develop`

| Slice | Status | Evidence |
|---|---|---|
| Repository bootstrap | IMPLEMENTED | Root workspace, isolated local services healthy, shared contracts typecheck |
| Authentication and profiles | LOCAL_SLICE_VERIFIED | Authenticated local OTP plus profile GET/PATCH succeeded; no SMS or production identity provider |
| Discovery and matchmaking | LOCAL_SLICE_VERIFIED | Recommendations now filter stale presence, unavailable call types, busy/in-call users and mutual blocks. Random match queues can pair on a later request, expose incoming direction, and expire after two minutes; queued requests do not persist original language/topic filters |
| Friends and direct text chat | LOCAL_SLICE_VERIFIED | Two-account request/accept/chat/unread/block smoke passes; local database only, no push delivery or encryption-at-rest design |
| Live rooms, room chat, speaking requests | LOCAL_SLICE_VERIFIED | Authenticated lifecycle, member-only persisted chat, request/decline/renew/host-approval flow, active-speaker limit enforcement, block-aware checks, and persisted-language filter with mobile controls; standard rooms remain LOCAL_SIMULATION |
| Conversation prompts and room trivia | LOCAL_SLICE_VERIFIED | Device-only prompt deck plus authenticated five-round room trivia; persisted balanced teams, scores, winners, and recent game history; answer secrecy and host progression pass local HTTP smoke |
| Demo wallet and room gifts | LOCAL_SLICE_VERIFIED | One-time demo-credit grant and transactional, idempotent ledger-backed room gifts pass two-account HTTP smoke; explicitly no cash value or purchase/redemption/payout path |
| Creator application and review | LOCAL_SLICE_BUILT | Authenticated application, withdraw/resubmit, ADMIN/MODERATOR decision, and transactional audit log; approved adult creators can start local LiveKit audio/video broadcasts, server grants video only for persisted VIDEO mode, and discovery uses connected participant snapshots; creator/API+mobile focused tests pass 26/26. Native two-device media verification remains. No identity verification, recording, pricing or payouts. |
| Account export and deletion | LOCAL_SLICE_VERIFIED | Authenticated export and immediate cascading deletion pass integration smoke, including access/refresh invalidation and owned-record cleanup; authenticated UI visual review and operational backup/log retention remain |
| In-app notifications | LOCAL_SLICE_VERIFIED | Persistent friend request/acceptance inbox, owner-scoped read state, duplicate suppression, and export coverage pass HTTP smoke; no push delivery; authenticated visual review remains |
| Audio/video calls | LOCAL_LIVEKIT_WIRED | API-persisted call lifecycle, short-lived participant token route, local LiveKit server, native media client with microphone/camera access failure guidance; two-device and native development-build verification remain |
| Creator live broadcasts | LOCAL_LIVEKIT_WIRED | Approved adult host start/resume, persisted media mode, host-only publish grants, audience subscribe-only grants, real connected viewer count, startup grace and room cleanup; API migration applied locally. Native two-device verification still requires a configured LiveKit development build. |
| Admin portal | LOCAL_SLICE_VERIFIED | Admin login and protected reads passed; SUPPORT is denied detail and protected routes; server-side member search/status/seed filters, masked member detail/activity, creator/report decisions and access changes pass tests and local HTTP smoke; authenticated dashboard visual check remains |
| Mobile onboarding/discovery/call screens | LOCAL_SLICE_BUILT | Five tabs, requested brand palette, compact Home profile carousel, vertical Connect list/search/filters, Random call-type sheet, per-mode actions, profile/settings access, localization, and LiveKit native client; authenticated phone/tablet and physical call review remain |
| Payments/payouts | DISABLED | No provider credentials/approval; demo credits cannot be purchased or paid out |
| Tests and local runtime | PARTIAL | Workspace tests 164/164 (API 79, admin 17, mobile 68), typecheck/lint/build and Android/iOS JavaScript bundle exports pass; broad integration, security and physical-device checks remain |

Do not upgrade a status without source, execution evidence, and documented limits.
