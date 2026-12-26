# Background audio QA status

## Source behavior

- Live Room listeners see an explicit **Listen while UOkay is minimized** control only after joining a live audio room. It is off by default and is scoped to the current signed-in user and room.
- Listener background mode is playback-only. The Android foreground service requests `mediaPlayback` only, checks notification availability, and exposes a **Stop listening** notification action. The listener path does not request microphone permission or publish microphone/camera tracks.
- Accepted one-to-one audio/video calls keep audio in the background only after the user turns on **Allow audio while UOkay is minimized**. Existing camera lifecycle handling pauses video capture while backgrounded.
- Room disconnect, room access revalidation failure, a background-service stop, app teardown, or a reconnect transition stops local media and clears background opt-in. Reconnection requires the user to enable it again.
- iOS uses the existing `UIBackgroundModes: ["audio"]` declaration and the active LiveKit audio session. Android uses the existing private foreground-service plugin and media-playback service type.

## Verification

- Focused background-audio source tests: 7 passed.
- Mobile full tests: 511 passed.
- Mobile, contracts, API, Admin, and website TypeScript checks passed. API full tests: 644 passed, 2 skipped. Admin tests: 67 passed.
- No native build, deployment, database migration, or real media session was run for this change.
- Physical Android and iOS checks remain outstanding: minimize and lock screen during an opted-in listener session, confirm audio continues, use the notification stop action on Android, revoke room access/end the room, and verify audio stops. Also verify opt-out and reconnection require foreground interaction. Confirm that microphone and camera indicators stay off throughout listener playback.

## Migration status

This change adds no database migration. Keep the existing direct-audio waiting-room migration unapplied as before.
