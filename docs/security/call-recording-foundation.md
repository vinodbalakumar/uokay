# Call recording consent foundation

This change stores an optional, versioned user choice and evaluates a fail-closed readiness decision. It does not capture or store call media, start LiveKit Egress, expose playback or downloads, or grant moderation staff recording access.

## Consent behavior

- Existing accounts have no consent rows and resolve to opted out.
- `GET /me/call-recording-consent` returns the current version, purpose, enabled state, and last change time.
- `PUT /me/call-recording-consent` appends an affirmative grant event. The submitted version and purpose must exactly match the current server text.
- `DELETE /me/call-recording-consent` appends a revocation event. It never erases the prior event.
- A current grant is valid only when the latest event is `GRANTED` and both version and purpose match. Revocation and stale versions fail closed.
- Per-user revisions are allocated under a row lock to retain event order across concurrent updates.

## Recording readiness

`GET /calls/{id}/recording-readiness` is scoped to a call participant. It returns only the aggregate decision and an audio-only scope. Readiness requires an active call, exactly two distinct participants, current consent from both, and verified Egress, storage approval, transport and at-rest encryption, retention/deletion, and moderation access auditing.

Every shipped infrastructure readiness flag is hard-coded false because no Egress or protected recording storage integration is present or verified. The endpoint therefore cannot authorize a recording. A later implementation must also add per-call visible recording notice and indicator, immediate stop/revoke behavior, restricted audited playback/download, and synthetic end-to-end tests before any activation.
