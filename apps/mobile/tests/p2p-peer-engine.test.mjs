import assert from "node:assert/strict";
import test from "node:test";
import { P2pPeerEngine } from "../src/p2p-peer-engine.ts";

const SDP = "v=0\r\n";
const ICE = { candidate: "candidate:mock", sdpMid: "audio", sdpMLineIndex: 0 };
function pair() {
  const messages = []; const failures = []; let seq = 0;
  const make = (role, sender) => {
    const events = []; const peer = {
      offer: async () => { events.push("offer"); return { type: "offer", sdp: SDP }; },
      answer: async () => { events.push("answer"); return { type: "answer", sdp: SDP }; },
      setLocal: async description => { events.push("local-" + description.type); },
      setRemote: async description => { events.push("remote-" + description.type); },
      addIce: async () => { events.push("ice"); }, close: () => events.push("close")
    };
    const transport = { send: async signal => { messages.push({ sender, ...signal, sequence: messages.length + 1 }); }, read: async after => ({ cursor: messages.length, signals: messages.filter(signal => signal.sender !== sender && signal.sequence > after) }) };
    return { engine: new P2pPeerEngine(role, peer, transport, () => String(++seq), () => failures.push(sender)), events };
  };
  return { a: make("OFFERER", "a"), b: make("ANSWERER", "b"), messages, failures };
}
test("fixed-role offer/answer and ICE after local description; peer reads only", async () => {
  const { a, b, messages, failures } = pair();
  await a.engine.localIce(ICE);
  await a.engine.start();
  await b.engine.start();
  await b.engine.localIce(ICE);
  await b.engine.poll();
  await a.engine.poll();
  assert.deepEqual(messages.map(signal => signal.kind), ["OFFER", "ICE", "ANSWER", "ICE"]);
  assert.deepEqual(a.events, ["offer", "local-offer", "remote-answer", "ice"]);
  assert.deepEqual(b.events, ["remote-offer", "answer", "local-answer", "ice"]);
  assert.deepEqual(failures, []);
  a.engine.stop(); b.engine.stop();
});
test("stop during offer prevents further signaling and closes only once", async () => {
  const { a, messages } = pair();
  const started = a.engine.start();
  a.engine.stop();
  await started; a.engine.stop(); await a.engine.poll();
  assert.deepEqual(a.events, ["close"]);
  assert.deepEqual(messages, []);
});
test("invalid cursor fails closed without fallback", async () => {
  const failures = [];
  const peer = { offer: async () => ({type:"offer",sdp:SDP}), answer:async()=>({type:"answer",sdp:SDP}), setLocal:async()=>{},setRemote:async()=>{},addIce:async()=>{},close:()=>failures.push("closed") };
  const engine = new P2pPeerEngine("ANSWERER",peer,{send:async()=>{},read:async()=>({cursor:-1,signals:[]})},()=>"id",()=>failures.push("failed"));
  await engine.start(); await engine.poll();
  assert.deepEqual(failures,["closed","failed"]);
});
