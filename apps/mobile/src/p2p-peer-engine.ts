/** Transport orchestration, independent from React/native permission UI. */
export type P2pSignal = { id: string; kind: "OFFER" | "ANSWER"; sdp: string } | { id: string; kind: "ICE"; candidate: string; sdpMid: string | null; sdpMLineIndex: number | null };
export type P2pReceived = P2pSignal & { sequence: number };
export type P2pDescription = { type: "offer" | "answer"; sdp: string };
export type P2pIce = { candidate: string; sdpMid: string | null; sdpMLineIndex: number | null };
export interface PeerPort {
  offer(): Promise<P2pDescription>;
  answer(): Promise<P2pDescription>;
  setLocal(description: P2pDescription): Promise<void>;
  setRemote(description: P2pDescription): Promise<void>;
  addIce(ice: P2pIce): Promise<void>;
  close(): void;
}
export interface SignalPort {
  send(signal: P2pSignal): Promise<unknown>;
  read(after: number): Promise<{ cursor: number; signals: P2pReceived[] }>;
}

/** Fixed role, ordered signaling, no re-negotiation or silent fallback.
 * The native adapter owns permission/capture/track lifetime; this owns SDP and ICE.
 */
export class P2pPeerEngine {
  private stopped = false;
  private started = false;
  private cursor = 0;
  private localSent = false;
  private remoteSet = false;
  private queuedLocal: P2pIce[] = [];
  private queuedRemote: P2pIce[] = [];
  private work: Promise<void> = Promise.resolve();
  private readonly role: "OFFERER" | "ANSWERER";
  private readonly peer: PeerPort;
  private readonly transport: SignalPort;
  private readonly id: () => string;
  private readonly onFailure: () => void;
  constructor(role: "OFFERER" | "ANSWERER", peer: PeerPort, transport: SignalPort, id: () => string, onFailure: () => void) {
    this.role = role; this.peer = peer; this.transport = transport; this.id = id; this.onFailure = onFailure;
  }
  private enqueue(task: () => Promise<void>) {
    const next = this.work.then(async () => { if (!this.stopped) await task(); });
    this.work = next.catch(() => { if (!this.stopped) { this.stop(); this.onFailure(); } });
    return this.work;
  }
  private assertLive() { if (this.stopped) throw new Error("Call stopped"); }
  private async publishDescription(description: P2pDescription) {
    this.assertLive();
    await this.peer.setLocal(description);
    this.assertLive();
    await this.transport.send({ id: this.id(), kind: description.type === "offer" ? "OFFER" : "ANSWER", sdp: description.sdp });
    this.assertLive();
    this.localSent = true;
    for (const candidate of this.queuedLocal.splice(0)) { this.assertLive(); await this.transport.send({ id: this.id(), kind: "ICE", ...candidate }); }
  }
  start() {
    return this.enqueue(async () => {
      if (this.started) throw new Error("Already started");
      this.started = true;
      if (this.role === "OFFERER") await this.publishDescription(await this.peer.offer());
    });
  }
  localIce(candidate: P2pIce) {
    return this.enqueue(async () => {
      if (!candidate.candidate || (candidate.sdpMid === null && candidate.sdpMLineIndex === null)) return;
      if (!this.localSent) {
        if (this.queuedLocal.length >= 64) throw new Error("Too many pending ICE candidates");
        this.queuedLocal.push(candidate);
      } else await this.transport.send({ id: this.id(), kind: "ICE", ...candidate });
    });
  }
  poll() {
    return this.enqueue(async () => {
      if (!this.started) throw new Error("Not started");
      const page = await this.transport.read(this.cursor);
      this.assertLive();
      if (!Number.isSafeInteger(page.cursor) || page.cursor < this.cursor || page.cursor > 128 || !Array.isArray(page.signals)) throw new Error("Invalid signal cursor");
      let last = this.cursor;
      for (const signal of page.signals) {
        this.assertLive();
        if (!Number.isSafeInteger(signal.sequence) || signal.sequence <= last || signal.sequence > page.cursor) throw new Error("Out of order signal");
        last = signal.sequence;
        if (signal.kind === "ICE") {
          const candidate = { candidate: signal.candidate, sdpMid: signal.sdpMid, sdpMLineIndex: signal.sdpMLineIndex };
          if (!this.remoteSet) {
            if (this.queuedRemote.length >= 64) throw new Error("Too many pending remote ICE candidates");
            this.queuedRemote.push(candidate);
          } else await this.peer.addIce(candidate);
        } else {
          const expected = this.role === "OFFERER" ? "ANSWER" : "OFFER";
          if (signal.kind !== expected || this.remoteSet || typeof signal.sdp !== "string" || !signal.sdp.startsWith("v=0")) throw new Error("Unexpected description");
          await this.peer.setRemote({ type: signal.kind === "OFFER" ? "offer" : "answer", sdp: signal.sdp });
          this.assertLive();
          this.remoteSet = true;
          for (const candidate of this.queuedRemote.splice(0)) { this.assertLive(); await this.peer.addIce(candidate); }
          if (this.role === "ANSWERER") await this.publishDescription(await this.peer.answer());
        }
      }
      this.assertLive();
      this.cursor = page.cursor;
      // Once a local and remote description exists, ICE can continue until the native
      // connection succeeds. Do not treat SDP or a signaling cursor as media success.
    });
  }
  stop() {
    if (this.stopped) return;
    this.stopped = true;
    this.queuedLocal = [];
    this.queuedRemote = [];
    this.peer.close();
  }
}
