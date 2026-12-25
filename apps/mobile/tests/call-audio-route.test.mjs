import assert from "node:assert/strict";
import test from "node:test";
import { callAudioOutput } from "../src/call-audio-route.ts";

test("Android one-tap routes speaker on and earpiece or attached headset off", () => {
  assert.equal(callAudioOutput("android", ["speaker", "earpiece"], true), "speaker");
  assert.equal(callAudioOutput("android", ["speaker", "earpiece"], false), "earpiece");
  assert.equal(callAudioOutput("android", ["speaker", "earpiece", "headset"], false), "headset");
  assert.equal(callAudioOutput("android", ["speaker", "earpiece", "bluetooth"], false), "bluetooth");
  assert.equal(callAudioOutput("android", ["earpiece"], true), null);
  assert.equal(callAudioOutput("android", ["speaker"], false), null);
});

test("iOS uses the actual official default and forced-speaker identifiers", () => {
  assert.equal(callAudioOutput("ios", ["default", "force_speaker"], true), "force_speaker");
  assert.equal(callAudioOutput("ios", ["default", "force_speaker"], false), "default");
  assert.equal(callAudioOutput("ios", ["speaker", "earpiece"], true), null);
  assert.equal(callAudioOutput("web", ["speaker"], true), null);
});
