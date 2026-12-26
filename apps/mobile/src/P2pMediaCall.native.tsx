import { getRecordingPermissionsAsync } from "expo-audio";
import { getCameraPermissionsAsync } from "expo-image-picker";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { AppState, Platform, StyleSheet, View } from "react-native";
import type { AuthSession, CallMode } from "@uokay/contracts";
import { AudioSession, AndroidAudioTypePresets } from "@livekit/react-native";
import { RTCView, mediaDevices, type MediaStream } from "@livekit/react-native-webrtc";
import type { CallFooterMediaControls } from "./LiveMediaCall";
import { createP2pNativePeer } from "./p2p-native-peer.native";
import { canStartP2pInitialMedia } from "./p2p-initial-media-policy";
import { LocalizedPressable as Pressable, LocalizedText as Text } from "./localization";
import { getP2pMediaConfig, readP2pSignals, sendP2pSignal } from "./services/api";
import { useVideoFaceRenderGate } from "./use-video-face-render-gate";
import { currentCameraFacing, countCameraInputs, flipPublishedCamera, type CameraFacing } from "./call-camera-flip";
import { callAudioOutput } from "./call-audio-route";
import { colors } from "./theme";

/** Selected only for the server-snapshotted P2P provider. Never fallback to
 * LiveKit, and never access sensors before explicit Start. */
type P2pMediaCallProps = {
  session: AuthSession; callId: string; mode: CallMode;
  initialMicrophoneMuted?: boolean;
  surfaceVisible?:boolean;
  registerLocalStop: (stop: () => Promise<void>) => () => void;
  registerControls: (callId: string, value: CallFooterMediaControls) => () => void;
};

export function P2pMediaCall(props: P2pMediaCallProps) {
  if (!canStartP2pInitialMedia(props.initialMicrophoneMuted)) {
    // Do not mount the active peer or request permissions, configure audio,
    // start signaling, enumerate devices, or access camera/mic on this path.
    return <WaitingP2pMediaUnavailable callId={props.callId} registerControls={props.registerControls} />;
  }
  return <ActiveP2pMediaCall {...props} />;
}

function WaitingP2pMediaUnavailable({ callId, registerControls }: Pick<P2pMediaCallProps, "callId" | "registerControls">) {
  useEffect(() => {
    const noop = () => undefined;
    return registerControls(callId, { disabled: true, microphoneEnabled: false, cameraEnabled: false, mediaConnected: false,
      speakerEnabled: false, cameraFlipAvailable: false, flipCamera: noop,
      toggleMicrophone: noop, toggleCamera: noop, toggleSpeaker: noop });
  }, [callId, registerControls]);
  return <View style={styles.wrap}><Text accessibilityRole="alert" style={styles.notice}>Waiting room peer-to-peer media is unavailable. End this call and try again later.</Text></View>;
}

function ActiveP2pMediaCall({ session, callId, mode, surfaceVisible=true, initialMicrophoneMuted, registerLocalStop, registerControls }: P2pMediaCallProps) {
  const surfaceVisibleRef=useRef(surfaceVisible);surfaceVisibleRef.current=surfaceVisible;
  const [local, setLocal] = useState<MediaStream | null>(null), [remote, setRemote] = useState<MediaStream | null>(null);
  const [connected, setConnected] = useState(false), [started, setStarted] = useState(false), [error, setError] = useState("");
  const [microphone, setMicrophone] = useState(false), [camera, setCamera] = useState(false), [speaker, setSpeaker] = useState(false);
  const [cameraFacing, setCameraFacing] = useState<CameraFacing>("user");
  const [cameraInputCount, setCameraInputCount] = useState(0);
  const [flipping, setFlipping] = useState(false);
  const flipBusy = useRef(false);
  const transport = useRef<ReturnType<typeof createP2pNativePeer> | null>(null);
  const stopped = useRef(false), busy = useRef(false), audioStart = useRef<Promise<void> | null>(null), stoppedMedia = useRef<Promise<void> | null>(null);
  const currentSession = useRef(session);
  currentSession.current = session;
  const stop = useCallback(() => {
    if (stoppedMedia.current) return stoppedMedia.current;
    stopped.current = true;
    transport.current?.stop(); transport.current = null;
    stoppedMedia.current = (async () => {
      if (!audioStart.current) return; // do not stop another call's global audio session
      await audioStart.current.catch(() => undefined);
      await AudioSession.stopAudioSession().catch(() => undefined);
    })();
    return stoppedMedia.current;
  }, []);
  useEffect(() => registerLocalStop(stop), [registerLocalStop, stop]);
  useEffect(() => {
    const sub = AppState.addEventListener("change", state => {
      // P2P background-audio permission has not been evidenced; stop sensors
      // rather than continue capturing offscreen.
      if (state === "background") { setConnected(false); setError("Return to UOkay and end the call."); void stop(); }
    });
    return () => { sub.remove(); void stop(); };
  }, [stop]);
  async function start() {
    if (!canStartP2pInitialMedia(initialMicrophoneMuted) || busy.current || stopped.current || AppState.currentState !== "active") return;
    busy.current = true; setStarted(true);
    try {
      const config = await getP2pMediaConfig(currentSession.current, callId);
      if (stopped.current) return;
      if ((config.role !== "OFFERER" && config.role !== "ANSWERER") || config.relayOnly !== true || !Array.isArray(config.iceServers) || !config.iceServers.length) throw new Error("Unsupported media configuration");
      // No additional prompt during recovery or native media setup; the call action owns permission.
      if (!(await getRecordingPermissionsAsync()).granted) throw new Error("Microphone not allowed");
      if (mode === "VIDEO" && !(await getCameraPermissionsAsync()).granted) throw new Error("Camera not allowed");
      if (stopped.current || AppState.currentState !== "active") { await stop(); return; }
      audioStart.current = (async () => {
        await AudioSession.configureAudio({ android: { audioTypeOptions: AndroidAudioTypePresets.communication, preferredOutputList: ["bluetooth", "headset", "earpiece", "speaker"] }, ios: { defaultOutput: "earpiece" } });
        if (!stopped.current) await AudioSession.startAudioSession();
      })();
      await audioStart.current;
      if (stopped.current || AppState.currentState !== "active") { await stop(); return; }
      transport.current = createP2pNativePeer({ role: config.role, video: mode === "VIDEO", initialMicrophoneMuted: initialMicrophoneMuted === true, iceServers: config.iceServers, relayOnly: config.relayOnly,
        signaling: { send: signal => sendP2pSignal(currentSession.current, callId, signal), read: after => readP2pSignals(currentSession.current, callId, after) },
        onLocal: stream => { if (!stopped.current) { if(!surfaceVisibleRef.current) for(const track of stream.getVideoTracks()) track.enabled=false; setLocal(stream); const facing = currentCameraFacing(stream.getVideoTracks()[0]); if (facing) setCameraFacing(facing); setMicrophone(stream.getAudioTracks().some(t => t.enabled)); setCamera(stream.getVideoTracks().some(t => t.enabled)); } },
        onRemote: stream => { if (!stopped.current) setRemote(stream); },
        onConnection: value => { if (!stopped.current) setConnected(value); },
        onFailure: () => { if (!stopped.current) { setConnected(false); setError("Could not connect to the peer."); void stop(); } },
      });
      await transport.current.start();
    } catch { if (!stopped.current) { setError("Peer-to-peer media is unavailable."); await stop(); } }
  }
  useEffect(()=>{
    if(surfaceVisible||mode!=="VIDEO")return;
    for(const track of transport.current?.localTracks().filter(track=>track.kind==="video")??[])track.enabled=false;
    setCamera(false);
  },[surfaceVisible,mode]);
  const toggle = useCallback((kind: "audio" | "video") => {
    if (!connected || stopped.current || flipBusy.current || kind === "video" && !surfaceVisibleRef.current) return;
    const tracks = transport.current?.localTracks().filter(track => track.kind === kind) ?? [];
    if (!tracks.length) return;
    const next = !tracks.some(track => track.enabled);
    for (const track of tracks) track.enabled = next;
    if (kind === "audio") setMicrophone(next); else setCamera(next);
  }, [connected]);
  const toggleSpeaker = useCallback(async () => {
    if (!connected || stopped.current || flipBusy.current) return;
    try {
      const output = callAudioOutput(Platform.OS, await AudioSession.getAudioOutputs(), !speaker);
      if (!output || stopped.current) return;
      await AudioSession.selectAudioOutput(output);
      if (!stopped.current) setSpeaker(!speaker);
    } catch { setError("Could not change the audio output."); }
  }, [connected, speaker]);
  const localTrack = local?.getVideoTracks()[0], remoteTrack = remote?.getVideoTracks()[0];
  useEffect(() => {
    let alive = true;
    if (!camera || mode !== "VIDEO" || !connected) { setCameraInputCount(0); return; }
    void mediaDevices.enumerateDevices().then(devices => { if (alive) setCameraInputCount(countCameraInputs(devices)); }).catch(() => {});
    return () => { alive = false; };
  }, [camera, mode, connected]);
  const cameraFlipAvailable = Boolean(connected && camera && cameraInputCount > 1 && currentCameraFacing(localTrack) && !stopped.current);
  const flipCamera = useCallback(async () => {
    if (!cameraFlipAvailable || flipBusy.current || AppState.currentState !== "active") return;
    const allowed = () => !stopped.current && AppState.currentState === "active" && transport.current?.isConnected() === true && localTrack?.enabled === true;
    if (!allowed()) return;
    flipBusy.current = true; setFlipping(true);
    try {
      const confirmed = await flipPublishedCamera(localTrack, allowed, async () => { await stop(); setConnected(false); });
      if (confirmed && allowed()) { setCameraFacing(confirmed); setError(""); }
    } catch { if (allowed()) setError("Could not confirm camera switch. Try again."); }
    finally { flipBusy.current = false; if (!stopped.current) setFlipping(false); }
  }, [cameraFlipAvailable, localTrack, stop]);
  useEffect(() => registerControls(callId, { disabled: !connected || stopped.current || flipping, mediaConnected: connected && !stopped.current && transport.current?.isConnected() === true, microphoneEnabled: microphone, cameraEnabled: camera, speakerEnabled: speaker, cameraFlipAvailable, flipCamera: () => void flipCamera(),
    toggleMicrophone: () => toggle("audio"), toggleCamera: () => toggle("video"), toggleSpeaker: () => void toggleSpeaker() }), [connected, callId, microphone, camera, speaker, registerControls, toggle, toggleSpeaker, flipping, cameraFlipAvailable, flipCamera]);
  const gate = useVideoFaceRenderGate({ callId, eligible: surfaceVisible && mode === "VIDEO" && connected && camera && !flipping && !stopped.current && Boolean(localTrack && remoteTrack), local: localTrack, remote: remoteTrack, remoteParticipantSid: remoteTrack?.id ?? null });
  return <View style={styles.wrap}>
    {error ? <Text accessibilityRole="alert" style={styles.notice}>{error}</Text> : <Text style={styles.notice}>{connected ? "Peer connection connected" : started ? "Connecting…" : "Start private media"}</Text>}
    {!started && !error ? <Pressable accessibilityRole="button" onPress={() => void start()} style={styles.button}><Text style={styles.buttonText}>Start call media</Text></Pressable> : null}
    {mode === "VIDEO" && connected && surfaceVisible ? <View style={styles.video}>
      {gate.enabled && gate.open && local && remote ? <><RTCView streamURL={remote.toURL()} style={styles.remote} objectFit="cover" /><RTCView streamURL={local.toURL()} style={styles.local} objectFit="cover" mirror={cameraFacing === "user"} zOrder={1} /></> : <Text style={styles.notice}>Show both faces to see video. Audio continues.</Text>}
    </View> : null}
  </View>;
}
const styles = StyleSheet.create({ wrap: { flex: 1, gap: 12, alignItems: "center" }, notice: { color: colors.textSecondary, textAlign: "center" }, button: { minHeight: 48, padding: 12, backgroundColor: colors.primaryButton, borderRadius: 12 }, buttonText: { color: colors.white }, video: { flex: 1, width: "100%", minHeight: 220, backgroundColor: colors.background }, remote: { flex: 1 }, local: { position: "absolute", width: 90, height: 120, right: 8, top: 8 } });
