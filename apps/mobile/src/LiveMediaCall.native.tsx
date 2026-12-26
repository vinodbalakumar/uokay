import Constants from "expo-constants";
import { getRecordingPermissionsAsync } from "expo-audio";
import { getCameraPermissionsAsync } from "expo-image-picker";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, AppState, Platform, StyleSheet, View } from "react-native";
import { LocalizedPressable as Pressable, LocalizedText as Text } from "./localization";
import type { AuthSession, CallMode } from "@uokay/contracts";
import { CallRecordingInlineStatus } from "./CallRecordingInlineStatus";
import { getCallMediaToken } from "./services/api";
import { callMediaStatusLabel } from "./call-media-status";
import { createLiveMediaCleanup } from "./live-media-cleanup";
import { colors } from "./theme";
import { currentCameraFacing, countCameraInputs, flipPublishedCamera, type CameraFacing } from "./call-camera-flip";
import { callAudioOutput, initialCallAudioOutput } from "./call-audio-route";
import { useVideoFaceRenderGate } from "./use-video-face-render-gate";
import { startCallBackgroundAudio, stopCallBackgroundAudio, subscribeCallBackgroundAudioStopped } from "./call-background-audio";
import { rtcQaStatsEnabled, summarizeRtpStats } from "./rtc-qa-stats";

type LiveKitNative = typeof import("@livekit/react-native");
type LiveKitClient = typeof import("livekit-client");
type RegisterLocalStop = (stop: () => Promise<void>) => () => void;
export type CallFooterMediaControls = {
  disabled: boolean;
  mediaConnected: boolean;
  microphoneEnabled: boolean;
  cameraEnabled: boolean;
  toggleMicrophone: () => void;
  toggleCamera: () => void;
  cameraFlipAvailable: boolean;
  flipCamera: () => void;
  speakerEnabled: boolean;
  toggleSpeaker: () => void;
};
type RegisterCallControls = (callId: string, controls: CallFooterMediaControls) => () => void;

export function LiveMediaCall({ session, callId, mode, surfaceVisible=true, initialMicrophoneMuted=false, registerLocalStop, registerControls }: { session: AuthSession; callId: string; mode: CallMode; surfaceVisible?:boolean; initialMicrophoneMuted?: boolean; registerLocalStop: RegisterLocalStop; registerControls: RegisterCallControls }) {
  const [credentials, setCredentials] = useState<{ serverUrl: string; participantToken: string } | null>(null);
  const [sdk, setSdk] = useState<{ native: LiveKitNative; client: LiveKitClient } | null>(null);
  const [error, setError] = useState("");
  const [credentialAttempt, setCredentialAttempt] = useState(0);
  const sessionRef = useRef(session);
  sessionRef.current = session;
  const isExpoGo = Constants.appOwnership === "expo";

  useEffect(() => {
    if (isExpoGo) return;
    let active = true;
    void Promise.all([import("@livekit/react-native"), import("livekit-client")])
      .then(([native, client]) => {
        native.registerGlobals();
        if (active) setSdk({ native, client });
      })
      .catch(() => {
        if (active) setError("Audio and video calls need the UOkay development build. Expo Go does not include the call module.");
      });
    return () => { active = false; };
  }, [isExpoGo]);

  useEffect(() => {
    if (isExpoGo) return;
    let active = true;
    void getCallMediaToken(sessionRef.current, callId)
      .then(value => { if (active) setCredentials(value); })
      .catch(value => { if (active) setError(value instanceof Error ? value.message : "Could not connect to the call."); });
    return () => { active = false; };
  }, [session.user.id, callId, isExpoGo, credentialAttempt]);

  if (isExpoGo) return <Text style={s.message}>Audio and video calls need the UOkay development build. Expo Go does not include the call module.</Text>;
  if (error) return <Text style={s.error}>{error}</Text>;
  if (!sdk || !credentials) return <ActivityIndicator color={colors.primary} />;
  return <><NativeRoom {...credentials} callId={callId} mode={mode} surfaceVisible={surfaceVisible} initialMicrophoneMuted={initialMicrophoneMuted} sdk={sdk} registerLocalStop={registerLocalStop} registerControls={registerControls} onRetry={() => {
    setCredentials(null);
    setError("");
    setCredentialAttempt(value => value + 1);
  }} /><CallRecordingInlineStatus session={session} callId={callId} /></>;
}

function NativeRoom({ serverUrl, participantToken, callId, mode, surfaceVisible, initialMicrophoneMuted, sdk, onRetry, registerLocalStop, registerControls }: { serverUrl: string; participantToken: string; callId: string; mode: CallMode; surfaceVisible:boolean; initialMicrophoneMuted:boolean; sdk: { native: LiveKitNative; client: LiveKitClient }; onRetry: () => void; registerLocalStop: RegisterLocalStop; registerControls: RegisterCallControls }) {
  // One-to-one mobile calls use a bounded single camera layer. This avoids
  // decoder churn (180p/360p/8px transitions) and multiple encoders on low-RAM QA
  // devices. Transport congestion control still adapts bandwidth/framerate.
  const room = useMemo(() => new sdk.client.Room({
    adaptiveStream: false,
    dynacast: false,
    audioCaptureDefaults: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    videoCaptureDefaults: { resolution: { width: 640, height: 360, frameRate: 20 } },
    publishDefaults: {
      simulcast: false,
      videoEncoding: { maxBitrate: 450_000, maxFramerate: 20 },
      degradationPreference: "maintain-resolution",
    },
  }), [sdk, callId]);
  const [retrying, setRetrying] = useState(false);
  const [connectionError, setConnectionError] = useState("");
  const [audioReady, setAudioReady] = useState(false);
  const [backgroundNotice, setBackgroundNotice] = useState("Background audio is off until you enable it below.");
  const backgroundReady = useRef(false);
  const [backgroundOptIn, setBackgroundOptIn] = useState(false);
  const reportBackgroundReady = useCallback((ready: boolean) => { backgroundReady.current = ready; }, []);
  const mediaLifecycle = useMemo(() => {
    let audioStart: Promise<unknown> | null = null;
    let disposed = false;
    const ensureActive = () => {
      if (disposed || AppState.currentState === "background") throw new Error("Return to UOkay to start the call.");
    };
    const cleanup = createLiveMediaCleanup(room, async () => {
      // Release the foreground service even if native audio cleanup throws.
      // Wait for in-flight initialization first so it cannot finish after stop.
      try {
        await audioStart?.catch(() => undefined);
        await sdk.native.AudioSession.stopAudioSession();
      } finally {
        backgroundReady.current = false;
        await stopCallBackgroundAudio(callId);
      }
    });
    return {
      startAudio: () => {
        audioStart = Promise.resolve().then(async () => {
          // The intended call action checked the OS permission. Recovery/reconnect must
          // never trigger a new native sensor prompt.
          if (!(await getRecordingPermissionsAsync()).granted) {
            throw new Error("Microphone permission is required to start the call.");
          }
          ensureActive();
          await sdk.native.AudioSession.configureAudio({
            android: { audioTypeOptions: sdk.native.AndroidAudioTypePresets.communication, preferredOutputList: ["bluetooth", "headset", "earpiece", "speaker"] },
            ios: { defaultOutput: initialMicrophoneMuted && mode === "AUDIO" ? "speaker" : "earpiece" },
          });
          ensureActive();
          await sdk.native.AudioSession.setDefaultRemoteAudioTrackVolume(1);
          await sdk.native.AudioSession.startAudioSession();
          ensureActive();
        });
        return audioStart;
      },
      isDisposed: () => disposed,
      cleanup: () => {
        disposed = true;
        backgroundReady.current = false;
        // Stop a pending service immediately, and again after initialization
        // settles. The native call ID guard prevents releasing another call.
        void stopCallBackgroundAudio(callId).catch(() => undefined);
        return cleanup();
      },
    };
  }, [room, sdk, callId, mode, initialMicrophoneMuted]);

  useEffect(() => registerLocalStop(mediaLifecycle.cleanup), [mediaLifecycle, registerLocalStop]);

  const failMedia = useCallback((message: string) => {
    setAudioReady(false);
    setConnectionError(message);
    void mediaLifecycle.cleanup();
  }, [mediaLifecycle]);

  useEffect(() => {
    let active = true;
    const unsubscribe = subscribeCallBackgroundAudioStopped(callId, () => {
      if (active) failMedia("The active audio service stopped. Return to UOkay to reconnect.");
    });
    const start = mediaLifecycle.startAudio();
    void start
      .then(() => { if (active) setAudioReady(true); })
      .catch(reason => { if (active) failMedia(reason instanceof Error ? reason.message : "Could not start the audio session."); });
    return () => {
      active = false;
      unsubscribe();
      void mediaLifecycle.cleanup();
    };
  }, [callId, mediaLifecycle, failMedia]);

  useEffect(() => {
    const subscription = AppState.addEventListener("change", state => {
      // A healthy foreground audio service (or iOS audio session) keeps the
      // existing room through lock/unlock. Only an unavailable exemption
      // requires stopping local media instead of secretly recording.
      if (state === "background" && !backgroundReady.current) {
        failMedia("Background audio is unavailable. Return to UOkay to reconnect.");
      }
    });
    return () => subscription.remove();
  }, [failMedia]);
  if (connectionError) return <View style={s.failure}>
    <Text style={s.error}>{connectionError}</Text>
    <Pressable accessibilityRole="button" disabled={retrying} onPress={() => {
      if (retrying) return;
      setRetrying(true);
      // A short-lived media JWT may have expired. Complete old-room cleanup
      // before requesting a new token; the server rechecks active-call ownership.
      void mediaLifecycle.cleanup().finally(onRetry);
    }} style={s.retry}><Text style={s.retryText}>{retrying ? "Reconnecting…" : "Retry call connection"}</Text></Pressable>
  </View>;

  const LiveKitRoom = sdk.native.LiveKitRoom;
  return <LiveKitRoom room={room} serverUrl={serverUrl} token={participantToken} connect={audioReady} audio={false} video={false} connectOptions={{ autoSubscribe: true }} onDisconnected={() => { if (audioReady && !mediaLifecycle.isDisposed()) failMedia("Call media disconnected."); }} onError={error => { if (!mediaLifecycle.isDisposed()) failMedia(error.message); }}>
    <NativeRoomControls callId={callId} mode={mode} surfaceVisible={surfaceVisible} initialMicrophoneMuted={initialMicrophoneMuted} room={room} sdk={sdk} registerControls={registerControls} backgroundNotice={backgroundNotice} setBackgroundNotice={setBackgroundNotice} backgroundOptIn={backgroundOptIn} setBackgroundOptIn={setBackgroundOptIn} onBackgroundReady={reportBackgroundReady} isMediaStopped={mediaLifecycle.isDisposed} onUnsafeCamera={failMedia} diagnostics={rtcQaStatsEnabled(process.env.EXPO_PUBLIC_RTC_QA_STATS, serverUrl)} />
  </LiveKitRoom>;
}

function NativeRoomControls({ callId, mode, surfaceVisible, initialMicrophoneMuted, room, sdk, diagnostics, registerControls, backgroundNotice, setBackgroundNotice, backgroundOptIn, setBackgroundOptIn, onBackgroundReady, isMediaStopped, onUnsafeCamera }: { callId: string; mode: CallMode; surfaceVisible:boolean; initialMicrophoneMuted:boolean; room: InstanceType<LiveKitClient["Room"]>; sdk: { native: LiveKitNative; client: LiveKitClient }; diagnostics: boolean; registerControls: RegisterCallControls; backgroundNotice: string; setBackgroundNotice:(value:string)=>void; backgroundOptIn:boolean; setBackgroundOptIn:(value:boolean)=>void; onBackgroundReady:(ready:boolean)=>void; isMediaStopped: () => boolean; onUnsafeCamera: (message: string) => void }) {
  const connection = sdk.native.useConnectionState();
  const cameraTracks = sdk.native.useTracks(mode === "VIDEO" ? [sdk.client.Track.Source.Camera] : []);
  const tracks = sdk.native.useTracks(mode === "VIDEO" ? [sdk.client.Track.Source.Camera, sdk.client.Track.Source.Microphone] : [sdk.client.Track.Source.Microphone], { onlySubscribed: true });
  const subscribedRemoteTracks = tracks.filter(sdk.native.isTrackReference)
    .filter(track => !track.participant.isLocal && track.publication.isSubscribed && !track.publication.isMuted && Boolean(track.publication.track));
  const remoteAudioSubscribed = subscribedRemoteTracks.some(track => track.source === sdk.client.Track.Source.Microphone);
  const remoteVideoSubscribed = subscribedRemoteTracks.some(track => track.source === sdk.client.Track.Source.Camera);
  const mediaStatus = callMediaStatusLabel(connection, mode, remoteAudioSubscribed, remoteVideoSubscribed);
  const { isMicrophoneEnabled, isCameraEnabled } = sdk.native.useLocalParticipant();
  const [captureReady, setCaptureReady] = useState(false);
  const [captureError, setCaptureError] = useState("");
  const [subscriptionError, setSubscriptionError] = useState(false);
  const [controlBusy, setControlBusy] = useState(false);
  const [backgroundBusy, setBackgroundBusy] = useState(false);
  const [speakerEnabled, setSpeakerEnabled] = useState(false);
  const [cameraFacing, setCameraFacing] = useState<CameraFacing>("user");
  const [cameraInputCount, setCameraInputCount] = useState(0);
  const controlLock = useRef(false);
  const initialPublication = useRef(false);
  const mounted = useRef(true);
  const appForeground = useRef(AppState.currentState === "active");
  const [cameraForeground, setCameraForeground] = useState(appForeground.current);
  const cameraWanted = useRef(false);
  const backgroundGeneration = useRef(0);
  const surfaceVisibleRef=useRef(surfaceVisible);surfaceVisibleRef.current=surfaceVisible;
  const cameraForegroundEpoch = useRef(0);
  const cameraQueue = useRef<Promise<void>>(Promise.resolve());
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; cameraWanted.current = false; }; }, []);

  useEffect(() => {
    const generation = ++backgroundGeneration.current;
    let active = true;
    onBackgroundReady(false);
    if (!backgroundOptIn) {
      setBackgroundNotice("Background audio is off until you enable it below.");
      return () => { active = false; void stopCallBackgroundAudio(callId); };
    }
    if (connection !== "connected" || AppState.currentState !== "active" || isMediaStopped()) {
      setBackgroundOptIn(false);
      setBackgroundNotice("Background audio stopped because the call is reconnecting. Turn it on again when connected.");
      return () => { active = false; void stopCallBackgroundAudio(callId); };
    }
    setBackgroundBusy(true);
    setBackgroundNotice("Starting secure background audio.");
    void startCallBackgroundAudio(callId).then(result => {
      if (!active || backgroundGeneration.current !== generation || isMediaStopped()) {
        if (result.ready) void stopCallBackgroundAudio(callId);
        return;
      }
      if (result.ready) {
        onBackgroundReady(true);
        setBackgroundNotice("Background call audio is on. Camera stays off while UOkay is minimized.");
      } else {
        onBackgroundReady(false);
        setBackgroundOptIn(false);
        setBackgroundNotice(result.reason === "notifications-disabled"
          ? "Allow UOkay notifications to keep call audio while the screen is locked."
          : "Background audio is unavailable. Keep UOkay open during this call.");
      }
      setBackgroundBusy(false);
    }).catch(() => {
      if (active && backgroundGeneration.current === generation) {
        onBackgroundReady(false);
        setBackgroundOptIn(false);
        setBackgroundBusy(false);
        setBackgroundNotice("Background audio could not start. Keep UOkay open during this call.");
      }
    });
    return () => { active = false; onBackgroundReady(false); void stopCallBackgroundAudio(callId); };
  }, [callId, backgroundOptIn, connection, isMediaStopped, onBackgroundReady, setBackgroundNotice, setBackgroundOptIn]);

  // Serialize camera changes so locking during an in-flight camera request
  // cannot leave a newly started camera running behind the lock screen.
  const reconcileCamera = useCallback((forcePause = false): Promise<void> => {
    const pending = cameraQueue.current.catch(() => undefined).then(async () => {
      const participant = room.localParticipant;
      const shouldEnable = () => mode === "VIDEO" && mounted.current && !isMediaStopped() &&
        appForeground.current && AppState.currentState === "active" &&
        surfaceVisibleRef.current && cameraWanted.current && room.state === "connected";
      const pause = async () => {
        if (!participant.isCameraEnabled) return;
        try {
          // LiveKit's SDK-managed Camera track mute stops the native camera
          // MediaStreamTrack, and unmute reacquires it.
          await participant.setCameraEnabled(false);
          if (participant.isCameraEnabled) throw new Error("Camera did not pause");
        } catch {
          if (mounted.current) onUnsafeCamera("Could not safely pause the camera. Please reconnect.");
          throw new Error("Camera could not pause");
        }
      };
      if (forcePause || !shouldEnable()) {
        await pause();
        return;
      }
      if (participant.isCameraEnabled) return;
      if (!(await getCameraPermissionsAsync()).granted) throw new Error("Camera permission required.");
      if (!shouldEnable()) return;
      const devices = await navigator.mediaDevices.enumerateDevices();
      if (!devices.some(device => device.kind === "videoinput")) throw new Error("No camera input is available on this device.");
      if (!shouldEnable()) return;
      try {
        await participant.setCameraEnabled(true);
      } finally {
        // Recheck after asynchronous permission/capture/publish finishes.
        if (!shouldEnable()) await pause();
      }
      if (shouldEnable() && !participant.isCameraEnabled) throw new Error("Camera did not publish.");
      const facing = currentCameraFacing(participant.getTrackPublication(sdk.client.Track.Source.Camera)?.track?.mediaStreamTrack);
      if (facing && mounted.current) setCameraFacing(facing);
    });
    cameraQueue.current = pending.catch(() => undefined);
    return pending;
  }, [mode, room, onUnsafeCamera, isMediaStopped, sdk]);

  useEffect(() => {
    const subscription = AppState.addEventListener("change", state => {
      const active = state === "active";
      const wasActive = appForeground.current;
      if (!active && wasActive) {
        cameraForegroundEpoch.current += 1;
        // Resume only a camera that was actually on, not one the user muted
        // or one that had not yet successfully started.
        cameraWanted.current = cameraWanted.current && room.localParticipant.isCameraEnabled;
      }
      appForeground.current = active;
      setCameraForeground(active);
      if (mode === "VIDEO" && (active || wasActive)) {
        void reconcileCamera(!active).catch(() => {
          if (mounted.current && active) setCaptureError("Camera could not resume. Use the camera button to retry.");
        });
      }
    });
    return () => subscription.remove();
  }, [mode, reconcileCamera, room]);

  // A minimized video call pauses outgoing camera and requires explicit re-enable
  // upon restore. Audio transport/AudioSession remain mounted.
  useEffect(() => {
    if (mode !== "VIDEO" || surfaceVisible) return;
    cameraForegroundEpoch.current += 1;
    cameraWanted.current=false;
    void reconcileCamera(true).catch(()=>undefined);
  },[mode,surfaceVisible,reconcileCamera]);
  useEffect(() => {
    if (mode !== "VIDEO") return;
    // A fixed visible video layer avoids decoder resize churn; explicitly
    // suspend remote video (not remote audio) when it is not being displayed.
    const syncRemoteVideo = () => {
      for (const participant of room.remoteParticipants.values()) {
        for (const publication of participant.videoTrackPublications.values()) {
          if (publication.source === sdk.client.Track.Source.Camera) publication.setEnabled(cameraForeground && surfaceVisible);
        }
      }
    };
    syncRemoteVideo();
    room.on(sdk.client.RoomEvent.TrackPublished, syncRemoteVideo);
    return () => { room.off(sdk.client.RoomEvent.TrackPublished, syncRemoteVideo); };
  }, [cameraForeground, surfaceVisible, mode, room, sdk]);
  useEffect(() => {
    if (connection !== "connected" || initialPublication.current || isMediaStopped()) return;
    initialPublication.current = true;
    void (async () => {
      const errors: string[] = [];
      // Waiting-origin receivers start receive-only: the SDK room also uses audio={false}.
      // No startup microphone capture or publication occurs before their explicit Unmute.
      if (!initialMicrophoneMuted) try {
        if (!(await getRecordingPermissionsAsync()).granted) throw new Error("Microphone permission required.");
        if (!mounted.current || isMediaStopped() || room.state !== "connected" || AppState.currentState !== "active") return;
        await room.localParticipant.setMicrophoneEnabled(true);
        if (!room.localParticipant.isMicrophoneEnabled) errors.push("Microphone did not publish. Retry using Unmute mic.");
      } catch { errors.push("Microphone could not start. Check permission or device and retry."); }
      // A microphone failure must not masquerade as a published camera, or prevent
      // the separately authorized camera capture. Never start after disconnection.
      if (mode === "VIDEO" && mounted.current && room.state === "connected" &&
          appForeground.current && AppState.currentState === "active" && surfaceVisibleRef.current) {
        cameraWanted.current = true;
        try {
          await reconcileCamera();
        } catch {
          cameraWanted.current = false;
          errors.push("Camera could not start. Check permission or device and retry.");
        }
      }
      try {
        const outputs = await sdk.native.AudioSession.getAudioOutputs();
        const output = initialCallAudioOutput(Platform.OS,outputs,initialMicrophoneMuted && mode === "AUDIO");
        if (output && mounted.current && room.state === "connected") {
          await sdk.native.AudioSession.selectAudioOutput(output);
          if (mounted.current) setSpeakerEnabled(output === "speaker" || output === "force_speaker" || (Platform.OS === "ios" && output === "default" && initialMicrophoneMuted && mode === "AUDIO"));
        }
      } catch { /* Keep the native route when enumeration is unavailable. */ }
      if (mounted.current) { setCaptureError(errors.join(" ")); setCaptureReady(true); }
    })();
  }, [connection, mode, room, reconcileCamera, sdk, isMediaStopped, initialMicrophoneMuted]);
  useEffect(() => {
    if (connection === "connected" && mode === "VIDEO" && cameraForeground && cameraWanted.current) {
      void reconcileCamera().catch(() => { if (mounted.current) setCaptureError("Camera could not resume. Use the camera button to retry."); });
    }
  }, [connection, mode, cameraForeground, reconcileCamera]);
  useEffect(() => {
    const failed = () => setSubscriptionError(true);
    const recovered = () => setSubscriptionError(false);
    room.on(sdk.client.RoomEvent.TrackSubscriptionFailed, failed);
    room.on(sdk.client.RoomEvent.TrackSubscribed, recovered);
    return () => { room.off(sdk.client.RoomEvent.TrackSubscriptionFailed, failed); room.off(sdk.client.RoomEvent.TrackSubscribed, recovered); };
  }, [room, sdk]);
  useEffect(() => {
    if (!diagnostics || connection !== "connected") return;
    let alive = true;
    let pending = false;
    let samples = 0;
    const sample = async () => {
      if (!alive || pending || samples >= 24) return;
      pending = true;
      try {
        const entries = [
          ...Array.from(room.localParticipant.trackPublications.values()).map(publication => ({ direction: "outbound" as const, publication })),
          ...Array.from(room.remoteParticipants.values()).flatMap(participant => Array.from(participant.trackPublications.values()).map(publication => ({ direction: "inbound" as const, publication }))),
        ];
        const results = await Promise.all(entries.map(async ({ direction, publication }) => {
          const kind = publication.kind;
          if (kind !== "audio" && kind !== "video") return null;
          const report = await publication.track?.getRTCStatsReport().catch(() => undefined);
          return { direction, kind, hasTrack: Boolean(publication.track), muted: publication.isMuted, counters: summarizeRtpStats(report, direction, kind) };
        }));
        if (alive) {
          samples += 1;
          // A fixed private-QA allowlist; never log raw RTC reports, identifiers,
          // SDP, tokens, addresses, audio/video payloads, participant or call IDs.
          console.info("[UOkay RTC QA]", JSON.stringify({ platform: Platform.OS, sample: samples, tracks: results.filter(Boolean) }));
        }
      } finally { pending = false; }
    };
    void sample().catch(() => undefined);
    const timer = setInterval(() => void sample().catch(() => undefined), 2500);
    return () => { alive = false; clearInterval(timer); };
  }, [connection, diagnostics, room]);
  const toggle = useCallback(async (kind: "audio" | "video") => {
    if (!mounted.current || isMediaStopped() || !captureReady || controlLock.current || room.state !== "connected" || (kind === "video" && mode !== "VIDEO")) return;
    controlLock.current = true;
    setControlBusy(true);
    try {
      if (kind === "audio") {
        const enabling = !room.localParticipant.isMicrophoneEnabled;
        if (enabling && !(await getRecordingPermissionsAsync()).granted) throw new Error("Microphone permission required.");
        if (enabling && (!mounted.current || isMediaStopped() || room.state !== "connected" || AppState.currentState !== "active")) return;
        await room.localParticipant.setMicrophoneEnabled(enabling);
        if (enabling && (!mounted.current || isMediaStopped() || room.state !== "connected" || AppState.currentState !== "active")) {
          await room.localParticipant.setMicrophoneEnabled(false); return;
        }
      }
      else {
        if (!surfaceVisibleRef.current || !appForeground.current || AppState.currentState !== "active") return;
        cameraWanted.current = !room.localParticipant.isCameraEnabled;
        try { await reconcileCamera(); }
        catch (error) { cameraWanted.current = false; throw error; }
      }
      if (mounted.current) setCaptureError("");
    } catch { if (mounted.current) setCaptureError(kind === "audio" ? "Microphone could not change. Check permission or device and retry." : "Camera could not change. Check permission or device and retry."); }
    finally { controlLock.current = false; if (mounted.current) setControlBusy(false); }
  }, [captureReady, mode, room, reconcileCamera, isMediaStopped]);
  const toggleSpeaker = useCallback(async () => {
    if (!mounted.current || isMediaStopped() || !captureReady || room.state !== "connected" || controlLock.current) return;
    controlLock.current = true;
    setControlBusy(true);
    try {
      const outputs = await sdk.native.AudioSession.getAudioOutputs();
      const output = callAudioOutput(Platform.OS, outputs, !speakerEnabled);
      if (!output || !mounted.current || room.state !== "connected") throw new Error("Audio route unavailable");
      if (Platform.OS === "ios" && speakerEnabled && initialMicrophoneMuted && mode === "AUDIO") {
        await sdk.native.AudioSession.configureAudio({ios:{defaultOutput:"earpiece"}});
      }
      if (!mounted.current || isMediaStopped() || room.state !== "connected") return;
      await sdk.native.AudioSession.selectAudioOutput(output);
      if (mounted.current) { setSpeakerEnabled(!speakerEnabled); setCaptureError(""); }
    } catch { if (mounted.current) setCaptureError("Could not change the audio output. Try again."); }
    finally { controlLock.current = false; if (mounted.current) setControlBusy(false); }
  }, [captureReady, room, sdk, speakerEnabled, isMediaStopped, initialMicrophoneMuted, mode]);
  const remoteCamera = cameraTracks.filter(sdk.native.isTrackReference).find(track => !track.participant.isLocal && track.publication.isSubscribed && track.publication.track && !track.publication.isMuted);
  const localCamera = cameraTracks.filter(sdk.native.isTrackReference).find(track => track.participant.isLocal && track.publication.track && !track.publication.isMuted);
  // The room's authenticated remote participant and actually decoded camera
  // frames are the inputs, not an untrusted "face present" payload from a peer.
  // Display-only opt-in gate: negotiated media transport is unchanged.
  const faceGate = useVideoFaceRenderGate({
    callId,
    eligible: surfaceVisible && mode === "VIDEO" && cameraForeground && !controlBusy && !isMediaStopped() && connection === "connected" &&
      room.remoteParticipants.size === 1 && isCameraEnabled && Boolean(localCamera && remoteCamera),
    local: localCamera?.publication.track?.mediaStreamTrack,
    remote: remoteCamera?.publication.track?.mediaStreamTrack,
    remoteParticipantSid: remoteCamera?.participant.sid ?? null,
  });
  const VideoTrack = sdk.native.VideoTrack;
  const controlsDisabled = !captureReady || controlBusy || connection !== "connected";
  useEffect(() => {
    let alive = true;
    if (mode !== "VIDEO" || !isCameraEnabled || !cameraForeground) { setCameraInputCount(0); return; }
    void navigator.mediaDevices.enumerateDevices().then(devices => { if (alive) setCameraInputCount(countCameraInputs(devices)); }).catch(() => {});
    return () => { alive = false; };
  }, [mode, isCameraEnabled, cameraForeground]);
  const currentVideoTrack = localCamera?.publication.track?.mediaStreamTrack;
  const cameraFlipAvailable = Boolean(mode === "VIDEO" && cameraForeground && isCameraEnabled && cameraInputCount > 1 && currentCameraFacing(currentVideoTrack));
  const flipCamera = useCallback(async () => {
    if (!mounted.current || !captureReady || controlLock.current || !cameraFlipAvailable) return;
    const requestedEpoch = cameraForegroundEpoch.current;
    const allowed = () => cameraForegroundEpoch.current === requestedEpoch && mounted.current && !isMediaStopped() && appForeground.current && AppState.currentState === "active" &&
      surfaceVisibleRef.current && cameraWanted.current && room.state === "connected" && room.localParticipant.isCameraEnabled;
    if (!allowed()) return;
    controlLock.current = true; setControlBusy(true);
    const pending = cameraQueue.current.catch(() => undefined).then(async () => {
      // Read the active publication again inside the serialized camera queue.
      const publication = room.localParticipant.getTrackPublication(sdk.client.Track.Source.Camera);
      const track = publication?.track?.mediaStreamTrack;
      const confirmed = await flipPublishedCamera(track, allowed, async () => {
        if (!room.localParticipant.isCameraEnabled) return;
        try {
          await room.localParticipant.setCameraEnabled(false);
          if (room.localParticipant.isCameraEnabled) throw new Error("Camera did not pause");
        } catch { if (mounted.current) onUnsafeCamera("Could not safely pause the camera. Please reconnect."); }
      });
      if (confirmed && allowed()) { setCameraFacing(confirmed); setCaptureError(""); }
    });
    cameraQueue.current = pending.catch(() => undefined);
    try { await pending; } catch { if (mounted.current && allowed()) setCaptureError("Could not confirm camera switch. Try again."); }
    finally { controlLock.current = false; if (mounted.current) setControlBusy(false); }
  }, [captureReady, cameraFlipAvailable, room, sdk, isMediaStopped, onUnsafeCamera]);
  // Only the authoritative local SDK state and actions are lifted into the
  // safe-area footer; the room stays mounted in its existing media surface.
  useEffect(() => registerControls(callId, {
    disabled: controlsDisabled, mediaConnected: connection === "connected" && captureReady && !isMediaStopped(), microphoneEnabled: isMicrophoneEnabled, cameraEnabled: isCameraEnabled, speakerEnabled,
    toggleMicrophone: () => void toggle("audio"), toggleCamera: () => void toggle("video"), toggleSpeaker: () => void toggleSpeaker(), cameraFlipAvailable, flipCamera: () => void flipCamera(),
  }), [callId, controlsDisabled, connection, captureReady, isMediaStopped, isCameraEnabled, isMicrophoneEnabled, registerControls, toggle, toggleSpeaker, speakerEnabled, cameraFlipAvailable, flipCamera]);

  return <View style={[s.container, mode === "VIDEO" && s.videoContainer]}>
    <Text accessibilityRole="text" accessibilityLiveRegion="polite" style={s.voiceLabel}>{mediaStatus}</Text>
    {backgroundNotice ? <Text accessibilityRole="alert" style={s.caption}>{backgroundNotice}</Text> : null}
    {connection === "connected" && captureReady ? <Pressable testID="call-background-audio-toggle" accessibilityRole="button" accessibilityState={{selected:backgroundOptIn,busy:backgroundBusy,disabled:backgroundBusy}} disabled={backgroundBusy} onPress={()=>{setBackgroundNotice("");setBackgroundOptIn(!backgroundOptIn);}} style={s.backgroundChoice}><Text style={s.backgroundChoiceText}>{backgroundOptIn ? "Turn off background audio" : "Allow audio while UOkay is minimized"}</Text></Pressable> : null}
    {subscriptionError ? <Text accessibilityRole="alert" style={s.error}>Could not subscribe to a remote media track. Check your connection.</Text> : null}
    {captureError ? <Text accessibilityRole="alert" style={s.error}>{captureError}</Text> : null}
    {mode === "VIDEO" && cameraForeground && captureReady && !isCameraEnabled ? <Text style={s.caption}>Your camera is not publishing.</Text> : null}
    {mode === "VIDEO" && cameraForeground && surfaceVisible ? <View testID="call-remote-video-surface" style={s.videoSurface}>
      {remoteCamera && faceGate.open ? <VideoTrack key={remoteCamera.publication.trackSid} trackRef={remoteCamera} objectFit="cover" zOrder={0} style={s.remoteVideo} /> : <View style={s.videoWaiting}><Text style={s.videoWaitingText}>{faceGate.enabled ? "Show both faces to see video. Audio continues." : "Waiting for the other person's camera."}</Text></View>}
      {localCamera && !controlBusy ? <VideoTrack key={localCamera.publication.trackSid} trackRef={localCamera} objectFit="cover" mirror={cameraFacing === "user"} zOrder={1} style={s.localPreview} /> : null}
    </View> : null}

  </View>;
}

const s = StyleSheet.create({ container: { width: "100%", alignItems: "center", gap: 12 }, videoContainer: { flexGrow: 1 }, videoSurface: { width: "100%", flexGrow: 1, minHeight: 260, alignSelf: "stretch", overflow: "hidden", borderRadius: 20, backgroundColor: colors.textPrimary }, remoteVideo: { flex: 1, width: "100%" }, localPreview: { position: "absolute", top: 12, right: 12, width: "26%", maxWidth: 125, height: "28%", maxHeight: 170, minHeight: 92, borderRadius: 14, overflow: "hidden", borderWidth: 2, borderColor: colors.white }, videoWaiting: { flex: 1, minHeight: 260, alignItems: "center", justifyContent: "center", padding: 28 }, videoWaitingText: { color: colors.white, textAlign: "center", fontSize: 14, fontWeight: "700" }, voiceLabel: { color: colors.textSecondary, fontSize: 14, fontWeight: "700", paddingVertical: 8, textAlign: "center" }, caption: { color: colors.textMuted, fontSize: 11, textAlign: "center" }, backgroundChoice:{minHeight:40,justifyContent:"center",paddingHorizontal:12,borderRadius:20,backgroundColor:colors.lavenderSurface},backgroundChoiceText:{color:colors.textPrimary,fontSize:12,fontWeight:"700",textAlign:"center"}, error: { color: colors.error, textAlign: "center" }, failure: { width: "100%", alignItems: "center", gap: 12 }, retry: { borderRadius: 20, backgroundColor: colors.primary, paddingHorizontal: 18, paddingVertical: 11 }, retryText: { color: colors.surface, fontWeight: "700" }, message: { color: colors.textSecondary, fontSize: 13, lineHeight: 19, textAlign: "center", maxWidth: 360 } });
