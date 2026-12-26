# Background incoming calls: gated next increment

The current implementation opt-in registers INCOMING_CALL for one active refresh session and installation. Calls still require foreground availability. The app's background disconnect is intentional; it must never be removed to make people look Online. The current committed-ring best-effort delivery is also not enough to authorize a background call: an API crash between ring commit and dispatch loses the alert.

## Additive source only (not applied, not activated)

The separate `background_call_leases` and `incoming_call_push_deliveries` migration and tested candidate policy/queue planner are groundwork only. There is no live worker or new call admission in this increment. Existing favourite notification outbox remains unchanged.

Next integration in one reviewed source change:

1. Add authenticated session+installation-scoped grant/revoke endpoint, default OFF, server-issued time and max 30-minute lease. Require explicit user action and verified native registration with authorized INCOMING_CALL event; bind snapshots of user/session/installation. Renewal only on deliberate active foreground setting use (never polling or silent startup). Revocation, sign-out/switch, invalid token, user disabling receiving mode, manual Offline/DND/Away, and expired lease/session deny eligibility. A stale registration must not silently inherit consent.
2. Require a separately default-disabled server capability, usable credential, and actual controlled delivery proof before grant or admission. Never convert this into heartbeat, Online badge or random/waiting-room eligibility; expose a distinct opt-in availability label only after server eligibility is confirmed. First rollout direct calls from an explicitly permitted known peer; current blocked/busy/adult/mode/caller foreground checks remain.
3. Under participant locks, query the current exact registration+session+lease, evaluate eligibility, create RINGING call and durable delivery row atomically. Abort if the required row cannot be committed. Use one registration identity per permitted installation and dedupe by call+registration. Keep existing foreground behavior independent.
4. Add separate bounded worker: claim with SKIP LOCKED, recheck exact active registration/token, session, opt-in lease, current mode and manual availability, block and busy (excluding the same ringing call), known peer link, actual call state/receiver, expiry and provider readiness immediately before decrypt/send. Only generic notification and callId, per-call collapse key, TTL not beyond queue/ring/lease expiry; cancelled, failed, missed, superseded and expired rings must not send. Backoff only within expiry and cancel invalid token. Provider success is acceptance by provider, not delivery proof. Never start mic/camera or call automatically.
5. Notification tap revalidates exact current account, receiver, ring TTL and eligibility before opening accept UI. Acceptance remains user-driven with contextual permissions. Do not use PushKit/CallKit/full-screen alerts or promise force-quit delivery without separate platform-specific review/proof.

## Evidence needed before activation

Unit + transaction/migration validation: default disabled, manual status and modes, lease expiry/revocation, old session/new install, block/busy and known-peer negatives, atomic ring+outbox rollback, idempotency, cancel/expire races, worker crash recovery, stale sends. Native opt-in and explicit revoke, real foreground/background/closed-app push receipt on authorized Android/iOS, muted/denied permission behavior, no capture on receive, acceptance, and two-way media are distinct verification gates. Closed app delivery is platform dependent (including force-stop and iOS restrictions); never guarantee it.

Dependency-free candidate policy test: `node --experimental-strip-types scripts/qa/test-background-call-eligibility.mjs`. The full Prisma/API test runner was unavailable in this isolated checkout; migration not applied or schema CLI validated.
