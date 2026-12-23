# LiveKit self-hosted readiness (development)

## Read-only finding

Checked against `origin/develop` at `d4d3263bfd46976027f54c82d517d1bacd3c2166` and the running Windows development Compose stack. No service, source, firewall, router, DNS, or credential changes were made.

- The API is still `RTC_PROVIDER=local`; call signaling/status does not mean media is connected.
- The existing LiveKit container runs `livekit/livekit-server:latest` with `--dev`, binds to the host's private LAN interface, and has no config or TLS certificate mounted. Do not expose this instance to the Internet.
- Current host mappings are TCP 7880, TCP 7881, and UDP 7882. The configured service does not map the default UDP ICE range 50000–60000. No TURN port mapping is present.
- The Nginx gateway listens on port 80 and routes health, API, Admin, and website only; it has no LiveKit WebSocket or TURN route. Existing HTTPS for the website does not establish an HTTPS/WSS route or certificate for a LiveKit hostname.
- `livekit.vinodbalakumar.com` and `turn.vinodbalakumar.com` currently have no DNS answer. No local `cloudflared` service was found. The running host has a private LAN address; whether the router has a public, non-CGNAT WAN address is not verified. No public IP was queried or recorded. Host firewall authorization for LiveKit media ports was not confirmed.
- API source supports `RTC_PROVIDER=livekit-local`, but requires `LIVEKIT_URL`, `LIVEKIT_API_KEY`, and `LIVEKIT_API_SECRET`. Actual call-room use additionally requires the explicit room-only gate and a server configuration that disables automatic room creation. Those settings are not enabled. No media token or user call was generated during this check.

## Isolated synthetic SFU proof

On 2026-12-23 a separate local-only smoke test was run with the pinned LiveKit v1.14.0 image and two synthetic Go participants. It used its own `--internal` Docker network, generated credentials and `room.auto_create: false`; it published no host ports and did not contact the existing UOkay API, current LiveKit service, database, or QA accounts. LiveKit rejected a missing-room join and a deliberately expired signed token (401); after explicit room creation, both participants received the other's synthetic Opus-silence and VP8 RTP payloads. The observed counts were A→B 13 audio and 3 video; B→A 12 audio and 3 video. Hangup and room deletion passed. The reusable harness is in `tools/livekit-synthetic-smoke/`.

This establishes local SFU packet transport only. It does not establish real-device decoding/rendering, microphone/camera capture, UOkay API token flow, TLS/WSS, LAN/WAN routing, TURN, or calls through the app.

## Minimum prerequisites before real calls

1. Decide where the media server will be reachable. For the Windows host, the owner must verify the router's WAN address is publicly routable and not behind CGNAT. If it is not, a separately approved public host/relay is required; no paid service has been selected.
2. For same-LAN QA without public forwarding, the owner must approve a private DNS name resolving to the Windows LAN address, a trusted cert (prefer DNS-01 validation at the authoritative DNS provider so the devices trust it), a TLS/WSS route on TCP 443 to private signaling TCP 7880, and a Windows firewall scope limited to the actual QA LAN subnet. Media can use UDP mux 7882; allow TCP 7881 only if the selected clients require ICE-TCP fallback. The current gateway has no TLS listener/LiveKit route, so this requires an explicit gateway TLS configuration and careful reload. No such changes were made.
3. Owner approval is required before creating public DNS records, exposing media ports, adding router forwards, or changing the firewall. The minimum proposed public route is a dedicated `rtc.vinodbalakumar.com` hostname with DNS-01 trusted certificate, WSS TCP 443 to the TLS endpoint, UDP 7882 for media, and TCP 7881 only if ICE-TCP fallback is required. First verify the WAN is publicly routable and not behind CGNAT. Add TURN only if client networks need it; use a separately approved hostname/certificate and LiveKit's documented TURN ports.
4. Replace `--dev` and `latest` with a pinned LiveKit release and a locked server config, protected credentials, TLS, room `auto_create: false`, and a narrowly defined room policy. Store secrets only in the protected runtime secret mechanism.
5. Do not send UDP media through the current HTTP-only Nginx route. After the chosen network changes are approved and verified, configure the protected API URL/key/secret, switch only development to `livekit-local`, and enable the explicit-room gate after checking the server config. Then validate signed webhook delivery, participant membership, actual audio/video track reception, reconnect behavior, and room cleanup with the two designated QA devices. Preserve the current local fallback and rollback image until end-to-end media is proven.

The official LiveKit deployment guide requires a domain and trusted certificate for secure SDK connectivity, and discusses TURN/TLS and Docker networking: [Deploying LiveKit](https://docs.livekit.io/transport/self-hosting/deployment/). The current documented public port matrix lists signaling 7880, ICE UDP 50000–60000 or UDP mux 7882, ICE TCP 7881, and optional TURN ports: [Ports and firewall](https://docs.livekit.io/transport/self-hosting/ports-firewall/).

## Rollback boundary

Until prerequisites are approved and tested, leave `RTC_PROVIDER=local`, the existing `--dev` container LAN-only, and all router/firewall/DNS/public-ingress settings untouched. Any future trial should be a development-only API/server change with an exact prior image/config snapshot and no changes to user records or sessions.
