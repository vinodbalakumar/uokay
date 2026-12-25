# QA call audio recording (disabled source foundation)

The Admin Settings panel shows the server-authoritative OFF state. It cannot turn on capture.
The LiveKit SDK adapter accepts only a generated private OGG artifact key and audio-only room
composite parameters. It is intentionally not registered with a runtime controller or service.
The additive migration adds a default-OFF singleton, call/session/revision-bound affirmation
storage, durable recording intent and command outbox; not applied. The transaction store
locks the job before persisting a transition and its stop/reconcile commands. The reducer
deduplicates start, fails closed on uncertainty, and stops late provider confirmations.
Authenticated recording-affirmation and withdrawal routes and an Admin OFF mutation now
use the durable store; all ON requests remain rejected and the new client only shows the
compact affirmative action/green status when server readiness explicitly allows it.
The current server returns OFF, no offer, for every call. OFF queues stops but cannot report
provider stop confirmation without the worker. Restricted playback policy has a 60-second
maximum signer contract and audit-before-access, but no actual storage signer or route.
No worker or capture path consumes recording commands yet.
Account-level consent is not a recording grant. P2P, simulation, unknown/legacy clients, and
every pair except the explicit two distinct QA identities must be excluded.

Before enabling any capture:

- Add durable Admin toggle default OFF, transactional audit, per-call/session-generation
  affirmative consent and acknowledgement of a visible recording indicator on both clients.
  Authenticate and authorize current sessions. Do not rely on a client-provided identity.
  Old clients cannot consent and remain excluded. Do not infer consent from settings or Terms.
- Use only an isolated LiveKit room confirmed to contain exactly those two participants,
  with screen-share/audio sharing disabled. Server-authoritatively recheck call, consent,
  toggle, active session/room membership immediately before starting and continuously thereafter.
- Durable unique recording intent per call and job generation. Reserve before external start;
  never blindly retry uncertain starts. Reconcile by room, track actual Egress ID internally.
  Admin OFF, consent withdrawal (account or per-call), call end, logout, block, disconnect,
  unexpected membership or indicator loss must deny new starts and initiate/confirm stop.
  Handle start-in-flight races: failed/cancelled intents must stop any late Egress job; persist
  STOPPING until provider confirms terminal status. A crashed process cannot orphan recording.
- Deploy self-hosted Egress separately with approved encrypted, non-public object storage.
  Validate no public ACL, credentials not in clients/logs, TLS, worker private output, and
  audio-only output inspection. Record only authorized test audio.
- Authenticate Admin-only playback of completed, validated artifacts. Check authorization per
  request; write access audit before issuing a very short-lived signed read or an authenticated
  private stream. No public URLs, live listening, automatic download, or raw file path
  in ordinary call listings. Establish explicit approved retention duration and deletion
  lifecycle, including failed/partial uploads, verification, revocation and expired playback.
- Synthetic state machine, concurrency, worker-failure, old/new-client tests; verify actual
  dual-client consent/indicator, real stop on OFF/withdrawal, private retrieval, retention
  and deletion on authorized QA devices before changing the hard runtime gate.
- Verify source safety and real playback; do not use real microphones/cameras or collect
  conversation without test authorization and affirmative consent of both actual participants.

Official technical references: https://docs.livekit.io/transport/self-hosting/egress/ and
https://docs.livekit.io/transport/media/ingress-egress/egress/composite-recording/.
