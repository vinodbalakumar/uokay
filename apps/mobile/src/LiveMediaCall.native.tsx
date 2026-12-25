import Constants from "expo-constants";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, AppState, Modal, Platform, StyleSheet, View } from "react-native";
import { LocalizedPressable as Pressable, LocalizedText as Text } from "./localization";
import type { AuthSession, CallMode } from "@uokay/contracts";
import { getCallMediaToken } from "./services/api";
import { callMediaStatusLabel } from "./call-media-status";
import { createLiveMediaCleanup } from "./live-media-cleanup";
import { colors, sizes } from "./theme";
import { rtcQaStatsEnabled, summarizeRtpStats } from "./rtc-qa-stats";

type LiveKitNative = typeof import("@livekit/react-native");
type LiveKitClient = typeof import("livekit-client");
type RegisterLocalStop = (stop: () => Promise<void>) => () => void;
export type CallFooterMediaControls = {
  disabled: boolean;
  microphoneEnabled: boolean;
  cameraEnabled: boolean;
  toggleMicrophone: () => void;
  toggleCamera: () => void;
  chooseAudioOutput: () => void;
};
type RegisterCallControls = (callId: string, controls: CallFooterMediaControls) => () => void;

export function LiveMediaCall({ session, callId, mode, registerLocalStop, registerControls }: { session: AuthSession; callId: string; mode: CallMode; registerLocalStop: RegisterLocalStop; registerControls: RegisterCallControls }) {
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
  return <NativeRoom {...credentials} callId={callId} mode={mode} sdk={sdk} registerLocalStop={registerLocalStop} registerControls={registerControls} onRetry={() => {
    setCredentials(null);
    setError("");
    setCredentialAttempt(value => value + 1);
  }} />;
}

function NativeRoom({ serverUrl, participantToken, callId, mode, sdk, onRetry, registerLocalStop, registerControls }: { serverUrl: string; participantToken: string; callId: string; mode: CallMode; sdk: { native: LiveKitNative; client: LiveKitClient }; onRetry: () => void; registerLocalStop: RegisterLocalStop; registerControls: RegisterCallControls }) {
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
    <NativeRoomControls callId={callId} mode={mode} room={room} sdk={sdk} registerControls={registerControls} diagnostics={rtcQaStatsEnabled(process.env.EXPO_PUBLIC_RTC_QA_STATS, serverUrl)} />
  </LiveKitRoom>;
}

function NativeRoomControls({ callId, mode, room, sdk, diagnostics, registerControls }: { callId: string; mode: CallMode; room: InstanceType<LiveKitClient["Room"]>; sdk: { native: LiveKitNative; client: LiveKitClient }; diagnostics: boolean; registerControls: RegisterCallControls }) {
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
  const [audioOutputs, setAudioOutputs] = useState<string[] | null>(null);
  const controlLock = useRef(false);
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
  const toggle = useCallback(async (kind: "audio" | "video") => {
    if (!mounted.current || !captureReady || controlLock.current || room.state !== "connected" || (kind === "video" && mode !== "VIDEO")) return;
    controlLock.current = true;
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
    finally { controlLock.current = false; if (mounted.current) setControlBusy(false); }
  }, [captureReady, mode, room]);
  const audioOutputLabels: Record<string, string> = { speaker: "Speaker", earpiece: "Earpiece", bluetooth: "Bluetooth", headset: "Headset", default: "System default", force_speaker: "Speaker" };
  const chooseAudioOutput = useCallback(async () => {
    if (!mounted.current || room.state !== "connected") return;
    try {
      const outputs = await sdk.native.AudioSession.getAudioOutputs();
      if (mounted.current && room.state === "connected") setAudioOutputs(outputs.filter(output => ["speaker", "earpiece", "bluetooth", "headset", "default", "force_speaker"].includes(output)));
    } catch { if (mounted.current) setCaptureError("Audio output choices are unavailable."); }
  }, [room, sdk]);
  const selectAudioOutput = async (output: string) => {
    if (!mounted.current || room.state !== "connected" || controlLock.current || !audioOutputs?.includes(output)) return;
    controlLock.current = true;
    setAudioOutputs(null);
    try { await sdk.native.AudioSession.selectAudioOutput(output); }
    catch { if (mounted.current) setCaptureError("Could not change the audio output. Try again."); }
    finally { controlLock.current = false; }
  };
  const remoteCamera = cameraTracks.filter(sdk.native.isTrackReference).find(track => !track.participant.isLocal && track.publication.isSubscribed && track.publication.track && !track.publication.isMuted);
  const localCamera = cameraTracks.filter(sdk.native.isTrackReference).find(track => track.participant.isLocal && track.publication.track && !track.publication.isMuted);
  const VideoTrack = sdk.native.VideoTrack;
  const controlsDisabled = !captureReady || controlBusy || connection !== "connected";
  // Only the authoritative local SDK state and actions are lifted into the
  // safe-area footer; the room stays mounted in its existing media surface.
  useEffect(() => registerControls(callId, {
    disabled: controlsDisabled, microphoneEnabled: isMicrophoneEnabled, cameraEnabled: isCameraEnabled,
    toggleMicrophone: () => void toggle("audio"), toggleCamera: () => void toggle("video"), chooseAudioOutput: () => void chooseAudioOutput(),
  }), [callId, controlsDisabled, isCameraEnabled, isMicrophoneEnabled, registerControls, toggle, chooseAudioOutput]);

  return <View style={[s.container, mode === "VIDEO" && s.videoContainer]}>
    <Text accessibilityRole="text" accessibilityLiveRegion="polite" style={s.voiceLabel}>{mediaStatus}</Text>
    {subscriptionError ? <Text accessibilityRole="alert" style={s.error}>Could not subscribe to a remote media track. Check your connection.</Text> : null}
    {captureError ? <Text accessibilityRole="alert" style={s.error}>{captureError}</Text> : null}
    {mode === "VIDEO" && captureReady && !isCameraEnabled ? <Text style={s.caption}>Your camera is not publishing.</Text> : null}
    {mode === "VIDEO" ? <View testID="call-remote-video-surface" style={s.videoSurface}>
      {remoteCamera ? <VideoTrack key={remoteCamera.publication.trackSid} trackRef={remoteCamera} objectFit="cover" zOrder={0} style={s.remoteVideo} /> : <View style={s.videoWaiting}><Text style={s.videoWaitingText}>Waiting for the other person's camera.</Text></View>}
      {localCamera ? <VideoTrack key={localCamera.publication.trackSid} trackRef={localCamera} objectFit="cover" zOrder={1} style={s.localPreview} /> : null}
    </View> : null}
    <Modal visible={audioOutputs !== null} transparent animationType="fade" onRequestClose={() => setAudioOutputs(null)}>
      <View accessibilityViewIsModal style={s.outputOverlay}><View style={s.outputSheet}>
        <Text style={s.outputTitle}>Audio output</Text>
        {(audioOutputs ?? []).map(output => <Pressable key={output} accessibilityRole="button" onPress={() => void selectAudioOutput(output)} style={s.outputOption}><Text style={s.outputText}>{audioOutputLabels[output]}</Text></Pressable>)}
        {audioOutputs?.length === 0 ? <Text style={s.caption}>No alternate output available.</Text> : null}
        <Pressable accessibilityRole="button" onPress={() => setAudioOutputs(null)} style={s.outputOption}><Text style={s.outputText}>Cancel</Text></Pressable>
      </View></View>
    </Modal>
    <Text style={s.caption}>Track status does not verify that the other person can hear or see you.</Text>
  </View>;
}

const s = StyleSheet.create({ container: { width: "100%", alignItems: "center", gap: 12 }, videoContainer: { flexGrow: 1 }, videoSurface: { width: "100%", flexGrow: 1, minHeight: 260, alignSelf: "stretch", overflow: "hidden", borderRadius: 20, backgroundColor: colors.textPrimary }, remoteVideo: { flex: 1, width: "100%" }, localPreview: { position: "absolute", top: 12, right: 12, width: "26%", maxWidth: 125, height: "28%", maxHeight: 170, minHeight: 92, borderRadius: 14, overflow: "hidden", borderWidth: 2, borderColor: colors.white }, videoWaiting: { flex: 1, minHeight: 260, alignItems: "center", justifyContent: "center", padding: 28 }, videoWaitingText: { color: colors.white, textAlign: "center", fontSize: 14, fontWeight: "700" }, voiceLabel: { color: colors.textSecondary, fontSize: 14, fontWeight: "700", paddingVertical: 8, textAlign: "center" }, outputOverlay: { flex: 1, justifyContent: "center", alignItems: "center", backgroundColor: colors.scrim, padding: 22 }, outputSheet: { width: "100%", maxWidth: 380, borderRadius: 20, backgroundColor: colors.white, padding: 16, gap: 8 }, outputTitle: { fontSize: 18, color: colors.textPrimary, fontWeight: "800" }, outputOption: { minHeight: sizes.touchTarget, alignItems: "center", justifyContent: "center", borderRadius: 15, backgroundColor: colors.pinkSurface }, outputText: { fontSize: 14, color: colors.textPrimary, fontWeight: "700" }, caption: { color: colors.textMuted, fontSize: 11, textAlign: "center" }, error: { color: colors.error, textAlign: "center" }, failure: { width: "100%", alignItems: "center", gap: 12 }, retry: { borderRadius: 20, backgroundColor: colors.primary, paddingHorizontal: 18, paddingVertical: 11 }, retryText: { color: colors.surface, fontWeight: "700" }, message: { color: colors.textSecondary, fontSize: 13, lineHeight: 19, textAlign: "center", maxWidth: 360 } });
