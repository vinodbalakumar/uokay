import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const detail = await readFile(new URL('../src/ConnectRoomDetail.tsx', import.meta.url), 'utf8');
const requests = await readFile(new URL('../src/RoomSpeakerRequests.tsx', import.meta.url), 'utf8');
const chat = await readFile(new URL('../src/RoomChat.tsx', import.meta.url), 'utf8');
const directory = await readFile(new URL('../src/ConnectRoomDirectory.tsx', import.meta.url), 'utf8');

test('room stage uses two real speaker slots and compact profile portraits', () => {
  assert.match(detail, /connectRoomGuests\(room\.speakers,room\.host\.id\)/);
  assert.match(detail, /size=\{54\}/);
  assert.match(detail, /minHeight:104/);
  assert.match(detail, /room\.listenerCount/);
});

test('profile sheet stays in the room and respects public location settings', () => {
  assert.match(detail, /visible=\{Boolean\(profile\)\}/);
  assert.match(detail, /onRequestClose=\{\(\)=>setProfile\(null\)\}/);
  assert.match(detail, /profile\.showLocation&&profile\.locationName\?\.trim\(\)/);
  assert.match(detail, /onReport\(profile\)/);
  assert.match(detail, /Back to room/);
});

test('host notices are derived from newly observed pending server requests only', () => {
  assert.match(requests, /getRoomSpeakerRequests\(session, roomId\)/);
  assert.match(requests, /rows\.filter\(row=>row\.status==="PENDING"\)/);
  assert.match(requests, /newPendingRoomRequestCount\(previous,rows\)/);
  assert.match(requests, /accessibilityLiveRegion="polite"/);
});

test('room chat keeps authenticated server messaging and removes the local debug chip', () => {
  assert.match(chat, /getRoomMessages\(session, roomId\)/);
  assert.match(chat, /sendRoomMessage\(session, roomId, body\)/);
  assert.doesNotMatch(chat, />LOCAL</);
  assert.match(chat, /Messages are visible to current room members/);
});

test('leave confirmation stays open while a request is pending and can be cancelled', () => {
  assert.match(detail, /if\(host\)onEnd\(\);else onLeave\(\)/);
  assert.match(detail, /if\(exit&&\(!live\|\|!member\)\)setExit\(false\)/);
  assert.match(detail, /Stay in room/);
  assert.match(detail, /accessibilityState=\{\{disabled:busy\}\}/);
});

test('directory cards use real room fields and aligned join actions', () => {
  assert.match(directory, /room\.host\.avatarUrl/);
  assert.match(directory, /room\.title/);
  assert.match(directory, /room\.language/);
  assert.match(directory, /room\.listenerCount/);
  assert.match(directory, /joinAction/);
  assert.match(directory, /height=\{columns===2\?104:128\}/);
});

