import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const app=readFileSync(new URL("../App.tsx",import.meta.url),"utf8");
const media=readFileSync(new URL("../src/LiveMediaCall.native.tsx",import.meta.url),"utf8");

test("waiting-origin active audio uses real owner and joiner profiles with compact call controls",()=>{
  assert.match(app,/waitingOriginCall && call\.status === "ACTIVE" && call\.mode === "AUDIO" && session \? <View testID="waiting-audio-participants"/);
  assert.match(app,/Avatar profile=\{session\.user\} size=\{68\}/);
  assert.match(app,/Avatar profile=\{call\.participant\} size=\{68\}/);
  assert.match(app,/testID="waiting-call-controls"/);
  assert.match(app,/testID="waiting-call-speaker"[\s\S]*?testID="waiting-call-leave"[\s\S]*?testID="waiting-call-mute"/);
  assert.match(app,/initialMicrophoneMuted=\{waitingOriginCall\}/);
  assert.match(app,/!waitingOriginCall && !unavailableLegacyCall[\s\S]*?<CallGiftTray/);
  assert.match(media,/initialMicrophoneMuted && mode === "AUDIO" \? "speaker" : "earpiece"/);
});

