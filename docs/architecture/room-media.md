# Live room media

## Transport

Group audio rooms reuse the configured local LiveKit deployment. This is an opt-in development transport; when `RTC_PROVIDER` is `local`, the API returns `ROOM_MEDIA_UNAVAILABLE` and the app must continue to describe the room as a local simulation. No room call billing, rates, recordings, camera publishing, or cash value is implemented.

The mobile client requests a credential only after joining a room. It starts an audio-only LiveKit connection; microphone capture begins only after the user explicitly taps Enable microphone. Listeners connect without publishing. Camera and data-channel publishing are disabled.

## API

`GET /api/v1/rooms/:id/media-token` requires an authenticated, active account, a `LIVE` room, current membership, and no blocked relationship with another room participant. Host and accepted-speaker roles receive a five-minute token with microphone-only publishing rights. Listener roles receive a subscribe-only token. The server derives authorization from current room membership; it does not accept a role or publish permission from the client.

Errors include `ROOM_MEDIA_UNAVAILABLE`, `ROOM_NOT_FOUND`, `ROOM_NOT_LIVE`, `ROOM_MEMBERSHIP_REQUIRED`, and the existing block/authorization errors.

## Lifecycle and limits

The client releases the LiveKit room and native audio session when it unmounts, encounters a media error, or backgrounds. It requests fresh credentials when the user retries. Background audio continuity, incoming room calls, speaker queue realtime updates, and cross-device recovery are not supported or verified. Android native install and microphone tests remain blocked by the current Windows CMake path-length issue; iOS requires macOS/Xcode.

No database migration or dependency change was needed for room media credentials. Room membership and speaker approvals remain in existing PostgreSQL records.
