import Constants from "expo-constants";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, AppState, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import type { AuthSession, CallMode } from "@uokay/contracts";
import { getCallMediaToken } from "./services/api";
import { callMediaStatusLabel } from "./call-media-status";
import { createLiveMediaCleanup } from "./live-media-cleanup";
import { colors } from "./theme";
import { rtcQaStatsEnabled, summarizeRtpStats } from "./rtc-qa-stats";

type LiveKitNative = typeof import("@livekit/react-native");
type LiveKitClient = typeof import("livekit-client");
type RegisterLocalStop = (stop: () => Promise<void>) => () => void;

export function LiveMediaCall({ session, callId, mode, registerLocalStop }: { session: AuthSession; callId: string; mode: CallMode; registerLocalStop: RegisterLocalStop }) {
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
  return <NativeRoom {...credentials} mode={mode} sdk={sdk} registerLocalStop={registerLocalStop} onRetry={() => {
    setCredentials(null);
    setError("");
    setCredentialAttempt(value => value + 1);
  }} />;
}

function NativeRoom({ serverUrl, participantToken, mode, sdk, onRetry, registerLocalStop }: { serverUrl: string; participantToken: string; mode: CallMode; sdk: { native: LiveKitNative; client: LiveKitClient }; onRetry: () => void; registerLocalStop: RegisterLocalStop }) {
  const room = useMemo(() => new sdk.client.Room({ adaptiveStream: { pixelDensity: "screen" } }), [sdk]);
  const [retrying, setRetrying] = useState(false);
  const [connectionError, setConnectionError] = useState("");
  const [audioReady, setAudioReady] = useState(false);
  const mediaLifecycle = useMemo(() => {
    let audioStart: Promise<unknown> | null = null;
    return {
      startAudio: () => {
        audioStart = Promise.resolve().then(async () => {
          await sdk.native.AudioSession.configureAudio({
            android: { audioTypeOptions: sdk.native.AndroidAudioTypePresets.communication, preferredOutputList: ["bluetooth", "headset", "speaker", "earpiece"] },
            ios: { defaultOutput: "speaker" },
          });
          await sdk.native.AudioSession.setDefaultRemoteAudioTrackVolume(1);
          await sdk.native.AudioSession.startAudioSession();
        });
        return audioStart;
      },
      cleanup: createLiveMediaCleanup(room, async () => {
        // If navigation/error happens during native session startup, wait for
        // startup to settle before stopping it so it cannot finish after cleanup.
        await audioStart?.catch(() => undefined);
        await sdk.native.AudioSession.stopAudioSession();
      }),
    };
  }, [room, sdk]);

  useEffect(() => registerLocalStop(mediaLifecycle.cleanup), [mediaLifecycle, registerLocalStop]);

  useEffect(() => {
    let active = true;
    const start = mediaLifecycle.startAudio();
    void start
      .then(() => { if (active) setAudioReady(true); })
      .catch(reason => { if (active) setConnectionError(reason instanceof Error ? reason.message : "Could not start the audio session."); });
    return () => {
      active = false;
      void mediaLifecycle.cleanup();
    };
  }, [sdk, room, mediaLifecycle]);

  const failMedia = useCallback((message: string) => {
    setAudioReady(false);
    setConnectionError(message);
    void mediaLifecycle.cleanup();
  }, [mediaLifecycle]);

  useEffect(() => {
    const subscription = AppState.addEventListener("change", state => {
      if (state === "background") {
        failMedia("Call media paused while UOkay is in the background. Return to the app and retry to reconnect.");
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
  return <LiveKitRoom room={room} serverUrl={serverUrl} token={participantToken} connect={audioReady} audio={false} video={false} connectOptions={{ autoSubscribe: true }} onError={error => failMedia(error.message)}>
    <NativeRoomControls mode={mode} room={room} sdk={sdk} diagnostics={rtcQaStatsEnabled(process.env.EXPO_PUBLIC_RTC_QA_STATS, serverUrl)} />
  </LiveKitRoom>;
}

function NativeRoomControls({ mode, room, sdk, diagnostics }: { mode: CallMode; room: InstanceType<LiveKitClient["Room"]>; sdk: { native: LiveKitNative; client: LiveKitClient }; diagnostics: boolean }) {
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
  const initialPublication = useRef(false);
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  useEffect(() => {
    if (connection !== "connected" || initialPublication.current) return;
    initialPublication.current = true;
    void (async () => {
      const errors: string[] = [];
      try {
        await room.localParticipant.setMicrophoneEnabled(true);
        if (!room.localParticipant.isMicrophoneEnabled) errors.push("Microphone did not publish. Retry using Unmute mic.");
      } catch { errors.push("Microphone could not start. Check permission or device and retry."); }
      // A microphone failure must not masquerade as a published camera, or prevent
      // the separately authorized camera capture. Never start after disconnection.
      if (mode === "VIDEO" && mounted.current && room.state === "connected") {
        try {
          const devices = await navigator.mediaDevices.enumerateDevices();
          if (!devices.some(device => device.kind === "videoinput")) {
            errors.push("No camera input is available on this device.");
            if (mounted.current) { setCaptureError(errors.join(" ")); setCaptureReady(true); }
            return;
          }
          if (!mounted.current || room.state !== "connected") return;
          await room.localParticipant.setCameraEnabled(true);
          if (!room.localParticipant.isCameraEnabled) errors.push("Camera did not publish. Check the device or retry.");
        } catch { errors.push("Camera could not start. Check permission or device and retry."); }
      }
      if (mounted.current) { setCaptureError(errors.join(" ")); setCaptureReady(true); }
    })();
  }, [connection, mode, room]);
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
  const toggle = async (kind: "audio" | "video") => {
    if (!captureReady || controlBusy || room.state !== "connected") return;
    setControlBusy(true);
    try {
      if (kind === "audio") await room.localParticipant.setMicrophoneEnabled(!room.localParticipant.isMicrophoneEnabled);
      else {
        if (!room.localParticipant.isCameraEnabled) {
          const devices = await navigator.mediaDevices.enumerateDevices();
          if (!devices.some(device => device.kind === "videoinput") || !mounted.current || room.state !== "connected") throw new Error("Camera unavailable");
        }
        await room.localParticipant.setCameraEnabled(!room.localParticipant.isCameraEnabled);
      }
      if (mounted.current) setCaptureError("");
    } catch { if (mounted.current) setCaptureError(kind === "audio" ? "Microphone could not change. Check permission or device and retry." : "Camera could not change. Check permission or device and retry."); }
    finally { if (mounted.current) setControlBusy(false); }
  };
  const VideoTrack = sdk.native.VideoTrack;
  const controlsDisabled = !captureReady || controlBusy || connection !== "connected";

  return <View style={s.container}>
    <Text accessibilityRole="text" accessibilityLiveRegion="polite" style={s.voiceLabel}>{mediaStatus}</Text>
    {subscriptionError ? <Text accessibilityRole="alert" style={s.error}>Could not subscribe to a remote media track. Check your connection.</Text> : null}
    {captureError ? <Text accessibilityRole="alert" style={s.error}>{captureError}</Text> : null}
    {mode === "VIDEO" && captureReady && !isCameraEnabled ? <Text style={s.caption}>Your camera is not publishing.</Text> : null}
    {mode === "VIDEO" ? <View style={s.videoGrid}>{cameraTracks.filter(sdk.native.isTrackReference).filter(track => track.publication.track && !track.publication.isMuted).map(track => <VideoTrack key={`${track.participant.identity}:${track.publication.trackSid}`} trackRef={track} style={s.video} />)}</View> : null}
    <View style={s.controls}>
      <Pressable accessibilityRole="button" disabled={controlsDisabled} accessibilityState={{ disabled: controlsDisabled }} onPress={() => void toggle("audio")} style={s.control}><Text style={s.controlText}>{isMicrophoneEnabled ? "Mute mic" : "Unmute mic"}</Text></Pressable>
      {mode === "VIDEO" ? <Pressable accessibilityRole="button" disabled={controlsDisabled} accessibilityState={{ disabled: controlsDisabled }} onPress={() => void toggle("video")} style={s.control}><Text style={s.controlText}>{isCameraEnabled ? "Turn camera off" : "Turn camera on"}</Text></Pressable> : null}
    </View>
    <Text style={s.caption}>Track status does not verify that the other person can hear or see you.</Text>
  </View>;
}

const s = StyleSheet.create({ container: { width: "100%", alignItems: "center", gap: 12 }, videoGrid: { width: "100%", minHeight: 230, flexDirection: "row", flexWrap: "wrap", gap: 8 }, video: { minWidth: 145, height: 230, flexGrow: 1, borderRadius: 18, overflow: "hidden" }, voiceLabel: { color: colors.textSecondary, fontSize: 16, fontWeight: "700", padding: 36 }, controls: { flexDirection: "row", justifyContent: "center", gap: 10 }, control: { borderRadius: 22, backgroundColor: colors.background, paddingHorizontal: 16, paddingVertical: 10 }, controlText: { color: colors.primaryPressed, fontWeight: "700" }, caption: { color: colors.textMuted, fontSize: 11, textAlign: "center" }, error: { color: colors.error, textAlign: "center" }, failure: { width: "100%", alignItems: "center", gap: 12 }, retry: { borderRadius: 20, backgroundColor: colors.primary, paddingHorizontal: 18, paddingVertical: 11 }, retryText: { color: colors.surface, fontWeight: "700" }, message: { color: colors.textSecondary, fontSize: 13, lineHeight: 19, textAlign: "center", maxWidth: 360 } });
