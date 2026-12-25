import Constants from "expo-constants";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, AppState, StyleSheet, View } from "react-native";
import { LocalizedPressable as Pressable, LocalizedText as Text } from "./localization";
import type { AuthSession, CallMode } from "@uokay/contracts";
import { ApiRequestError, getLiveRoomMediaToken } from "./services/api";
import { createLiveMediaCleanup } from "./live-media-cleanup";
import { colors } from "./theme";

type LiveKitNative = typeof import("@livekit/react-native");
type LiveKitClient = typeof import("livekit-client");
type Credentials = { serverUrl: string; participantToken: string; canPublishAudio: boolean; canPublishVideo: boolean; isCreatorHost: boolean };
type Sdk = { native: LiveKitNative; client: LiveKitClient };

/** Native LiveKit room media. Creator hosts may publish video; other participants only subscribe. */
export function LiveMediaRoom({ session, roomId, initialMode = "AUDIO" }: { session: AuthSession; roomId: string; initialMode?: CallMode }) {
  const [credentials, setCredentials] = useState<Credentials | null>(null);
  const [sdk, setSdk] = useState<Sdk | null>(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const isExpoGo = Constants.appOwnership === "expo";

  const retry = () => { setError(""); setCredentials(null); setSdk(null); setAttempt(value => value + 1); };

  useEffect(() => {
    if (isExpoGo) return;
    let active = true;
    void Promise.all([import("@livekit/react-native"), import("livekit-client")])
      .then(([native, client]) => { native.registerGlobals(); if (active) setSdk({ native, client }); })
      .catch(() => { if (active) setError("Live creator audio and video need the UOkay development build. Expo Go does not include the native media module."); });
    return () => { active = false; };
  }, [isExpoGo, attempt]);

  useEffect(() => {
    if (isExpoGo) return;
    let active = true;
    void getLiveRoomMediaToken(session, roomId)
      .then(value => { if (active) setCredentials(value); })
      .catch(reason => { if (active) setError(reason instanceof ApiRequestError && reason.code === "ROOM_MEDIA_UNAVAILABLE" ? "Live audio and video are unavailable for this room." : reason instanceof Error ? reason.message : "Could not connect to the live room."); });
    return () => { active = false; };
  }, [session, roomId, isExpoGo, attempt]);

  if (isExpoGo) return <Text style={styles.muted}>Live creator media needs the UOkay development build; Expo Go does not include the native media module.</Text>;
  if (error) return <View style={styles.message}><Text style={styles.error}>{error}</Text><Pressable accessibilityRole="button" onPress={retry} style={styles.retry}><Text style={styles.retryText}>Reconnect</Text></Pressable></View>;
  if (!sdk || !credentials) return <ActivityIndicator accessibilityLabel="Connecting to creator live" color={colors.primary} />;
  return <NativeRoom key={`${roomId}:${attempt}`} {...credentials} initialMode={initialMode} sdk={sdk} onRetry={retry} />;
}

function NativeRoom({ serverUrl, participantToken, canPublishAudio, canPublishVideo, isCreatorHost, initialMode, sdk, onRetry }: Credentials & { initialMode: CallMode; sdk: Sdk; onRetry: () => void }) {
  const room = useMemo(() => new sdk.client.Room(), [sdk]);
  const [audioReady, setAudioReady] = useState(false);
  const [error, setError] = useState("");
  const lifecycle = useMemo(() => {
    let audioStart: Promise<unknown> | null = null;
    return {
      start: () => { audioStart = Promise.resolve().then(() => sdk.native.AudioSession.startAudioSession()); return audioStart; },
      cleanup: createLiveMediaCleanup(room, async () => { await audioStart?.catch(() => undefined); await sdk.native.AudioSession.stopAudioSession(); }),
    };
  }, [room, sdk]);

  useEffect(() => {
    let active = true;
    void lifecycle.start().then(() => { if (active) setAudioReady(true); }).catch(reason => { if (active) setError(reason instanceof Error ? reason.message : "Could not start the room audio session."); });
    return () => { active = false; void lifecycle.cleanup(); };
  }, [lifecycle]);

  const fail = useCallback((message: string) => { setAudioReady(false); setError(message); void lifecycle.cleanup(); }, [lifecycle]);
  useEffect(() => {
    const subscription = AppState.addEventListener("change", state => {
      if (state === "background") fail("Live room media pauses in the background. Return to UOkay and reconnect.");
    });
    return () => subscription.remove();
  }, [fail]);

  if (error) return <View style={styles.message}><Text style={styles.error}>{error}</Text><Pressable accessibilityRole="button" onPress={onRetry} style={styles.retry}><Text style={styles.retryText}>Reconnect</Text></Pressable></View>;
  const LiveKitRoom = sdk.native.LiveKitRoom;
  return <LiveKitRoom room={room} serverUrl={serverUrl} token={participantToken} connect={audioReady} audio={audioReady && isCreatorHost && canPublishAudio} video={audioReady && isCreatorHost && canPublishVideo && initialMode === "VIDEO"} options={{ adaptiveStream: { pixelDensity: "screen" } }} onError={reason => fail(reason.message)}>
    <NativeRoomControls room={room} sdk={sdk} canPublishAudio={canPublishAudio} canPublishVideo={canPublishVideo} isCreatorHost={isCreatorHost} initialMode={initialMode} />
  </LiveKitRoom>;
}

function NativeRoomControls({ room, sdk, canPublishAudio, canPublishVideo, isCreatorHost, initialMode }: { room: InstanceType<LiveKitClient["Room"]>; sdk: Sdk; canPublishAudio: boolean; canPublishVideo: boolean; isCreatorHost: boolean; initialMode: CallMode }) {
  const tracks = sdk.native.useTracks([sdk.client.Track.Source.Camera]);
  const [micEnabled, setMicEnabled] = useState(isCreatorHost && canPublishAudio);
  const [cameraEnabled, setCameraEnabled] = useState(isCreatorHost && canPublishVideo && initialMode === "VIDEO");
  const VideoTrack = sdk.native.VideoTrack;
  const cameraTracks = tracks.filter(sdk.native.isTrackReference);

  async function toggleMicrophone() {
    try {
      const next = !room.localParticipant.isMicrophoneEnabled;
      await room.localParticipant.setMicrophoneEnabled(next);
      setMicEnabled(next);
    } catch (cause) { setMicEnabled(false); }
  }

  async function toggleCamera() {
    try {
      const next = !room.localParticipant.isCameraEnabled;
      await room.localParticipant.setCameraEnabled(next);
      setCameraEnabled(next);
    } catch { setCameraEnabled(false); }
  }

  return <View style={styles.roomControl}>
    {cameraTracks.length ? <View style={styles.videoGrid}>{cameraTracks.map(track => <VideoTrack key={`${track.participant.identity}:${track.publication.trackSid}`} trackRef={track} style={styles.video} />)}</View> : <View style={styles.audioStage}><Text style={styles.audioIcon}>{isCreatorHost ? "◉" : "♫"}</Text><Text style={styles.status}>{isCreatorHost ? "Your live audio is connected" : "Live audio connected"}</Text></View>}
    <View style={styles.controls}>
      {canPublishAudio ? <Pressable accessibilityRole="button" onPress={() => void toggleMicrophone()} style={[styles.control, micEnabled && styles.controlActive]}><Text style={styles.controlText}>{micEnabled ? "Mute microphone" : "Enable microphone"}</Text></Pressable> : <Text style={styles.muted}>Listening live · your microphone is off.</Text>}
      {canPublishVideo && initialMode === "VIDEO" ? <Pressable accessibilityRole="button" onPress={() => void toggleCamera()} style={[styles.control, cameraEnabled && styles.controlActive]}><Text style={styles.controlText}>{cameraEnabled ? "Turn camera off" : "Turn camera on"}</Text></Pressable> : null}
    </View>
    <Text style={styles.disclosure}>{isCreatorHost ? "Local LiveKit creator broadcast · joined viewers can hear and see published media · no recording" : "Local LiveKit stream · joined members receive only the media the host publishes · no recording"}</Text>
  </View>;
}

const styles = StyleSheet.create({
  roomControl: { width: "100%", alignItems: "center", gap: 10, padding: 14, borderRadius: 16, backgroundColor: colors.lavenderSurface },
  videoGrid: { width: "100%", minHeight: 240, flexDirection: "row", flexWrap: "wrap", gap: 8 },
  video: { minWidth: 145, height: 240, flexGrow: 1, borderRadius: 16, overflow: "hidden" },
  audioStage: { minHeight: 150, alignItems: "center", justifyContent: "center", gap: 8 },
  audioIcon: { color: colors.primary, fontSize: 34 },
  status: { color: colors.textPrimary, fontSize: 14, fontWeight: "800" },
  controls: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "center", gap: 8 },
  control: { minHeight: 42, justifyContent: "center", paddingHorizontal: 15, borderRadius: 22, backgroundColor: colors.white },
  controlActive: { backgroundColor: colors.primaryButton },
  controlText: { color: colors.textPrimary, fontSize: 12, fontWeight: "800" },
  muted: { color: colors.textSecondary, fontSize: 12, lineHeight: 17, textAlign: "center" },
  disclosure: { color: colors.textMuted, fontSize: 10, textAlign: "center" },
  message: { width: "100%", alignItems: "center", gap: 10 },
  error: { color: colors.error, fontSize: 12, textAlign: "center" },
  retry: { minHeight: 40, justifyContent: "center", paddingHorizontal: 15, borderRadius: 20, backgroundColor: colors.pinkSurface },
  retryText: { color: colors.primaryButton, fontSize: 12, fontWeight: "800" },
});
