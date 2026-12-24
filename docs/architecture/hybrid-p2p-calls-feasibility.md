# Hybrid direct WebRTC and LiveKit feasibility

Status: design and synthetic-test foundation only. No P2P mode is enabled, no call routing or consent behavior is changed, and no provider, DNS, certificate, firewall, router, account, or production setting is changed by this document.

## Decision summary

A hybrid design can reduce metered SFU participant-minutes for calls where both people are already trusted friends and both explicitly accept direct-connection privacy disclosure. Direct WebRTC can reveal each peer's network address to the other peer. Therefore P2P must be an explicit, bilateral, revocable per-call choice and must not be used for discovery/random calls, new or untrusted contacts, or calls that require the current recording/moderation protections. All calls without a fresh qualifying consent remain on the existing LiveKit path.

This is not yet an implementation decision. UOkay currently has the LiveKit call path; this design does not change it. The local synthetic LiveKit harness at `tools/livekit-synthetic-smoke/` remains the relay-path baseline. It has demonstrated synthetic packet delivery through an isolated LiveKit server, not actual mobile-device calling.

## Proposed call routing

1. The authenticated API creates the existing call/session first and verifies that the two active participants are mutual, accepted friends, neither is blocked, and the call is eligible under current server rules.
2. The server presents a clear disclosure to both users: direct peer-to-peer media can expose network-address information to the other participant; the call is not covered by any recording or moderation capability that requires server media access. Consent is stored per user and per call with policy version and expiry; it is not inferred from a friendship or a global setting.
3. Use P2P only if both authenticated participants explicitly consent for this call, both meet the trusted-friend rule, and the call is not subject to recording, moderation, or other server-side media requirements. Every other case uses the existing LiveKit relay.
4. Signaling is authenticated to the exact call ID and its two participant/session IDs. The server accepts only the expected offer/answer/candidate message types, bounds message size and rate, and rejects messages after call end, session revocation, participant change, or consent withdrawal. It must not accept arbitrary URLs, peer-provided relay servers, or client-selected identities.
5. Use WebRTC DTLS-SRTP for media. Trickle ICE data is sensitive: do not log raw SDP, ICE candidates, or addresses. No analytics or audit event should contain them.
6. If direct ICE fails, do not silently broaden exposure. A TURN relay can be offered only under an explicitly approved policy; otherwise end the P2P attempt with a clear retry option to use LiveKit. LiveKit fallback requires the existing server-issued room/token path and both participants remaining in the same authorized call.
7. End, cancel, block, sign-out, session replacement, consent withdrawal, or expiry tears down P2P peer connections and stops local tracks. The server invalidates signaling authorization immediately; clients close local peer connections and discard candidate buffers.

### Privacy boundary

Direct WebRTC is not equivalent to hiding IP addresses. ICE connectivity checks can make public or local network addresses available to a direct peer, depending on candidates and browser/platform behavior. A direct-call privacy disclosure must be shown before either user's address can be exposed. Use mDNS host candidate obfuscation where the platform supports it, but do not treat it as a privacy guarantee. For strangers or users who have not consented, use SFU/TURN relay behavior and do not expose peer candidates to one another. A TURN relay can hide the peers' network addresses from each other, but the relay operator still handles their traffic metadata.

## Participant-minute economics

Agora's current public Video Calling list price is $0.99 per 1,000 audio participant-minutes and $3.99 per 1,000 Video HD participant-minutes. Minutes are charged per participant; the public page currently advertises 10,000 free minutes, subject to the applicable plan and account terms. Thus one one-minute 1:1 call consumes two participant-minutes. The following list-price estimates exclude that free allowance, discounts, taxes, recording, cloud proxy, and any contract terms.

| 1:1 calls/month | Mean duration | Participant-minutes | Audio estimate | Video HD estimate |
|---:|---:|---:|---:|---:|
| 100,000 | 1 min | 200,000 | $198 | $798 |
| 100,000 | 5 min | 1,000,000 | $990 | $3,990 |
| 100,000 | 10 min | 2,000,000 | $1,980 | $7,980 |

If a fraction `r` of participant-minutes remains on Agora and the rest is P2P, the first-order metered call charge is about `r` times the all-Agora estimate. For example, a 25% relay share means approximately 25% of those usage charges, before separately metered or plan-specific costs. This is not a total-cost comparison: P2P transfers traffic over users' networks, and self-hosted TURN, signaling, monitoring, support, and bandwidth have costs of their own. If calls stay on self-hosted LiveKit, there is no Agora participant-minute charge for those calls, but server and network costs remain.

Sources: [Agora Video Calling pricing](https://www.agora.io/en/pricing/video-calling/) and [LiveKit SFU architecture](https://docs.livekit.io/reference/internals/livekit-sfu/).

## Synthetic test foundation and release gates

The existing isolated LiveKit harness is a useful relay baseline. A separate Pion fixture now proves the transport portion locally, before any application routing work:

- `tools/livekit-synthetic-smoke/p2p_test.go` creates two Pion/WebRTC peers, filters candidates to loopback/RFC1918 addresses, sends generated Opus/VP8 RTP, and receives both synthetic track kinds. It does not use STUN/TURN, API signaling, LiveKit, a microphone, camera, recording, or a real account. Focused Windows test passed three consecutive runs.
- The fixture proves direct local candidate connectivity and synthetic audio/video RTP delivery only. It is not connected to UOkay call signaling and does not test authentication, mutual-friend policy, consent, peer-IP disclosure UI, TURN fallback, native device media, or session revocation. No LiveKit room/token was involved in this fixture.
- Before application routing work, extend the foundation with a synthetic signaling adapter scoped to one call and API policy tests:
- Add policy tests proving unknown/non-friend, one-sided consent, expired consent, consent withdrawal, blocked participant, session replacement, or a recording/moderation requirement always chooses LiveKit and never emits peer candidates to the other participant.
- Add negative signaling tests for wrong call, wrong participant/session, replay, ended call, malformed/oversized candidate, arbitrary URL injection, and rate-limit breach.
- Test a failed direct ICE attempt: either the configured TURN policy is selected with no peer candidate disclosure, or the call fails closed and offers explicit LiveKit retry. Never silently route an unconsented call P2P.
- Keep tests synthetic and offline by default. Do not claim P2P application signaling or policy is tested until those API-level cases pass.

Before a QA pilot, require source review, a privacy review of the disclosure and stored consent, a platform review of candidate/IP behavior on Android and iOS, and a two-device test with the exact approved QA devices. Keep P2P behind a server-side default-off feature flag and an exact QA allowlist until those gates pass. Do not turn on P2P for real users based on synthetic transport tests.

## Scale and rollout measurements

Start with isolated synthetic tests, then a two-device QA test. For any broader pilot, ramp 2, 5, then 10 concurrent 1:1 calls while recording only aggregate CPU, bandwidth, call setup success, ICE path class (direct/TURN/SFU), packet loss, jitter, and teardown completion. Suggested operator guardrails—not vendor capacity claims—are to stop ramping if sustained CPU or network egress exceeds 70%, if the chosen product quality SLO fails, or if teardown/signaling errors appear. Do not publish a concurrency claim until representative mobile-network tests establish it.

Keep the existing LiveKit implementation and rollback path. Any P2P rollout must be reversible with a server-side flag that routes all new calls to LiveKit. A call already in progress should be ended or explicitly migrated; never switch media providers mid-call without a separately designed and tested migration protocol.

## Current blockers

- No P2P application signaling, consent schema, UI disclosure, or route-selection implementation is included here.
- The owner reports a trusted certificate was issued for the local QA hostname on 2026-12-23, but the local PFX contents have not been independently checked or installed and no trusted TLS/WSS route or device DNS route exists yet. This P2P design does not resolve those blockers.
- No actual mobile P2P or LiveKit call was made as part of this design review.
- The design and loopback Pion transport test are in `origin/develop`; there is still no UOkay P2P signaling, consent, UI disclosure, or device-level implementation.
