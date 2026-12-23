import assert from 'node:assert/strict';
import test from 'node:test';
import { getRandomCallModeChoices } from '../src/random-call-modes.ts';

test('random call selector always presents audio and video in stable order', () => {
  assert.deepEqual(getRandomCallModeChoices({ audioCallsEnabled: true, videoCallsEnabled: true }), [
    { mode: 'AUDIO', enabled: true },
    { mode: 'VIDEO', enabled: true },
  ]);
});

test('random call choices reflect both disabled, audio-only, and video-only preferences', () => {
  assert.deepEqual(getRandomCallModeChoices({ audioCallsEnabled: false, videoCallsEnabled: false }), [
    { mode: 'AUDIO', enabled: false }, { mode: 'VIDEO', enabled: false },
  ]);
  assert.deepEqual(getRandomCallModeChoices({ audioCallsEnabled: true, videoCallsEnabled: false }).map(x => x.enabled), [true, false]);
  assert.deepEqual(getRandomCallModeChoices({ audioCallsEnabled: false, videoCallsEnabled: true }).map(x => x.enabled), [false, true]);
});
import { readFileSync } from 'node:fs';
const app = readFileSync(new URL('../App.tsx', import.meta.url), 'utf8');
test('random call sheet shows both preference-aware call choices and gates matching', () => {
  assert.match(app, /randomCallModeChoices = getRandomCallModeChoices\(session\?\.user\)/);
  assert.match(app, /randomCallModeChoices\.map\(\(\{ mode, enabled \}\)/);
  assert.match(app, /disabled=\{!enabled\}/);
  assert.match(app, /mode === "AUDIO" \? s\.sheetAudio : s\.sheetVideo/);
  assert.match(app, /!randomCallModes\.includes\(mode\)/);
});
