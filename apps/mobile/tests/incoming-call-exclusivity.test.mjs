import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";

const app = readFileSync(new URL("../App.tsx", import.meta.url), "utf8");
test("incoming poll trusts only current reservation, never call history", () => {
  const incoming = app.slice(app.indexOf("const pollIncoming = async"), app.indexOf("const otpRequestInFlight"));
  assert.match(incoming, /await getCurrentCall\(session\)/);
  assert.doesNotMatch(incoming, /getCallHistory\(/);
  assert.match(incoming, /latestCall && \["QUEUED", "RINGING", "ACTIVE"\]\.includes\(latestCall\.status\)/);
  assert.match(incoming, /sessionRef\.current\?\.user\.id !== session\.user\.id/);
  assert.match(incoming, /userEndedCallIdRef\.current === current\.id/);
  assert.match(incoming, /current\.direction === "INCOMING" && current\.status === "RINGING"\) setScreen\("call"\)/);
});
