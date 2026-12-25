import { P2pSignalError, P2pSignalMailbox, P2P_SIGNAL_WINDOW_MS, type P2pCall } from "./p2p-signaling.js";
const start = 10_000;
const call: P2pCall = { id: "call-a", initiatorId: "alice", receiverId: "bob", provider: "P2P_QA", status: "ACTIVE", startedAt: new Date(start), lastActivityAt: new Date(start) };
const uuid = (index: number) => "11111111-1111-4111-8111-" + index.toString().padStart(12, "0");
const offer = { id: uuid(1), kind: "OFFER", sdp: "v=0\r\n" };
const answer = { id: uuid(2), kind: "ANSWER", sdp: "v=0\r\n" };
const ice = { id: uuid(3), kind: "ICE", candidate: "candidate:test-only", sdpMid: "audio", sdpMLineIndex: 0 };
function errorCode(work: () => unknown, code: string) { try { work(); throw new Error("Expected failure"); } catch (error) { expect(error).toBeInstanceOf(P2pSignalError); expect((error as P2pSignalError).code).toBe(code); } }
describe("bounded QA P2P mailbox", () => {
  let now: number;
  let mailbox: P2pSignalMailbox;
  beforeEach(() => { now = start + 1; mailbox = new P2pSignalMailbox(() => now); });
  afterEach(() => mailbox.dispose());
  it("exchanges offer/answer/candidates only between the intended peers and supports retry/cursor", () => {
    expect(mailbox.send(call, "alice", true, offer)).toEqual({ sequence: 1 });
    expect(mailbox.send(call, "alice", true, offer)).toEqual({ sequence: 1 });
    expect(mailbox.read(call, "alice", true, 0)).toEqual({ cursor: 1, signals: [] });
    expect(mailbox.read(call, "bob", true, 0)).toEqual({ cursor: 1, signals: [{ ...offer, sequence: 1 }] });
    expect(mailbox.send(call, "bob", true, answer)).toEqual({ sequence: 2 });
    expect(mailbox.send(call, "alice", true, ice)).toEqual({ sequence: 3 });
    expect(mailbox.read(call, "alice", true, 1)).toEqual({ cursor: 3, signals: [{ ...answer, sequence: 2 }] });
    expect(mailbox.read(call, "bob", true, 1)).toEqual({ cursor: 3, signals: [{ ...ice, sequence: 3 }] });
    expect(mailbox.read(call, "bob", true, 3).signals).toEqual([]);
  });
  it("rejects strangers, wrong route, denied QA pair, terminal calls and cross-call cursor reuse", () => {
    mailbox.send(call, "alice", true, offer);
    for (const denied of [{ ...call, provider: "LIVEKIT_LOCAL" }, { ...call, status: "ENDED" }, { ...call, receiverId: null }]) {
      errorCode(() => mailbox.read(denied, "alice", true, 0), "NOT_ALLOWED");
    }
    errorCode(() => mailbox.read(call, "mallory", true, 0), "NOT_ALLOWED");
    errorCode(() => mailbox.read(call, "alice", false, 0), "NOT_ALLOWED");
    errorCode(() => mailbox.read({ ...call, id: "other" }, "alice", true, 1), "INVALID_SIGNAL");
  });
  it("rejects glare, answer before offer, repeated offers, ICE before description, and altered retries", () => {
    errorCode(() => mailbox.send(call, "bob", true, offer), "CONFLICT");
    errorCode(() => mailbox.send(call, "bob", true, answer), "CONFLICT");
    errorCode(() => mailbox.send(call, "alice", true, ice), "CONFLICT");
    mailbox.send(call, "alice", true, offer);
    errorCode(() => mailbox.send(call, "alice", true, { ...offer, id: uuid(4) }), "CONFLICT");
    errorCode(() => mailbox.send(call, "alice", true, { ...offer, sdp: "v=0\r\nother" }), "CONFLICT");
    errorCode(() => mailbox.send(call, "bob", true, ice), "CONFLICT");
  });
  it("rejects oversized or invalid input, including arbitrary recipient or extra fields", () => {
    for (const invalid of [{ ...offer, sdp: "v=0\n" + "x".repeat(25_000) }, { ...offer, recipientId: "mallory" }, { ...ice, sdpMLineIndex: -1 }, { ...ice, sdpMid: null, sdpMLineIndex: null }, { ...ice, candidate: "secret" }, { ...offer, id: "not-a-uuid" }]) {
      errorCode(() => mailbox.send(call, "alice", true, invalid), "INVALID_SIGNAL");
    }
  });
  it("expires signaling by original call start and rate-limits requests", () => {
    for (let i = 0; i < 40; i++) mailbox.read(call, "alice", true, 0);
    errorCode(() => mailbox.read(call, "alice", true, 0), "LIMIT");
    now += 10_000;
    expect(mailbox.read(call, "alice", true, 0).cursor).toBe(0);
    now = start + P2P_SIGNAL_WINDOW_MS;
    errorCode(() => mailbox.read(call, "alice", true, 0), "EXPIRED");
  });
});
