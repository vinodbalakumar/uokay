import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {eligibleRoomLanguages,searchRoomLanguages,selectedRoomLanguage,validRadioRoomTitle,roomTitleLength,ownLiveRoom,parseRadioEditorCapability,radioEditorFailure,radioEditorCanSubmit,MAX_RADIO_INTERESTS,radioInterestNames,searchRadioInterests,toggleRadioInterest} from "../src/radio-room-create.ts";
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
 assert.match(form,/getRadioRoomEditorCapability\(target\)/);
 assert.match(form,/getLanguageCatalogue\(target\)/);
 assert.match(form,/radioEditorCanSubmit\(capability,Boolean\(language\)/);
 assert.match(form,/lock.current=true/);
 assert.match(form,/joinable\?/);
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

test("legacy or malformed owner responses never authorize creation or edit even if directory is empty",()=>{
 const owned={id:"owner-room",title:"Friends",language:"Telugu",category:"RADIO",status:"LIVE",interestIds:[]};
 assert.deepEqual(parseRadioEditorCapability(owned),{state:"legacy",owned});
 for(const response of [parseRadioEditorCapability(null),parseRadioEditorCapability({editorVersion:1}),parseRadioEditorCapability({editorVersion:1,currentRoom:{...owned,interestIds:undefined}}),radioEditorFailure(400),radioEditorFailure(401),radioEditorFailure(404),radioEditorFailure(500),radioEditorFailure(undefined)]){
  assert.notEqual(response.state,"ready");
  assert.equal(radioEditorCanSubmit(response,true,true,true,false,false),false);
 }
 assert.equal(radioEditorCanSubmit(parseRadioEditorCapability({editorVersion:1,currentRoom:null}),true,true,true,false,false),true);
 assert.equal(radioEditorCanSubmit(parseRadioEditorCapability({editorVersion:1,currentRoom:owned}),true,true,true,false,false),true);
 assert.equal(radioEditorCanSubmit(parseRadioEditorCapability({editorVersion:1,currentRoom:null}),true,false,true,false,false),false);
});
test("independent real catalogues remain usable while owner capability fails closed",()=>{
 const form=readFileSync(new URL("../src/RadioRoomCreateForm.tsx",import.meta.url),"utf8");
 assert.doesNotMatch(form,/Promise\.all/);
 assert.match(form,/getLanguageCatalogue\(target\)\.then/);
 assert.match(form,/getInterestCatalogue\(target\)\.then/);
 assert.match(form,/getRadioRoomEditorCapability\(target\)\.then/);
 assert.match(form,/radio-editor-capability/);
 assert.match(form,/Room editing requires the latest server/);
 assert.match(form,/disabled=\{!canSubmit\}/);
 assert.match(form,/languageLoad.state==="ready"\?selectedRoomLanguage/);
});

test("unsupported known version/missing route is legacy, but malformed and transient responses are retryable unknown",()=>{
 assert.equal(parseRadioEditorCapability({editorVersion:2,currentRoom:null}).state,"legacy");
 assert.equal(parseRadioEditorCapability({unexpected:true}).state,"unknown");
 assert.equal(radioEditorFailure(404).state,"legacy");
 for(const status of [400,401,403,500,503,undefined])assert.equal(radioEditorFailure(status).state,"unknown");
 const form=readFileSync(new URL("../src/RadioRoomCreateForm.tsx",import.meta.url),"utf8");
 assert.match(form,/capability\?\.state==="unknown"\?<Pressable testID="radio-owner-retry"/);
 assert.match(form,/setLanguageAttempt\(value=>value\+1\)/);
 assert.match(form,/setInterestAttempt\(value=>value\+1\)/);
});
test("interest dropdown searches backend names, caps five selections and permits deselection or clear",()=>{
 const catalog=["Music","Sports","Food","Travel","Movies","Art"].map((displayName,i)=>({id:String(i),code:String(i),displayName}));
 let picked=[];
 for(const option of catalog)picked=toggleRadioInterest(picked,option.id,catalog);
 assert.equal(picked.length,MAX_RADIO_INTERESTS);
 assert.deepEqual(radioInterestNames(picked,catalog),["Music","Sports","Food","Travel","Movies"]);
 assert.deepEqual(toggleRadioInterest(picked,"forged",catalog),picked);
 picked=toggleRadioInterest(picked,"0",catalog);
 assert.equal(picked.includes("0"),false);
 picked=toggleRadioInterest(picked,"5",catalog);
 assert.equal(picked.includes("5"),true);
 assert.deepEqual(searchRadioInterests(catalog,"music",[]).map(x=>x.id),["0"]);
 assert.equal(searchRadioInterests(catalog,"music",["5"])[0].id,"5");
 assert.deepEqual(radioInterestNames([],catalog),[]);
 const form=readFileSync(new URL("../src/RadioRoomCreateForm.tsx",import.meta.url),"utf8");
 assert.match(form,/testID="radio-interest-picker"/);
 assert.match(form,/interestExpanded\?<View testID="radio-interest-options"/);
 assert.match(form,/testID="radio-interest-clear"/);
 assert.match(form,/interestNames.join\(", "\)/);
});
