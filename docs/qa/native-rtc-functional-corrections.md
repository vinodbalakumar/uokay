# Native RTC call functional corrections (private QA, 2026-12-25)

Previous native audio run had both microphone publications and subscriptions, but the Windows listener reported no voice. Native video published only the Android camera; the iOS simulator did not publish a camera. Signaling, transport or a published/subscribed track is not proof of audible/rendered media.

Source corrections:
- Incoming acceptance now explicitly checks the selected call's microphone/camera permissions before the server accept, just as outgoing does, and ignores a stale result after call/account changes.
- Uses the installed LiveKit SDK's Android communication audio preset and Bluetooth/headset/speaker/earpiece preference, iOS default speaker option and existing automatic native audio engine policy. No OS volume override. The reported AVAudioSession -50 echo-cancel input warning is not established as the cause.
- Configure native audio before connecting, explicit auto-subscription, and a custom Room's actual options rather than ignored component options. Mic and video publication attempted separately after connection; actual SDK local state drives controls, unavailable camera is explicit, mute/subscription state no longer implies perceptual proof. A presence-only profile refresh does not request a new media credential. Retry still uses a fresh authenticated credential after cleanup.
- After an ended call, terminal identity is tracked in-memory per account; recovery/incoming/poll responses cannot resurrect that call after Skip/Recents. Dismiss clears the matching call/reference and invalidates recovery. New separate calls remain possible. No feedback is submitted on Skip.
- Optional QA-only metadata: build must explicitly set EXPO_PUBLIC_RTC_QA_STATS=true and media credentials must target the exact existing WSS QA hostname. Up to 24 samples per connected interval, 2.5 seconds apart. Fixed direction/kind/track state and RTP packets, bytes, frames encoded/decoded only; absent data is null. No raw report, participant/call identifiers, URLs, ICE, token, address, SDP, voice, image, or recording. Default off.

Verification checklist for authorized private pair:
1. Both clients publish microphone and receive remote audio. Verify audible voice independently in each direction, not only packets. Compare sender outbound and receiver inbound packet/byte counters. If absent/null, identify transport/SDK limitation; if growing but silent, inspect input capture/playout route. Do not record speech.
2. On video, check outbound encoded and peer inbound decoded frames plus visible image in both directions. Confirm both actual camera controls. No synthetic camera substitute earns a physical device pass.
3. End from each side, tap feedback Skip and top Recents, no re-entry; start a new call. Check active server calls zero and native resource cleanup.
4. Physical iPhone camera proof is required: Apple's current simulator guidance notes hardware-specific limitations (https://developer.apple.com/documentation/xcode/running-your-app-on-simulated-or-physical-devices), and Apple Developer Forums staff explicitly state iOS Simulator camera capture is unsupported (https://developer.apple.com/forums/thread/847994). The installed WebRTC iOS capturer enumerates AVCaptureDevice and returns immediately if none is available. Do not claim simulator camera capture merely because permission was granted.

No production change, recording, billing, credential disclosure, device interaction, or deployment from this source task.
