# Private call RTC signaling and replay verification

## State and deployment gate

Keep **RTC_PROVIDER=local** in the deployed development environment. No production media, public LiveKit route, credentials or gateway settings were changed by this patch. The API now labels direct calls LOCAL_SIMULATION unless both the existing LiveKit provider settings and LIVEKIT_CALL_ROOMS_EXPLICIT_ONLY=true are present. That opt-in is an operator assertion, not automatic verification of the LiveKit server configuration. Never enable it until the following are demonstrated on the intended private RTC service (then separately approve the public endpoint if needed):

1. The intended LiveKit server runs the equivalent of the strict profile:
   yaml:
     room:
       auto_create: false
   This prevents a participant JWT from recreating a deleted room. Do not simply enable this globally on a server used by group/creator rooms: non-creator group-room provisioning currently relies on automatic creation. Explicitly provision and verify all room types first, or provision a separate strict call RTC service.
2. The server's service API is reachable by the API for CreateRoom, RemoveParticipant and DeleteRoom; client signaling uses the approved secure domain (WSS), not a LAN address. Test ICE/TURN/UDP/TCP/TLS as appropriate from two actual devices and distinct networks, not just a WebSocket handshake. Do not expose dev keys or administrative service APIs publicly.
3. Signed clients retrieve a fresh token on Retry, after old-room cleanup. The API creates an exact max-two-person room, rechecks the active call after provisioning, and grants only permitted microphone/camera sources (no data or screen-share), 120-second initial JWT lifetime. A blocked/ended/stale/simulated call cannot obtain a new media JWT.
4. Verify two-way audible microphone and visible camera media, permissions/mute/camera controls and routing, loss/reconnect, background/foreground, decline/cancel/end/timeout/block and active-app session revocation on Android/iOS physical devices. Do not record audio or video.
5. Verify server-side cleanup failure/retry treatment and active user/session revocation before production. The current cleanup is best effort after committed database state; it logs an unconfirmed deletion without leaking credentials. The server's RemoveParticipant revokeTokenTs option does not conclusively revoke prior JWTs on the tested self-hosted default profile. A deletion failure could leave media active, and JWT expiry alone does not disconnect an established transport. A durable retry/reconciliation strategy and transport-aware connected duration are future production requirements.

No schema migration is required for these changes. API call status becomes ACTIVE on callee acceptance and timestamps the signaling session, not proof that real media connected; current call-history duration must not be advertised as measured two-way transmission.

## Reproduced baseline (December 22, 2026; Windows)

Base develop fd63c976, cached deployed API image 700fde4, PostgreSQL 18 disposable database. The image contained 45 migrations (the later 46th migration is a backend release-note data row, not a call schema change). A Docker internal network, no host ports, fresh synthetic credentials, three locally inserted synthetic accounts, no real OTP/SMS, no real users. LiveKit cached self-hosted image returned binary JoinResponse for two clients in each direct call, and RoomServiceClient listed both participants. Forty checks proved AUDIO/VIDEO ringing, acceptance, authorization and participant-bound room tokens. Baseline media JWT TTL was ~7,200 seconds; source grants were unrestricted; both modes admitted prior token replay after ENDED. No audio/video frames, SDP/ICE or recording executed.

## Patched isolated results

The cached same API image was copied with patched compiled API modules (calls, safety, call-media-rtc and final config gate) into disposable API containers (not the deployed containers) and paired with isolated cached LiveKit. All 45 image migrations applied. Two independent LiveKit profiles each passed 60 checks: default room auto-creation and strict room.auto_create=false. In both: AUDIO tokens microphone-only; VIDEO tokens microphone/camera-only; canPublishData false; initial JWT lifetime 120s; pre-accept/outsider/post-end denied; two binary JoinResponses same call room; server participant list two; end, block and stale-EPOCH timeout removed the room; fresh media-token requests denied after termination.

* Default self-hosted LiveKit: previously issued JWT still rejoined after room deletion in both modes. Removing participants with revokeTokenTs and deleting room did not prevent this replay. This is a pre-release blocker if room auto-creation stays enabled.
* Strict server: after explicit server-side room creation, prior JWT handshake rejected in both modes following room deletion. This is signaling/replay proof in the isolated configuration only, not a production or physical-device test.

Final checked-in runner executed successfully after adding the default-off opt-in gate. API compile and TypeScript passed; 34 focused backend tests passed, mobile TypeScript passed, and 7 focused mobile media tests passed. The PowerShell runner parsed and its JavaScript syntax checked.

The test runner intentionally contrasts the insecure default profile with strict provisioning inside a private Docker-internal network. It is not a live service setting or authorization to deploy RTC. No actual RTP frames, recording, native camera/microphone or production endpoint tested; no new dependency downloaded. Disposable test containers and network were removed.

## Rerun

From a clean isolated Windows worktree with offline locked dependencies:
1. Generate Prisma client using an inert nonreachable DATABASE_URL, compile API.
2. Preserve existing live services. Ensure private QA API image, postgres:18, livekit/livekit-server:latest cached; no pulls.
3. Run scripts/qa/Test-UOkayCallMediaSignaling.ps1 -ApiImage uokay-api-private-qa:<locally-verified-source-tag>. It uses uniquely named synthetic DB/LiveKit/API containers on an internal Docker network, no published ports; sets the explicit-only flag inside this disposable fixture, overlays the compiled call-related modules, tests both profiles and cleans only its own resources. Use a cached image with matching API model/source; do not use a live DB or real credentials.
4. Focused API tests: call-media-rtc.spec.ts, calls.service.spec.ts, safety.service.spec.ts. Mobile checks: node --test apps/mobile/tests/live-media-cleanup.test.mjs apps/mobile/tests/call-media-status.test.mjs. The retry regression is a source-wiring assertion, not a native interaction test.

Do not claim production or real-device call acceptance from these tests.
