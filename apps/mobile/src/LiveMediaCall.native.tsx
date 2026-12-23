import Constants from "expo-constants";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, AppState, Pressable, StyleSheet, Text, View } from "react-native";
import type { AuthSession, CallMode } from "@uokay/contracts";
import { getCallMediaToken } from "./services/api";
import { callMediaStatusLabel } from "./call-media-status";
import { createLiveMediaCleanup } from "./live-media-cleanup";
import { colors } from "./theme";

type LiveKitNative = typeof import("@livekit/react-native");
type LiveKitClient = typeof import("livekit-client");
type RegisterLocalStop = (stop: () => Promise<void>) => () => void;

export function LiveMediaCall({ session, callId, mode, registerLocalStop }: { session: AuthSession; callId: string; mode: CallMode; registerLocalStop: RegisterLocalStop }) {
  const [credentials, setCredentials] = useState<{ serverUrl: string; participantToken: string } | null>(null);
  const [sdk, setSdk] = useState<{ native: LiveKitNative; client: LiveKitClient } | null>(null);
  const [error, setError] = useState("");
  const [credentialAttempt, setCredentialAttempt] = useState(0);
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
    void getCallMediaToken(session, callId)
      .then(value => { if (active) setCredentials(value); })
      .catch(value => { if (active) setError(value instanceof Error ? value.message : "Could not connect to the call."); });
    return () => { active = false; };
  }, [session, callId, isExpoGo, credentialAttempt]);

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
  const room = useMemo(() => new sdk.client.Room(), [sdk]);
  const [retrying, setRetrying] = useState(false);
  const [connectionError, setConnectionError] = useState("");
  const [audioReady, setAudioReady] = useState(false);
  const mediaLifecycle = useMemo(() => {
    let audioStart: Promise<unknown> | null = null;
    return {
      startAudio: () => {
        audioStart = Promise.resolve().then(() => sdk.native.AudioSession.startAudioSession());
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
  return <LiveKitRoom room={room} serverUrl={serverUrl} token={participantToken} connect={audioReady} audio={audioReady} video={audioReady && mode === "VIDEO"} options={{ adaptiveStream: { pixelDensity: "screen" } }} onError={error => failMedia(error.message)} onMediaDeviceFailure={failure => failMedia(mediaDeviceFailureMessage(failure, mode))}>
    <NativeRoomControls mode={mode} room={room} sdk={sdk} />
  </LiveKitRoom>;
}

function mediaDeviceFailureMessage(failure: string | undefined, mode: CallMode): string {
  const device = mode === "AUDIO" ? "microphone" : "microphone or camera";
  if (failure === "PermissionDenied") return `UOkay cannot access your ${device}. Allow access in your device settings, then retry.`;
  if (failure === "NotFound") return `No available ${device} was found. Check your device and retry.`;
  if (failure === "DeviceInUse") return `Your ${device} is being used by another app. Close it and retry.`;
  return `UOkay could not access your ${device}. Check its permissions and try again.`;
}

function NativeRoomControls({ mode, room, sdk }: { mode: CallMode; room: InstanceType<LiveKitClient["Room"]>; sdk: { native: LiveKitNative; client: LiveKitClient } }) {
  const connection = sdk.native.useConnectionState();
  const cameraTracks = sdk.native.useTracks(mode === "VIDEO" ? [sdk.client.Track.Source.Camera] : []);
  const tracks = sdk.native.useTracks(mode === "VIDEO" ? [sdk.client.Track.Source.Camera, sdk.client.Track.Source.Microphone] : [sdk.client.Track.Source.Microphone], { onlySubscribed: true });
  const subscribedRemoteTracks = tracks.filter(sdk.native.isTrackReference)
    .filter(track => !track.participant.isLocal && track.publication.isSubscribed);
  const remoteAudioSubscribed = subscribedRemoteTracks.some(track => track.source === sdk.client.Track.Source.Microphone);
  const remoteVideoSubscribed = subscribedRemoteTracks.some(track => track.source === sdk.client.Track.Source.Camera);
  const mediaStatus = callMediaStatusLabel(connection, mode, remoteAudioSubscribed, remoteVideoSubscribed);
  const [microphoneEnabled, setMicrophoneEnabled] = useState(true);
  const [cameraEnabled, setCameraEnabled] = useState(mode === "VIDEO");
  const VideoTrack = sdk.native.VideoTrack;

  return <View style={s.container}>
    <Text accessibilityRole="text" accessibilityLiveRegion="polite" style={s.voiceLabel}>{mediaStatus}</Text>
    {mode === "VIDEO" ? <View style={s.videoGrid}>{cameraTracks.filter(sdk.native.isTrackReference).map(track => <VideoTrack key={`${track.participant.identity}:${track.publication.trackSid}`} trackRef={track} style={s.video} />)}</View> : null}
    <View style={s.controls}>
      <Pressable accessibilityRole="button" onPress={() => { const next = !room.localParticipant.isMicrophoneEnabled; void room.localParticipant.setMicrophoneEnabled(next).then(() => setMicrophoneEnabled(next)); }} style={s.control}><Text style={s.controlText}>{microphoneEnabled ? "Mute mic" : "Unmute mic"}</Text></Pressable>
      {mode === "VIDEO" ? <Pressable accessibilityRole="button" onPress={() => { const next = !room.localParticipant.isCameraEnabled; void room.localParticipant.setCameraEnabled(next).then(() => setCameraEnabled(next)); }} style={s.control}><Text style={s.controlText}>{cameraEnabled ? "Turn camera off" : "Turn camera on"}</Text></Pressable> : null}
    </View>
    <Text style={s.caption}>Audio and video are available when media connects.</Text>
  </View>;
}

const s = StyleSheet.create({ container: { width: "100%", alignItems: "center", gap: 12 }, videoGrid: { width: "100%", minHeight: 230, flexDirection: "row", flexWrap: "wrap", gap: 8 }, video: { minWidth: 145, height: 230, flexGrow: 1, borderRadius: 18, overflow: "hidden" }, voiceLabel: { color: colors.textSecondary, fontSize: 16, fontWeight: "700", padding: 36 }, controls: { flexDirection: "row", justifyContent: "center", gap: 10 }, control: { borderRadius: 22, backgroundColor: colors.background, paddingHorizontal: 16, paddingVertical: 10 }, controlText: { color: colors.primaryPressed, fontWeight: "700" }, caption: { color: colors.textMuted, fontSize: 11, textAlign: "center" }, error: { color: colors.error, textAlign: "center" }, failure: { width: "100%", alignItems: "center", gap: 12 }, retry: { borderRadius: 20, backgroundColor: colors.primary, paddingHorizontal: 18, paddingVertical: 11 }, retryText: { color: colors.surface, fontWeight: "700" }, message: { color: colors.textSecondary, fontSize: 13, lineHeight: 19, textAlign: "center", maxWidth: 360 } });
