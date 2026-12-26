import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
const app=readFileSync(new URL("../App.tsx",import.meta.url),"utf8");
const native=readFileSync(new URL("../src/LiveMediaCall.native.tsx",import.meta.url),"utf8");
test("actual media controls live in pinned footer and use authoritative SDK state",()=>{
 const page=app.slice(app.indexOf("const callPage ="),app.indexOf("const reportPage ="));
 const [body,footer]=page.split("</ScrollView>");
 for(const id of ["call-microphone-control","call-audio-output-control","call-camera-control","call-end-conversation"]){
   assert.doesNotMatch(body,new RegExp(id));assert.match(footer,new RegExp(id));
 }
 assert.match(footer,/mediaFooter\.microphoneEnabled/);
 assert.match(footer,/mediaFooter\?\.toggleMicrophone\(\)/);
 assert.match(footer,/call.mode === "VIDEO" \? <Pressable testID="call-camera-control"/);
 assert.match(native,/useLocalParticipant\(\)/);
 assert.match(native,/registerControls\(callId/);
 assert.match(app,/current === entry \? null : current/);
 assert.match(app,/controlCircle: \{ width: 48, height: 48, borderRadius: 24/);
 assert.match(app,/endCircle: \{ width: 52, height: 52, borderRadius: 26/);
});
test("one-tap speaker toggle selects an actual SDK route with no chooser",()=>{
 assert.match(native,/await sdk.native.AudioSession.getAudioOutputs\(\)/);
 assert.match(native,/callAudioOutput\(Platform\.OS, outputs, !speakerEnabled\)/);
 assert.match(app,/onPress=\{\(\) => mediaFooter\?\.toggleSpeaker\(\)\}/);
 assert.match(native,/await sdk.native.AudioSession.selectAudioOutput\(output\)/);
 assert.match(native,/defaultOutput: initialMicrophoneMuted && mode === "AUDIO" \? "speaker" : "earpiece"/);
});
test("remote camera primary surface, local published preview, compact accurate status",()=>{
 assert.match(native,/remoteCamera && faceGate\.open \? <VideoTrack[^\n]*objectFit="cover" zOrder=\{0\}/);
 assert.match(native,/localCamera && !controlBusy \? <VideoTrack[^\n]*objectFit="cover" mirror=\{cameraFacing === "user"\} zOrder=\{1\}/);
 assert.match(native,/Waiting for the other person's camera/);
 assert.match(native,/!track.participant.isLocal && track.publication.isSubscribed && track.publication.track && !track.publication.isMuted/);
 assert.match(app,/activeVideoSurface && callStyles.videoMedia/);
 assert.match(app,/call.status === "ACTIVE" && call.provider === "LIVEKIT_LOCAL" && call.participant \? <View accessibilityLabel="Private call"/);
 assert.match(app,/<CallElapsed startedAt=\{call.startedAt\}/);
 assert.match(app,/CallStageHalos enabled=\{appIsForeground/);
 assert.doesNotMatch(app,/CallRecordingStatusNotice session=\{session\}/);
});
