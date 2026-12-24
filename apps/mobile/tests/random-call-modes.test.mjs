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
const sheet = readFileSync(new URL('../src/RandomCallTypeSheet.tsx', import.meta.url), 'utf8');
test('random call sheet shows both preference-aware call choices and gates matching', () => {
  assert.match(app, /randomCallModeChoices = getRandomCallModeChoices\(session\?\.user\)/);
  assert.match(app, /<RandomCallTypeSheet[^>]+choices=\{randomCallModeChoices\}/);
  assert.match(sheet, /choices\.map\(\(\{ mode, enabled \}\)/);
  assert.match(sheet, /disabled=\{!enabled\}/);
  assert.match(sheet, /if \(enabled\) onMatch\(mode\)/);
  assert.match(sheet, /mode === "AUDIO" \? styles\.audio : styles\.video/);
  assert.match(app, /!randomCallModes\.includes\(mode\)/);
});


test('random chooser keeps a safe-area-bounded cancel footer outside scrolling content', () => {
  assert.match(sheet, /<SafeAreaProvider[^>]*>[\s\S]*?<SafeAreaView edges=\{\["top", "right", "bottom", "left"\]\}/);
  assert.match(sheet, /<ScrollView testID="random-call-sheet-content"[\s\S]*?<\/ScrollView>\s*<View style=\{styles\.footer\}>[\s\S]*?testID="random-call-cancel"/);
  assert.match(sheet, /sheet: \{[^\n]*maxHeight: "100%"[^\n]*flexShrink: 1/);
  assert.match(sheet, /contentScroll: \{[^\n]*flexShrink: 1/);
  assert.match(sheet, /footer: \{[^\n]*flexShrink: 0/);
  assert.match(sheet, /secondaryAction: \{[^\n]*minHeight: sizes\.touchTarget/);
  assert.match(sheet, /testID="random-call-cancel"[^\n]*onPress=\{onClose\}/);
  assert.match(sheet, /onRequestClose=\{onClose\}/);
});
