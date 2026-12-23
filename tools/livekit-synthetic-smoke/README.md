# Isolated LiveKit synthetic media smoke

This opt-in Windows PowerShell harness starts a temporary LiveKit server on a uniquely named **internal-only Docker network**, with no host-published ports. It uses a generated disposable API key and secret and two synthetic Go SDK participants. It does not contact the UOkay API, database, current LiveKit container, mobile apps, microphone, camera, WAN, or third-party service.

## Run

From this folder, run:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\run.ps1
```

The runner pins `livekit/livekit-server` by registry digest (v1.14.0), builds the client for Linux/amd64 with the pinned Go SDK `github.com/livekit/server-sdk-go/v2 v2.18.1`, and removes only the temporary container, internal network, and generated config it created. The temporary server config disables automatic room creation. Generated credentials and client diagnostic output are never printed; a successful run prints only aggregate frame counts and check results.

The checks cover:

- Join to a missing room rejected while automatic room creation is disabled; explicit RoomService creation then permits joining.
- A deliberately expired, correctly signed participant token rejected by LiveKit with HTTP 401.
- Two participants publish generated VP8 keyframes and generated Opus silence packets. Each participant subscribes to the other participant's audio and video RTP tracks.
- Hangup, explicit room deletion, and an empty room-list result.

## Evidence and limits

Windows development verification on 2026-12-23 used server image digest `sha256:b0d5e14b41154c43a4b0128f58f82be2aa2ed1eaddbc4bb9aec2913b4fc23df2` (v1.14.0) and Go SDK v2.18.1. The completed run observed two participants and nonzero subscribed RTP payload counts in all directions: A→B audio 13 and video 3; B→A audio 12 and video 3. The missing-room gate, expired-token rejection, and hangup cleanup passed. Counts can vary by run.

This proves packet delivery through a local LiveKit SFU using synthetic media. It does **not** prove successful audio decoding/playback, video rendering, microphone/camera capture, real phone behavior, WAN/NAT/TURN reachability, TLS/WSS certificate validity, or the UOkay app's API-issued token flow. Do not describe calls as working for real devices based on this smoke test.

## Same-LAN QA proposal (not applied)

A same-LAN test can avoid public port forwarding if the owner approves and the network supports private DNS. Use a dedicated LiveKit hostname that resolves only to the Windows host's private LAN address, a trusted certificate valid for that hostname, and a TLS/WSS route on TCP 443 to LiveKit signaling on private TCP 7880. Keep API key/secret in protected API runtime config. For media, allow LiveKit UDP mux on UDP 7882 only from the test LAN; retain TCP 7881 only if the chosen client/network requires ICE-TCP fallback. Scope Windows firewall rules to the actual private test subnet and keep router forwarding/public DNS unchanged. The existing gateway currently has no TLS listener/LiveKit route, and the current service is `--dev`; neither should be treated as this approved setup.

Before enabling that route, Vinod must choose/approve the hostname and private DNS owner, certificate mechanism (DNS-01/public CA or a private CA trusted by both QA devices), exact LAN CIDR for firewall scoping, and whether TCP 7881 fallback is needed. First verify both QA devices can resolve the private name and validate the certificate. If a device is not on the same routable LAN, this path will not work.

## Public routing proposal (not applied)

Only after separate owner approval, confirm the Windows WAN is publicly routable and not behind CGNAT. The smallest public setup would use `rtc.vinodbalakumar.com` with a trusted certificate and WSS on TCP 443, plus UDP 7882 to the LiveKit media server; TCP 7881 may be added as a documented ICE-TCP fallback. Keep API signaling on private 7880 behind the TLS endpoint. If direct UDP cannot work for a client network, TURN requires a separately approved hostname/certificate and port plan (LiveKit documents TURN/TLS on 5349 or 443 when no load balancer is in front, and TURN/UDP on 3478). Public DNS, firewall/router changes, and ports must stay closed until the owner approves the exact plan and rollback. See the upstream port matrix and deployment guide linked in `docs/qa/livekit-self-hosted-readiness.md`.

Rollback for a future external route is to remove the new DNS/forward/firewall entries and TLS proxy route, restore the prior API runtime (`RTC_PROVIDER=local`), and keep the present development services unchanged. No public routing or same-LAN TLS setup was changed by this harness.
