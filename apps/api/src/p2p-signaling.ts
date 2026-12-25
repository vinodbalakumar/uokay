/** Ephemeral, single-process QA signaling. Never a media relay or production mailbox. */
export const P2P_SIGNAL_WINDOW_MS = 120_000;
const MAX_CALLS = 16;
const MAX_SIGNALS_PER_CALL = 128;
const MAX_REQUESTS_PER_WINDOW = 40;
const REQUEST_WINDOW_MS = 10_000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export type P2pCall = { id: string; initiatorId: string; receiverId: string | null; provider: string; status: string; startedAt: Date | null; lastActivityAt: Date };
type Description = { kind: "OFFER" | "ANSWER"; id: string; sdp: string };
type Candidate = { kind: "ICE"; id: string; candidate: string; sdpMid: string | null; sdpMLineIndex: number | null };
export type P2pSignal = Description | Candidate;
type Stored = { sender: string; signal: P2pSignal; sequence: number };
type State = { parties: [string, string]; expiresAt: number; messages: Stored[]; rates: Map<string, { since: number; count: number }> };

export class P2pSignalError extends Error {
  constructor(readonly code: "INVALID_SIGNAL" | "NOT_ALLOWED" | "EXPIRED" | "CONFLICT" | "LIMIT") { super(code); }
}
function fail(code: P2pSignalError["code"]): never { throw new P2pSignalError(code); }

/** Caller must already verify the exact owner-authorized QA pair. */
export function assertP2pSignalAccess(call: P2pCall | null, userId: string, now: number, pairAuthorized: boolean): asserts call is P2pCall & { receiverId: string; startedAt: Date } {
  if (!pairAuthorized || !call || call.provider !== "P2P_QA" || call.status !== "ACTIVE" || !call.receiverId ||
    call.receiverId === call.initiatorId || (call.initiatorId !== userId && call.receiverId !== userId) || !call.startedAt) fail("NOT_ALLOWED");
  if (now < call.startedAt.getTime() || now >= call.startedAt.getTime() + P2P_SIGNAL_WINDOW_MS ||
    now - call.lastActivityAt.getTime() >= 300_000) fail("EXPIRED");
}
function validText(value: unknown, maxBytes: number): value is string {
  return typeof value === "string" && value.length > 0 && Buffer.byteLength(value, "utf8") <= maxBytes && !value.includes("\0");
}
export function parseP2pSignal(value: unknown): P2pSignal {
  if (!value || typeof value !== "object" || Array.isArray(value)) fail("INVALID_SIGNAL");
  const v = value as Record<string, unknown>;
  if (typeof v.id !== "string" || !UUID.test(v.id)) fail("INVALID_SIGNAL");
  if ((v.kind === "OFFER" || v.kind === "ANSWER") && Object.keys(v).length === 3 && validText(v.sdp, 24_576) && /^v=0\r?\n/.test(v.sdp)) {
    return { id: v.id, kind: v.kind, sdp: v.sdp };
  }
  if (v.kind === "ICE" && Object.keys(v).length === 5 && validText(v.candidate, 2_048) && v.candidate.startsWith("candidate:") &&
    (v.sdpMid === null || validText(v.sdpMid, 64)) &&
    (v.sdpMLineIndex === null || (typeof v.sdpMLineIndex === "number" && Number.isInteger(v.sdpMLineIndex) && v.sdpMLineIndex >= 0 && v.sdpMLineIndex <= 32)) &&
    (v.sdpMid !== null || v.sdpMLineIndex !== null)) {
    return { id: v.id, kind: "ICE", candidate: v.candidate, sdpMid: v.sdpMid as string | null, sdpMLineIndex: v.sdpMLineIndex as number | null };
  }
  return fail("INVALID_SIGNAL");
}

/** One initial offer (initiator), one answer (receiver); no glare/restarts.
 * Every read replays only peer messages after a cursor, never echoes own messages.
 * No logging, persistence, or client-supplied recipient identity.
 */
export class P2pSignalMailbox {
  private readonly states = new Map<string, State>();
  private readonly timers = new Map<string, ReturnType<typeof setTimeout>>();
  constructor(private readonly now = Date.now) {}
  clear(callId: string) {
    this.states.delete(callId);
    const timer = this.timers.get(callId);
    if (timer) clearTimeout(timer);
    this.timers.delete(callId);
  }
  dispose() { for (const id of this.states.keys()) this.clear(id); }
  private state(call: P2pCall | null, userId: string, pairAuthorized: boolean) {
    const now = this.now();
    for (const [id, state] of this.states) if (state.expiresAt <= now) this.clear(id);
    assertP2pSignalAccess(call, userId, now, pairAuthorized);
    const expiresAt = call.startedAt.getTime() + P2P_SIGNAL_WINDOW_MS;
    let state = this.states.get(call.id);
    if (!state) {
      if (this.states.size >= MAX_CALLS) fail("LIMIT");
      state = { parties: [call.initiatorId, call.receiverId], expiresAt, messages: [], rates: new Map() };
      this.states.set(call.id, state);
      const timer = setTimeout(() => this.clear(call.id), expiresAt - now);
      timer.unref();
      this.timers.set(call.id, timer);
    }
    if (state.expiresAt !== expiresAt || state.parties[0] !== call.initiatorId || state.parties[1] !== call.receiverId) fail("NOT_ALLOWED");
    const rate = state.rates.get(userId);
    if (!rate || now - rate.since >= REQUEST_WINDOW_MS) state.rates.set(userId, { since: now, count: 1 });
    else if (++rate.count > MAX_REQUESTS_PER_WINDOW) fail("LIMIT");
    return state;
  }
  send(call: P2pCall | null, userId: string, pairAuthorized: boolean, payload: unknown) {
    const state = this.state(call, userId, pairAuthorized);
    const signal = parseP2pSignal(payload);
    const duplicate = state.messages.find(item => item.sender === userId && item.signal.id === signal.id);
    if (duplicate) {
      if (JSON.stringify(duplicate.signal) !== JSON.stringify(signal)) fail("CONFLICT");
      return { sequence: duplicate.sequence };
    }
    if (state.messages.length >= MAX_SIGNALS_PER_CALL) fail("LIMIT");
    const isInitiator = userId === state.parties[0];
    const offer = state.messages.some(item => item.signal.kind === "OFFER");
    const answer = state.messages.some(item => item.signal.kind === "ANSWER");
    if (signal.kind === "OFFER" && (!isInitiator || offer)) fail("CONFLICT");
    if (signal.kind === "ANSWER" && (isInitiator || !offer || answer)) fail("CONFLICT");
    if (signal.kind === "ICE" && !(isInitiator ? offer : answer)) fail("CONFLICT");
    const sequence = state.messages.length + 1;
    state.messages.push({ sender: userId, signal, sequence });
    return { sequence };
  }
  read(call: P2pCall | null, userId: string, pairAuthorized: boolean, after: number) {
    const state = this.state(call, userId, pairAuthorized);
    if (!Number.isSafeInteger(after) || after < 0 || after > state.messages.length) fail("INVALID_SIGNAL");
    return { cursor: state.messages.length, signals: state.messages.filter(item => item.sender !== userId && item.sequence > after).map(({ signal, sequence }) => ({ ...signal, sequence })) };
  }
}
