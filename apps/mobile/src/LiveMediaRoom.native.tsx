import Constants from "expo-constants";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, AppState, StyleSheet, View } from "react-native";
import { LocalizedPressable as Pressable, LocalizedText as Text } from "./localization";
import type { AuthSession, CallMode } from "@uokay/contracts";
import { ApiRequestError, getLiveRoomMediaToken } from "./services/api";
import { createLiveMediaCleanup } from "./live-media-cleanup";
import { startRoomListenerBackgroundAudio, stopRoomListenerBackgroundAudio, subscribeRoomListenerBackgroundAudioStopped } from "./call-background-audio";
import { colors } from "./theme";

type LiveKitNative = typeof import("@livekit/react-native");
type LiveKitClient = typeof import("livekit-client");
type Credentials = { serverUrl: string; participantToken: string; canPublishAudio: boolean; canPublishVideo: boolean; isCreatorHost: boolean };
type Sdk = { native: LiveKitNative; client: LiveKitClient };

/** Native LiveKit room media. Creator hosts may publish video; other participants only subscribe. */
export function LiveMediaRoom({ session, roomId, initialMode = "AUDIO", moderatedAudio = false, allowBackgroundListening = false }: { session: AuthSession; roomId: string; initialMode?: CallMode; moderatedAudio?: boolean; allowBackgroundListening?: boolean }) {
  const [credentials, setCredentials] = useState<Credentials | null>(null);
  const [sdk, setSdk] = useState<Sdk | null>(null);
  const [error, setError] = useState("");
  const [backgroundListeningOptIn, setBackgroundListeningOptInState] = useState(false);
  const [backgroundListeningContext, setBackgroundListeningContext] = useState<string | null>(null);
  const [backgroundStatus, setBackgroundStatus] = useState("Background listening is off until you enable it.");
  const [attempt, setAttempt] = useState(0);
  const contextKey = `${session.user.id}:${roomId}`;
  const backgroundListeningEnabled = backgroundListeningOptIn && backgroundListeningContext === contextKey;
  const setBackgroundListeningOptIn = useCallback((enabled: boolean) => {
    setBackgroundListeningContext(enabled ? contextKey : null);
    setBackgroundListeningOptInState(enabled);
  }, [contextKey]);
  const isExpoGo = Constants.appOwnership === "expo";

  const retry = () => { setError(""); setCredentials(null); setSdk(null); setAttempt(value => value + 1); };
  useEffect(() => { setBackgroundListeningOptIn(false); setBackgroundStatus("Background listening is off until you enable it."); }, [session.user.id, roomId, setBackgroundListeningOptIn]);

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
  return <NativeRoom key={`${session.user.id}:${roomId}:${attempt}`} {...credentials} session={session} roomId={roomId} initialMode={initialMode} moderatedAudio={moderatedAudio} allowBackgroundListening={allowBackgroundListening && initialMode === "AUDIO"} backgroundListeningOptIn={backgroundListeningEnabled} setBackgroundListeningOptIn={setBackgroundListeningOptIn} backgroundStatus={backgroundStatus} setBackgroundStatus={setBackgroundStatus} sdk={sdk} onRetry={retry} />;
}

function NativeRoom({ serverUrl, participantToken, canPublishAudio, canPublishVideo, isCreatorHost, session, roomId, initialMode, moderatedAudio, allowBackgroundListening, backgroundListeningOptIn, setBackgroundListeningOptIn, backgroundStatus, setBackgroundStatus, sdk, onRetry }: Credentials & { session:AuthSession; roomId:string; initialMode: CallMode; moderatedAudio: boolean; allowBackgroundListening:boolean; backgroundListeningOptIn:boolean; setBackgroundListeningOptIn:(enabled:boolean)=>void; backgroundStatus:string; setBackgroundStatus:(status:string)=>void; sdk: Sdk; onRetry: () => void }) {
  const room = useMemo(() => new sdk.client.Room(), [sdk]);
  const [audioReady, setAudioReady] = useState(false);
  const [error, setError] = useState("");
  const backgroundReady = useRef(false);
  const mounted = useRef(false);
  const reportBackgroundReady = useCallback((ready:boolean) => { backgroundReady.current = ready; }, []);
  const lifecycle = useMemo(() => {
    let audioStart: Promise<unknown> | null = null;
    return {
      start: () => { audioStart = Promise.resolve().then(() => sdk.native.AudioSession.startAudioSession()); return audioStart; },
      cleanup: createLiveMediaCleanup(room, async () => { await audioStart?.catch(() => undefined); await sdk.native.AudioSession.stopAudioSession(); }),
    };
  }, [room, sdk]);

  useEffect(() => {
    let active = true;
    mounted.current = true;
    void lifecycle.start().then(() => { if (active) setAudioReady(true); }).catch(reason => { if (active) setError(reason instanceof Error ? reason.message : "Could not start the room audio session."); });
    return () => { active = false; mounted.current = false; backgroundReady.current = false; void lifecycle.cleanup(); };
  }, [lifecycle]);

  const fail = useCallback((message: string) => { setAudioReady(false); setError(message); void lifecycle.cleanup(); }, [lifecycle]);
  useEffect(() => {
    const subscription = AppState.addEventListener("change", state => {
      if (state === "background" && !backgroundReady.current) fail("Background listening is off or unavailable. Return to UOkay to continue listening.");
    });
    return () => subscription.remove();
  }, [fail]);

  if (error) return <View style={styles.message}><Text style={styles.error}>{error}</Text><Pressable accessibilityRole="button" onPress={onRetry} style={styles.retry}><Text style={styles.retryText}>Reconnect</Text></Pressable></View>;
  const LiveKitRoom = sdk.native.LiveKitRoom;
  return <LiveKitRoom room={room} serverUrl={serverUrl} token={participantToken} connect={audioReady} audio={audioReady && !moderatedAudio && isCreatorHost && canPublishAudio} video={audioReady && !moderatedAudio && isCreatorHost && canPublishVideo && initialMode === "VIDEO"} options={{ adaptiveStream: { pixelDensity: "screen" } }} onDisconnected={() => { if (mounted.current && audioReady) fail("Live room media disconnected. Listening stopped."); }} onError={reason => { if (mounted.current) fail(reason.message); }}>
    <NativeRoomControls room={room} sdk={sdk} session={session} roomId={roomId} canPublishAudio={canPublishAudio} canPublishVideo={canPublishVideo} isCreatorHost={isCreatorHost} initialMode={initialMode} moderatedAudio={moderatedAudio} allowBackgroundListening={allowBackgroundListening && !isCreatorHost && !canPublishAudio && !canPublishVideo} backgroundListeningOptIn={backgroundListeningOptIn} setBackgroundListeningOptIn={setBackgroundListeningOptIn} backgroundStatus={backgroundStatus} setBackgroundStatus={setBackgroundStatus} onBackgroundReady={reportBackgroundReady} onUnsafeMic={fail} />
  </LiveKitRoom>;
}

function NativeRoomControls({ room, sdk, session, roomId, canPublishAudio, canPublishVideo, isCreatorHost, initialMode, moderatedAudio, allowBackgroundListening, backgroundListeningOptIn, setBackgroundListeningOptIn, backgroundStatus, setBackgroundStatus, onBackgroundReady, onUnsafeMic }: { room: InstanceType<LiveKitClient["Room"]>; sdk: Sdk; session:AuthSession; roomId:string; canPublishAudio: boolean; canPublishVideo: boolean; isCreatorHost: boolean; initialMode: CallMode; moderatedAudio: boolean; allowBackgroundListening:boolean; backgroundListeningOptIn:boolean; setBackgroundListeningOptIn:(enabled:boolean)=>void; backgroundStatus:string; setBackgroundStatus:(status:string)=>void; onBackgroundReady:(ready:boolean)=>void; onUnsafeMic: (message: string) => void }) {
  const connection = sdk.native.useConnectionState();
  const tracks = sdk.native.useTracks([sdk.client.Track.Source.Camera]);
  const [micEnabled, setMicEnabled] = useState(!moderatedAudio && isCreatorHost && canPublishAudio);
  const [moderatorAllowsMic, setModeratorAllowsMic] = useState(false);
  const [radioConnected, setRadioConnected] = useState(false);
  const [micBusy, setMicBusy] = useState(false);
  const [backgroundBusy, setBackgroundBusy] = useState(false);
  const micLock = useRef(false);
  const backgroundGeneration = useRef(0);
  const backgroundReady = useRef(false);
  const mayPublishMic = useRef(false);
  const [cameraEnabled, setCameraEnabled] = useState(isCreatorHost && canPublishVideo && initialMode === "VIDEO");
  const VideoTrack = sdk.native.VideoTrack;
  const cameraTracks = tracks.filter(sdk.native.isTrackReference);

  useEffect(() => {
    const generation = ++backgroundGeneration.current;
    let active = true;
    backgroundReady.current = false;
    onBackgroundReady(false);
    if (!allowBackgroundListening || !backgroundListeningOptIn) {
      if (!allowBackgroundListening) setBackgroundListeningOptIn(false);
      setBackgroundStatus("Background listening is off until you enable it.");
      return () => { active = false; void stopRoomListenerBackgroundAudio(roomId); };
    }
    if (connection !== "connected" || AppState.currentState !== "active") {
      setBackgroundListeningOptIn(false);
      setBackgroundStatus("Background listening is unavailable while reconnecting. Turn it on again when connected.");
      return () => { active = false; void stopRoomListenerBackgroundAudio(roomId); };
    }
    setBackgroundBusy(true);
    setBackgroundStatus("Starting playback-only background listening.");
    void startRoomListenerBackgroundAudio(roomId).then(result => {
      if (!active || backgroundGeneration.current !== generation || room.state !== "connected") {
        if (result.ready) void stopRoomListenerBackgroundAudio(roomId);
        return;
      }
      if (result.ready) {
        backgroundReady.current = true;
        onBackgroundReady(true);
        setBackgroundStatus("Background listening is on. Your microphone and camera stay off.");
      } else {
        setBackgroundListeningOptIn(false);
        setBackgroundStatus(result.reason === "notifications-disabled" ? "Allow UOkay notifications to listen while the screen is locked." : "Playback-only background listening is unavailable. Keep UOkay open.");
      }
      setBackgroundBusy(false);
    }).catch(() => {
      if (active && backgroundGeneration.current === generation) {
        setBackgroundListeningOptIn(false);
        setBackgroundStatus("Playback-only background listening could not start. Keep UOkay open.");
        setBackgroundBusy(false);
      }
    });
    return () => {
      active = false; backgroundReady.current = false; onBackgroundReady(false);
      void stopRoomListenerBackgroundAudio(roomId);
    };
  }, [allowBackgroundListening, backgroundListeningOptIn, connection, onBackgroundReady, room, roomId, setBackgroundListeningOptIn, setBackgroundStatus]);

  useEffect(() => {
    if (connection !== "connected") return;
    let active = true;
    const validateMembership = () => {
      void getLiveRoomMediaToken(session, roomId).catch(() => {
        if (active) onUnsafeMic("Room access or sign-in expired. Listening stopped.");
      });
    };
    const interval = setInterval(validateMembership, 30_000);
    const appState = AppState.addEventListener("change", state => { if (state === "active") validateMembership(); });
    return () => { active = false; clearInterval(interval); appState.remove(); };
  }, [connection, onUnsafeMic, roomId, session.accessToken, session.refreshToken, session.user.id]);

  useEffect(() => {
    if (!allowBackgroundListening || !backgroundListeningOptIn) return;
    const unsubscribe = subscribeRoomListenerBackgroundAudioStopped(roomId, () => {
      if (backgroundReady.current) onUnsafeMic("The playback-only background service stopped. Listening ended safely.");
    });
    return unsubscribe;
  }, [allowBackgroundListening, backgroundListeningOptIn, onUnsafeMic, roomId]);

  // A server grant updates the participant's ability to speak, never activates the microphone.
  // A server revoke disables the local track on the client as well as the server.
  useEffect(() => {
    if (!moderatedAudio) return;
    let active = true;
    const local = room.localParticipant;
    const syncPermission = () => {
      const allowed = room.state === "connected" && local.permissions?.canPublish === true;
      mayPublishMic.current = allowed;
      if (!active) return;
      setRadioConnected(room.state === "connected");
      setModeratorAllowsMic(allowed);
      if (!allowed) {
        setMicEnabled(false);
        if (local.isMicrophoneEnabled) void local.setMicrophoneEnabled(false).catch(() => { if (active) onUnsafeMic("Microphone could not be stopped. Reconnect to resume listening."); });
      } else setMicEnabled(local.isMicrophoneEnabled);
    };
    syncPermission();
    local.on(sdk.client.ParticipantEvent.ParticipantPermissionsChanged, syncPermission);
    local.on(sdk.client.ParticipantEvent.TrackMuted, syncPermission);
    local.on(sdk.client.ParticipantEvent.TrackUnmuted, syncPermission);
    room.on(sdk.client.RoomEvent.Connected, syncPermission);
    room.on(sdk.client.RoomEvent.Reconnected, syncPermission);
    room.on(sdk.client.RoomEvent.Reconnecting, syncPermission);
    room.on(sdk.client.RoomEvent.Disconnected, syncPermission);
    return () => {
      active = false;
      mayPublishMic.current = false;
      local.off(sdk.client.ParticipantEvent.ParticipantPermissionsChanged, syncPermission);
      local.off(sdk.client.ParticipantEvent.TrackMuted, syncPermission);
      local.off(sdk.client.ParticipantEvent.TrackUnmuted, syncPermission);
      room.off(sdk.client.RoomEvent.Connected, syncPermission);
      room.off(sdk.client.RoomEvent.Reconnected, syncPermission);
      room.off(sdk.client.RoomEvent.Reconnecting, syncPermission);
      room.off(sdk.client.RoomEvent.Disconnected, syncPermission);
    };
  }, [moderatedAudio, room, sdk, onUnsafeMic]);

  async function toggleMicrophone() {
    if (micLock.current || room.state !== "connected" || AppState.currentState !== "active") return;
    const local = room.localParticipant;
    const next = !local.isMicrophoneEnabled;
    if (next && !(moderatedAudio ? mayPublishMic.current : canPublishAudio)) return;
    micLock.current = true; setMicBusy(true);
    try {
      await local.setMicrophoneEnabled(next);
      // Permission can be revoked while OS microphone permission is pending.
      if (moderatedAudio && next && (!mayPublishMic.current || local.permissions?.canPublish !== true)) {
        await local.setMicrophoneEnabled(false);
      }
      setMicEnabled(local.isMicrophoneEnabled);
    } catch {
      setMicEnabled(local.isMicrophoneEnabled);
      if (moderatedAudio && !mayPublishMic.current && local.isMicrophoneEnabled) onUnsafeMic("Microphone could not be stopped. Reconnect to resume listening.");
    } finally { micLock.current = false; setMicBusy(false); }
  }

  async function toggleCamera() {
    try {
      const next = !room.localParticipant.isCameraEnabled;
      await room.localParticipant.setCameraEnabled(next);
      setCameraEnabled(next);
    } catch { setCameraEnabled(false); }
  }

  return <View style={styles.roomControl}>
    {cameraTracks.length ? <View style={styles.videoGrid}>{cameraTracks.map(track => <VideoTrack key={`${track.participant.identity}:${track.publication.trackSid}`} trackRef={track} style={styles.video} />)}</View> : <View style={styles.audioStage}><Text style={styles.audioIcon}>{isCreatorHost ? "◉" : "♫"}</Text><Text style={styles.status}>{moderatedAudio ? radioConnected ? "Connected to room" : "Connecting to live room…" : isCreatorHost ? "Your live audio is connected" : "Live audio connected"}</Text></View>}
    <View style={styles.controls}>
      {(moderatedAudio ? moderatorAllowsMic : canPublishAudio) ? <Pressable accessibilityRole="button" accessibilityState={{ busy: micBusy, disabled: micBusy }} disabled={micBusy} onPress={() => void toggleMicrophone()} style={[styles.control, micEnabled && styles.controlActive]}><Text style={styles.controlText}>{micEnabled ? "Mute microphone" : "Enable microphone"}</Text></Pressable> : <Text style={styles.muted}>{moderatedAudio && !radioConnected ? "Connecting to live room…" : "Listening live · your microphone is off."}</Text>}
      {canPublishVideo && initialMode === "VIDEO" ? <Pressable accessibilityRole="button" onPress={() => void toggleCamera()} style={[styles.control, cameraEnabled && styles.controlActive]}><Text style={styles.controlText}>{cameraEnabled ? "Turn camera off" : "Turn camera on"}</Text></Pressable> : null}
    </View>
    {allowBackgroundListening && connection === "connected" ? <View style={styles.backgroundListening}>
      <Pressable testID="room-background-listening-toggle" accessibilityRole="button" accessibilityState={{ selected: backgroundListeningOptIn, busy: backgroundBusy, disabled: backgroundBusy }} disabled={backgroundBusy} onPress={() => setBackgroundListeningOptIn(!backgroundListeningOptIn)} style={[styles.control, backgroundListeningOptIn && styles.controlActive]}>
        <Text style={styles.controlText}>{backgroundBusy ? "Starting background listening…" : backgroundListeningOptIn ? "Stop background listening" : "Listen while UOkay is minimized"}</Text>
      </Pressable>
      <Text accessibilityRole="text" accessibilityLiveRegion="polite" style={styles.muted}>{backgroundStatus}</Text>
      <Text style={styles.muted}>Playback only. Your microphone and camera stay off. Leave the room to stop listening.</Text>
    </View> : null}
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
  backgroundListening: { width: "100%", alignItems: "center", gap: 6, paddingTop: 4 },
  disclosure: { color: colors.textMuted, fontSize: 10, textAlign: "center" },
  message: { width: "100%", alignItems: "center", gap: 10 },
  error: { color: colors.error, fontSize: 12, textAlign: "center" },
  retry: { minHeight: 40, justifyContent: "center", paddingHorizontal: 15, borderRadius: 20, backgroundColor: colors.pinkSurface },
  retryText: { color: colors.primaryButton, fontSize: 12, fontWeight: "800" },
});
