# LiveKit self-hosted readiness (development)

## Read-only finding

Checked against `origin/develop` at `d4d3263bfd46976027f54c82d517d1bacd3c2166` and the running Windows development Compose stack. No service, source, firewall, router, DNS, or credential changes were made.

- The API is still `RTC_PROVIDER=local`; call signaling/status does not mean media is connected.
- The existing LiveKit container runs `livekit/livekit-server:latest` with `--dev`, binds to the host's private LAN interface, and has no config or TLS certificate mounted. Do not expose this instance to the Internet.
- Current host mappings are TCP 7880, TCP 7881, and UDP 7882. The configured service does not map the default UDP ICE range 50000–60000. No TURN port mapping is present.
- The Nginx gateway listens on port 80 and routes health, API, Admin, and website only; it has no LiveKit WebSocket or TURN route. Existing HTTPS for the website does not establish an HTTPS/WSS route or certificate for a LiveKit hostname.
- `livekit.vinodbalakumar.com` and `turn.vinodbalakumar.com` currently have no DNS answer. No local `cloudflared` service was found. The running host has a private LAN address; whether the router has a public, non-CGNAT WAN address is not verified. No public IP was queried or recorded. Host firewall authorization for LiveKit media ports was not confirmed.
- API source supports `RTC_PROVIDER=livekit-local`, but requires `LIVEKIT_URL`, `LIVEKIT_API_KEY`, and `LIVEKIT_API_SECRET`. Actual call-room use additionally requires the explicit room-only gate and a server configuration that disables automatic room creation. Those settings are not enabled. No media token or user call was generated during this check.

## Minimum prerequisites before real calls

1. Decide where the media server will be reachable. For the Windows host, the owner must verify the router's WAN address is publicly routable and not behind CGNAT. If it is not, a separately approved public host/relay is required; no paid service has been selected.
2. Owner approval is required before creating DNS records, exposing media ports, adding router forwards, or changing the firewall. Provide dedicated LiveKit and (if enabled) TURN hostnames with trusted CA certificates.
3. Replace `--dev` and `latest` with a pinned LiveKit release and a locked server config, protected credentials, TLS, room `auto_create: false`, and a narrowly defined room policy. Store secrets only in the protected runtime secret mechanism.
4. Route the signaling API through a TLS-terminating endpoint (`wss://...`). For media, choose either the documented UDP ICE range 50000–60000 or UDP mux on 7882, plus TCP 7881 fallback. If TURN/TLS is enabled, provision the separate TURN domain/certificate and port; if no load balancer is in front, LiveKit documents port 443 for TURN/TLS. Do not send UDP media through the current HTTP-only Nginx route.
5. After network approval, configure the protected API URL/key/secret, switch only development to `livekit-local`, and enable the explicit-room gate after checking the server config. Then validate signed webhook delivery, participant membership, audio/video track publication and remote reception, reconnect behavior, and room cleanup with the two designated QA devices. Preserve the current local fallback and rollback image until end-to-end media is proven.

The official LiveKit deployment guide requires a domain and trusted certificate for secure SDK connectivity, and discusses TURN/TLS and Docker networking: [Deploying LiveKit](https://docs.livekit.io/transport/self-hosting/deployment/). The current documented public port matrix lists signaling 7880, ICE UDP 50000–60000 or UDP mux 7882, ICE TCP 7881, and optional TURN ports: [Ports and firewall](https://docs.livekit.io/transport/self-hosting/ports-firewall/).

## Rollback boundary

Until prerequisites are approved and tested, leave `RTC_PROVIDER=local`, the existing `--dev` container LAN-only, and all router/firewall/DNS/public-ingress settings untouched. Any future trial should be a development-only API/server change with an exact prior image/config snapshot and no changes to user records or sessions.
