import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {eligibleRoomLanguages,searchRoomLanguages,selectedRoomLanguage,validRadioRoomTitle,roomTitleLength,ownLiveRoom} from "../src/radio-room-create.ts";
const options=[{id:"1",englishName:"Telugu",nativeName:"తెలుగు",code:"te",aliases:["Telugu language"]},{id:"2",englishName:"English",nativeName:"English",code:"en"}];
test("only backend catalogue selection is accepted; search supports native names and aliases",()=>{
 assert.deepEqual(searchRoomLanguages(options,"తెలుగు").map(x=>x.id),["1"]);
 assert.deepEqual(searchRoomLanguages(options,"language").map(x=>x.id),["1"]);
 assert.equal(selectedRoomLanguage(options,"2"),"English");
 assert.equal(selectedRoomLanguage(options,"forged"),null);
 assert.equal(eligibleRoomLanguages([...options,{...options[0],id:"duplicate"}]).length,2);
});
test("Unicode room title remains unchanged and existing length cap uses code points",()=>{
 const value="తెలుగు 🎙️ — Friends! #1";
 assert.equal(validRadioRoomTitle(value),true);
 assert.equal(roomTitleLength("😀😀😀"),3);
 assert.equal(validRadioRoomTitle("😀".repeat(61)),false);
 assert.equal(validRadioRoomTitle("   "),false);
});
test("owner room guard works across categories and excludes others and ended rooms",()=>{
 const own={id:"owned",status:"LIVE",host:{id:"host"},category:"CONNECT_ROOMS"};
 assert.equal(ownLiveRoom([{...own,status:"ENDED"},{...own,host:{id:"other"}},own],"host"),own);
});
test("real owner metadata and catalogue load before submit, conflict blocks duplicate",()=>{
 const form=readFileSync(new URL("../src/RadioRoomCreateForm.tsx",import.meta.url),"utf8");
 assert.match(form,/getCurrentHostedRoom\(target\)/);
 assert.match(form,/getLanguageCatalogue\(target\)/);
 assert.match(form,/\(!result.owned\|\|editing\)&&\(!conflict\|\|editing\)&&language/);
 assert.match(form,/lock.current=true/);
 assert.match(form,/result.joinable\?/);
 assert.match(form,/Alert.alert\("End active room\?"/);
});

test("Your Room renders separately without duplicate own room and real follow uses owner identity",()=>{
 const group=readFileSync(new URL("../src/GroupLiveRoom.tsx",import.meta.url),"utf8");
 const detail=readFileSync(new URL("../src/RadioRoomDetail.tsx",import.meta.url),"utf8");
 assert.match(group,/testID="group-your-room"/);
 assert.match(group,/allRooms.filter\(room=>room.host.id!==session.user.id\)/);
 assert.match(detail,/if\(!isHost\)void getMemberFollow/);
 assert.match(detail,/setMemberFollow\(session,room.host.id,!follow\)/);
 assert.match(detail,/roomLive \? mediaAvailable \? "LIVE"/);
});
