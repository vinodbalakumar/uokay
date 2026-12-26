import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {waitingCallOrigin} from "../src/waiting-call-defaults.ts";
import {initialCallAudioOutput} from "../src/call-audio-route.ts";
const read=path=>readFileSync(new URL(path,import.meta.url),"utf8");
test("server receiver-only marker takes precedence, old API uses recent exact owner and mode only",()=>{
 const lease={userId:"A",mode:"AUDIO",confirmedAt:1000};
 const incoming={direction:"INCOMING",mode:"AUDIO"};
 assert.equal(waitingCallOrigin(incoming,"A",lease,2000),true);
 assert.equal(waitingCallOrigin({...incoming,waitingRoomOrigin:true},"B",null,2000),true);
 assert.equal(waitingCallOrigin({...incoming,waitingRoomOrigin:false},"A",lease,2000),false);
 assert.equal(waitingCallOrigin({...incoming,direction:"OUTGOING",waitingRoomOrigin:true},"A",lease,2000),false);
 assert.equal(waitingCallOrigin(incoming,"B",lease,2000),false);
 assert.equal(waitingCallOrigin({...incoming,mode:"VIDEO"},"A",lease,2000),false);
 assert.equal(waitingCallOrigin(incoming,"A",lease,46001),false);
 assert.equal(waitingCallOrigin(incoming,"A",null,2000),false);
});
test("waiting audio speaker by default, preserving plugged headset and normal direct audio behavior",()=>{
 assert.equal(initialCallAudioOutput("android",["speaker","earpiece"],true),"speaker");
 assert.equal(initialCallAudioOutput("android",["speaker","earpiece","headset"],true),"headset");
 assert.equal(initialCallAudioOutput("android",["speaker","bluetooth"],true),"bluetooth");
 assert.equal(initialCallAudioOutput("android",["speaker","earpiece"],false),"earpiece");
 assert.equal(initialCallAudioOutput("ios",["default","force_speaker"],true),"default");
 assert.equal(initialCallAudioOutput("ios",["default","force_speaker"],false),"default");
});
test("waiting room is full-height scrollable, no sensor, clarified bubble mode and waiting label",()=>{
 const sheet=read("../src/ConnectCallPreferencesSheet.tsx"),bubble=read("../src/WaitingRoomBubble.tsx");
 assert.match(sheet,/lease\?styles.fullOverlay:styles.overlay/);
 assert.match(sheet,/<ScrollView testID="connect-waiting-active"/);
 assert.match(sheet,/Mic muted · unmute after the call connects/);
 assert.doesNotMatch(sheet,/getUserMedia|setMicrophoneEnabled|requestRecordingPermissions/);
 assert.match(bubble,/waitingLabel}>Waiting/);
 assert.match(bubble,/if\(hidden\|\|reducedMotion\)return/);
});
test("actual App snapshots confirmed waiting origin before caller state changes, LiveKit never starts microphone for waiting origin",()=>{
 const app=read("../App.tsx"),media=read("../src/LiveMediaCall.native.tsx");
 assert.match(app,/rememberWaitingOrigin\(current,session.user.id\);\s*callRef.current = current/);
 assert.match(app,/rememberWaitingOrigin\(current,targetSession.user.id\);\s*callRef.current = current/);
 assert.match(app,/<LiveMediaCall[^>]*initialMicrophoneMuted=\{waitingOriginCall\}/);
 assert.match(app,/<P2pMediaCall[^>]*initialMicrophoneMuted=\{waitingOriginCall\}/);
 assert.match(media,/<LiveKitRoom[^>]*audio=\{false\}/);
 assert.match(media,/if \(!initialMicrophoneMuted\) try \{[\s\S]*?setMicrophoneEnabled\(true\)/);
 assert.match(media,/const toggle = useCallback\(async[\s\S]*?captureReady[\s\S]*?setMicrophoneEnabled\(enabling\)/);
 assert.match(media,/defaultOutput: initialMicrophoneMuted && mode === "AUDIO" \? "speaker" : "earpiece"/);
 assert.match(media,/initialCallAudioOutput\(Platform.OS,outputs,initialMicrophoneMuted && mode === "AUDIO"\)/);
});
