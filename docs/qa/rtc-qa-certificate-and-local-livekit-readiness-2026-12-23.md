# RTC QA certificate and local LiveKit readiness

Checked 2026-12-23. Scope is Windows development/SAME-LAN QA only. This runbook does not authorize or record a public media route, router change, DNS A/AAAA record, broad firewall opening, API provider switch, or call to a real user.

## Certificate and DNS evidence

Owner-reported: a Let's Encrypt YR2 certificate for `rtc-qa.vinodbalakumar.com` was issued after manual DNS-01 on 2026-12-23. The owner reports two authoritative nameservers and two public resolvers agreed before validation and the challenge TXT was deleted after issuance. Reported expiry is 2027-03-23; reported thumbprint is `54712F426A8795CDEB543444884831C93BEF36C9`. Challenge contents are intentionally omitted.

Local recheck on 2026-12-23:

- The owner-local PFX path exists under `%LOCALAPPDATA%\UOkayQA\rtc-acme\certificate\rtc-qa.vinodbalakumar.com.pfx`.
- The PFX ACL contains one access rule and no broad Users, Authenticated Users, or Everyone read ACE. The PFX was loaded in memory by the temporary loopback TLS probe; it was not exported, hashed, or copied, and no key material was printed.
- `Get-PfxData` matched the reported thumbprint and returned CN/SAN `rtc-qa.vinodbalakumar.com`, issuer `CN=YR2, O=Let's Encrypt, C=US`, validity `2026-12-24T01:30:16Z` to `2027-03-24T01:30:15Z`, and `HasPrivateKey=true`. This metadata check did not export or copy the private key, and no key material was printed. The thumbprint was not found in LocalMachine My/WebHosting or CurrentUser My stores. `wacs.exe` is not installed and no usual ProgramData win-acme state files were present.
- Public DNS checks currently return zero A, AAAA, and `_acme-challenge.rtc-qa.vinodbalakumar.com` TXT records. Public NS responses were Cloudflare nameservers.
- A temporary Node HTTPS probe loaded the existing PFX with a per-process OpenSSL legacy provider, bound only to `127.0.0.1:19443`, and served a synthetic health response. `curl --resolve rtc-qa.vinodbalakumar.com:19443:127.0.0.1 https://rtc-qa.vinodbalakumar.com:19443/health` returned HTTP 200 with TLS verify result 0; hostname verification remained enabled and no host/public DNS was changed. The process and temporary script were removed. This verifies the certificate for local HTTPS only, not LiveKit WebSocket or media.

## Verified ACME client artifact

The official win-acme website lists version 2.2.9.1 / build 2.2.9.1701. The official x64 trimmed archive was downloaded only to calculate its digest; it was not extracted or executed:

- Official release: `https://github.com/win-acme/win-acme/releases/tag/v2.2.9.1701`
- Asset: `win-acme.v2.2.9.1701.x64.trimmed.zip`
- Measured SHA-256: `F4DC3B144841FFDBA391CE168C273D7A686D45A359075E30EE4BF4EE186857D6`
- Official manual DNS plugin: `https://www.win-acme.com/reference/plugins/validation/dns/manual`
- Let's Encrypt DNS-01: `https://letsencrypt.org/docs/challenge-types/`

The archive remains in the owner's local Temp staging folder. No win-acme install or scheduled task was created.

## Runtime and same-LAN route

The development API still reports `RTC_PROVIDER=local`. The existing LiveKit service remains `livekit/livekit-server:latest` on its prior LAN-bound mappings; it was not modified. The last validated isolated synthetic SFU used the pinned image `livekit/livekit-server@sha256:b0d5e14b41154c43a4b0128f58f82be2aa2ed1eaddbc4bb9aec2913b4fc23df2` (v1.14.0). This is a repeatable QA candidate pin, not an approved production version.

Public A/AAAA for the QA hostname are absent. Devices on the same LAN will require a split-horizon DNS answer mapping `rtc-qa.vinodbalakumar.com` to the Windows host's private interface address. The address and QA subnet were intentionally not recorded here. No DNS override or hosts entry was changed. Any future inbound firewall rule must be restricted to the verified QA subnet and exact ports. No router forwarding is required for same-LAN routing.

No LiveKit WSS listener, certificate mount, or TLS media endpoint was started. The PFX password was not supplied to the operator process, so no conversion/export was attempted. Do not put a PFX password in CLI arguments, environment variables, source, logs, or chat. If conversion is required, the owner must enter it through a local secure prompt into a protected staging process; the resulting key file must have restrictive ACLs and be removed when the temporary QA service is removed.

## Isolated QA configuration plan

After PFX verification and safe key staging:

1. Start a separate QA LiveKit instance with the pinned v1.14.0 image digest, `room.auto_create: false`, generated non-default QA credentials, and no API/database dependency. Do not alter the existing `latest` service.
2. Use a separate TLS/WSS endpoint for the QA hostname. Bind TCP 443 only on the private QA interface and route WSS internally to LiveKit TCP 7880. Allow UDP mux 7882 only from the verified QA subnet. Add ICE/TCP 7881 only if those exact clients need it.
3. Add a split DNS override only in the chosen local resolver, pointing the QA hostname to the private interface. Keep public A/AAAA absent. Test hostname and chain validation with TLS verification enabled.
4. Before a firewall change, record the current rule state, interface, and QA CIDR. Any rule must allow the exact QA CIDR and ports only. Rollback removes only that named rule and the one local DNS override.
5. Run synthetic WSS/media checks first. The parent coordinates Android/iOS permission prompts and real two-device QA separately. Do not change the API provider until the protected endpoint, certificate, and access path have been verified.

Rollback for an isolated service attempt: remove only the new QA container, its private network, temporary key export, and explicitly created resolver/firewall entries. Leave the existing API, LiveKit, gateway, website, database, accounts, and sessions untouched. Recording remains off.

## What is still unverified

This check verified PFX certificate metadata and a loopback HTTPS hostname handshake. A later bounded attempt started the pinned LiveKit v1.14.0 image (`sha256:b0d5e14b41154c43a4b0128f58f82be2aa2ed1eaddbc4bb9aec2913b4fc23df2`) in a separate container, published only to loopback ports 19444/TCP and 19445/UDP, with a temporary PFX-backed TLS proxy on 19443/TCP. The container used a random synthetic API key and secret, a read-only config mount, 768 MiB memory and one CPU; it did not attach to the existing service network or API/database. The local synthetic Go client reached the run but exited with code 2; its stderr was suppressed by the wrapper, so the failing assertion is unknown. No successful WSS/media result is claimed. The container, client staging, proxy, and temporary config were removed in the script's cleanup. No host port 7882, other service, firewall rule, DNS record, hosts file, account, session, or database was changed. Free memory after cleanup was about 2.2 GiB, below the 2.6 GiB gate, so no retry was made.

Split DNS, same-LAN device routing, Windows Firewall, and Android/iOS reachability remain unverified. The previous synthetic RTP result proves synthetic delivery through an isolated SFU, but not delivery through this certificate or to either device.
