import assert from "node:assert/strict";
import test from "node:test";
import { callMediaStatusLabel } from "../src/call-media-status.ts";

test("does not mark media connected while transport connects or reconnects", () => {
  assert.equal(callMediaStatusLabel("disconnected", "AUDIO", false, false), "Connecting call media…");
  assert.equal(callMediaStatusLabel("connecting", "VIDEO", true, true), "Connecting call media…");
  assert.equal(callMediaStatusLabel("reconnecting", "AUDIO", true, false), "Reconnecting call media…");
  assert.equal(callMediaStatusLabel("signalReconnecting", "AUDIO", true, false), "Reconnecting call media…");
});

test("transport without a subscribed remote microphone does not imply audio", () => {
  assert.equal(callMediaStatusLabel("connected", "AUDIO", false, false), "Waiting for the other person’s audio…");
  assert.equal(callMediaStatusLabel("connected", "VIDEO", false, true), "Waiting for the other person’s audio…");
  assert.equal(callMediaStatusLabel("connected", "AUDIO", true, false), "Remote audio track ready");
});

test("video is reported separately when the remote camera track is unavailable", () => {
  assert.equal(callMediaStatusLabel("connected", "VIDEO", true, false), "Remote audio track ready; waiting for video.");
  assert.equal(callMediaStatusLabel("connected", "VIDEO", true, true), "Remote audio and video tracks ready");
});
