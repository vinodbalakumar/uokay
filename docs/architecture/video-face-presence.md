# Mutual face-presence gate and AR effects

Status: **privacy-gate logic drafted and tested; native camera integration is pending.** Nothing in this change inspects camera frames, publishes presence, suppresses LiveKit video, blurs a receiver, or renders effects. Do not advertise the behavior as available or claim a blur is active.

## Current constraint

The app publishes video through `@livekit/react-native` 3.2.0 and `@livekit/react-native-webrtc` 150.2.0. `LiveMediaCall.native.tsx` creates the LiveKit room camera through `localParticipant.setCameraEnabled`; the call SDK owns that capture session. The current JS API in this app does not expose camera frames to an on-device detector. Expo Camera SDK 58 documents barcode scanning, not face detection; adding a second camera preview would compete with LiveKit’s camera session and would not gate the actual outgoing track.

Official references:

- [LiveKit React Native setup](https://docs.livekit.io/transport/sdk-platforms/react-native/) describes the native WebRTC capture integration and Expo development-build requirement.
- [LiveKit camera publishing](https://docs.livekit.io/transport/media/publish/) documents camera track enable/disable and mute behavior. Track muting can stop transmission, but does not itself provide raw frames to the application.
- [Expo Camera SDK 58](https://docs.expo.dev/versions/v58.0.0/sdk/camera/) documents barcode detection; it does not provide a face detector.
- [Google ML Kit face detection](https://developers.google.com/ml-kit/vision/face-detection/) is on-device and detects faces without recognizing individuals. Its [face mesh](https://developers.google.com/ml-kit/vision/face-mesh-detection) can provide AR-oriented points but is beta and has no SLA.
- [VisionCamera frame output](https://react-native-vision-camera.com/docs/guides/frame-processors) provides native frame processing through a separate camera session. Adopting it does not feed frames into the current LiveKit track automatically; a native bridge/custom LiveKit capturer is still required.

## Safe integration design

1. Add a cross-platform native frame hook to the existing LiveKit-owned camera capture path, before encoding. Run a lightweight presence-only detector on-device. Keep raw frames and any landmarks in memory only; never write or transmit them. Detector startup/error, no face, occlusion, camera-off, background, and stale frames all mean **closed**.
2. Generate a new cryptographically random local challenge nonce for every call/media-session mount. Exchange only the call ID, ephemeral session ID, boolean `facePresent`, increasing sequence, and response-to-nonce over the authenticated call data channel. The receiver must bind the transport identity and participant SID from the LiveKit event, reject wrong call/SID/session, duplicate or decreasing sequence, missing nonce response, malformed data, and stale arrivals. Clear all state on disconnect/reconnect and remount.
3. Open a sender's frame gate only while its own fresh detector sample and the peer's fresh, nonce-bound report both say present. Close it immediately otherwise. Suppress the outgoing frame before encode where the native integration supports it; a receiver must also render an opaque neutral tile whenever the shared gate is closed. A visual overlay alone is not a privacy guarantee.
4. Audio remains independent and continues when the video gate is closed. Reconnection, detector loss, signal send/receive failure, and camera-off return to closed state.
5. Build original UOkay face effects only from the same detector's local ephemeral landmarks. Keep the picker at no effect by default. Apply glasses, decorative masks, and hairstyles locally before publish, only after the mutual gate opens; never use the rendered/virtual effect frame as presence evidence. Do not use Snapchat assets or a paid SDK without approval.

## Implemented isolated logic

`apps/mobile/src/video-face-presence.ts` contains a pure boolean gate and data-message validation helper. It accepts no image or landmark objects. Remote data must be tied to the current transport identity/SID and reply to the receiver's fresh nonce; receive time and monotonic sequence enforce freshness/replay behavior. The helper is not currently imported by the call UI and cannot detect faces or change media.

`apps/mobile/tests/video-face-presence.test.mjs` uses synthetic values only. It covers absent/stale/missing state, camera-off, disconnect, detector/signal error, old calls/sessions, wrong transport identity/SID, nonce mismatch, malformed messages, and non-increasing sequence.

## Required before enabling the feature

- Implement the native frame tap and detector for both Android and iOS; verify it runs on the exact pre-effect, pre-encode camera frames used by LiveKit.
- Confirm how the native hook masks/suppresses frames atomically. A JS receiver overlay alone cannot stop an unblurred outgoing frame from reaching the other participant.
- Add the room handshake/presence transport only after reviewing payload authorization, data-channel reliability, reconnect and participant-identity behavior.
- Integrate local-only AR rendering after mutual gating; do not enable filters while the detector or sender-side privacy gate is unhealthy.
- Run synthetic/native unit tests, then platform builds and device tests with non-human synthetic camera fixtures. No real faces, calls, biometric data, or production media should be used for this work.
