import { RTCPeerConnection, RTCSessionDescription, RTCIceCandidate, MediaStream, mediaDevices, type MediaStreamTrack } from "@livekit/react-native-webrtc";
import { P2pPeerEngine, type P2pDescription, type P2pIce, type SignalPort } from "./p2p-peer-engine";
import { randomUUID } from "expo-crypto";
import { canStartP2pInitialMedia } from "./p2p-initial-media-policy";

export type P2pIceServer = { urls: string | string[]; username?: string; credential?: string };
type MediaOptions = { role: "OFFERER" | "ANSWERER"; video: boolean; initialMicrophoneMuted?: boolean; iceServers: P2pIceServer[]; relayOnly: boolean; signaling: SignalPort;
  onLocal: (stream: MediaStream) => void; onRemote: (stream: MediaStream) => void;
  onConnection: (connected: boolean) => void; onFailure: () => void };

/** Native transport. Construct only after explicit permission/consent and server
 * readiness. No sensor access until start() is called by an authorized call screen. */
export function createP2pNativePeer(options: MediaOptions) {
  let pc: RTCPeerConnection | null = null, local: MediaStream | null = null, remote: MediaStream | null = null;
  let engine: P2pPeerEngine | null = null, timer: ReturnType<typeof setTimeout> | undefined;
  let stopped = false, started = false, connected = false;
  function stop() {
    if (stopped) return;
    stopped = true;
    if (timer) clearTimeout(timer);
    try { if (engine) engine.stop(); else pc?.close(); } catch { /* still stop local capture */ }
    for (const track of local?.getTracks() ?? []) { try { track.stop(); } catch { /* continue cleanup */ } }
    try { local?.release(false); } catch { /* continue cleanup */ }
    try { remote?.release(false); } catch { /* continue cleanup */ }
    local = remote = null; pc = null;
  }
  function fail() { if (!stopped) { stop(); options.onFailure(); } }
  async function poll() {
    if (stopped || connected || !engine) return;
    await engine.poll();
    if (!stopped && !connected) timer = setTimeout(() => void poll(), 750);
  }
  async function start() {
    // Defense in depth: never negotiate/capture a waiting-origin muted call with the
    // old transport. A disabled track would still acquire the microphone.
    if (!canStartP2pInitialMedia(options.initialMicrophoneMuted)) throw new Error("Waiting-room P2P media is unavailable.");
    if (started || stopped) throw new Error("Call transport already closed or started");
    started = true;
    // A missing relay credential is never silently replaced with public STUN.
    if (options.relayOnly && !options.iceServers.some(item => Boolean(item.username && item.credential && (Array.isArray(item.urls) ? item.urls : [item.urls]).some(url => /^turns?:/.test(url))))) { fail(); return; }
    try {
      pc = new RTCPeerConnection({ iceServers: options.iceServers, iceTransportPolicy: options.relayOnly ? "relay" : "all", bundlePolicy: "max-bundle", rtcpMuxPolicy: "require" });
      const peer = pc;
      engine = new P2pPeerEngine(options.role, {
        offer: async () => { const result = await peer.createOffer(); return { type: "offer", sdp: String(result.sdp) }; },
        answer: async () => { const result = await peer.createAnswer(); return { type: "answer", sdp: String(result.sdp) }; },
        setLocal: (description: P2pDescription) => peer.setLocalDescription(new RTCSessionDescription(description)),
        setRemote: (description: P2pDescription) => peer.setRemoteDescription(new RTCSessionDescription(description)),
        addIce: (ice: P2pIce) => peer.addIceCandidate(new RTCIceCandidate(ice)),
        close: () => peer.close(),
      }, options.signaling, randomUUID, fail);
      peer.addEventListener("icecandidate", event => {
        const candidate = event.candidate;
        if (candidate && candidate.candidate && !stopped && !connected) void engine?.localIce({ candidate: candidate.candidate, sdpMid: candidate.sdpMid ?? null, sdpMLineIndex: candidate.sdpMLineIndex ?? null });
      });
      peer.addEventListener("track", event => {
        if (!event.track || stopped) return;
        if (!remote) remote = new MediaStream();
        if (!remote.getTrackById(event.track.id)) remote.addTrack(event.track);
        options.onRemote(remote);
      });
      peer.addEventListener("connectionstatechange", () => {
        if (stopped) return;
        connected = peer.connectionState === "connected";
        options.onConnection(connected);
        if (peer.connectionState === "failed" || peer.connectionState === "closed" || peer.connectionState === "disconnected") fail();
      });
      const stream = await mediaDevices.getUserMedia({ audio: true, video: options.video ? { facingMode: "user", width: 640, height: 360, frameRate: 20 } : false });
      if (stopped) { for (const track of stream.getTracks()) track.stop(); stream.release(false); return; }
      local = stream;
      if (!local.getAudioTracks().length || (options.video && !local.getVideoTracks().length)) { fail(); return; }
      for (const track of local.getTracks()) peer.addTrack(track, local);
      options.onLocal(local);
      await engine.start();
      if (!stopped) void poll();
    } catch { fail(); }
  }
  function localTracks(): MediaStreamTrack[] { return local?.getTracks() ?? []; }
  return { start, stop, localTracks, isConnected: () => connected && !stopped };
}
