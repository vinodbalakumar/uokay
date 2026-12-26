import {describe,it,expect,jest} from "@jest/globals";
import {hostNameKey,legacyHostNameCollisions} from "./host-name-policy.js";
import {CreatorService} from "./creator.service.js";

describe("host application reservation",()=>{
 it("normalizes Unicode compatibility characters, whitespace and common casefold forms",()=>{
  expect(hostNameKey("  ＲＪ   VINOD  🎙️ ")).toBe(hostNameKey("rj vinod 🎙️"));
  expect(hostNameKey("Straße")).toBe(hostNameKey("STRASSE"));
  expect(legacyHostNameCollisions([{id:"1",displayName:"Host X"},{id:"2",displayName:" ＨＯＳＴ  x "},{id:"3",displayName:"Host Y"}])).toEqual([{key:"host x",ids:["1","2"]}]);
 });
 it("rejects a normalized duplicate reserved legacy name, allowing no write",async()=>{
  const create=jest.fn();
  const tx={creatorApplication:{findUnique:async()=>null,findMany:async()=>[{displayName:"ＲＪ  Music",hostNameKey:null}],create}};
  const service=new CreatorService({$transaction:async(callback:(value:typeof tx)=>unknown)=>callback(tx)} as never);
  await expect(service.submitApplication("new","rj music","A valid introduction for a radio host")).rejects.toMatchObject({response:{code:"HOST_NAME_TAKEN"}});
  expect(create).not.toHaveBeenCalled();
 });
 it("persists only genuine planned catalogue data while preserving Unicode host name/title",async()=>{
  const created={id:"new",displayName:"తెలుగు 🎙️",introduction:"A valid introduction about our conversations",status:"PENDING",createdAt:new Date(),updatedAt:new Date(),plannedRoomTitle:"సంగీతం 🎵",plannedRoomLanguage:"Telugu",plannedRoomPurpose:"Talk about music and culture",plannedRoomInterestIds:["music"]};
  const create=jest.fn(async(_args:unknown)=>created);
  const tx={creatorApplication:{findUnique:async()=>null,findMany:async()=>[],create},languageMaster:{findFirst:async()=>({id:"te"})},interestMaster:{findMany:async()=>[{id:"music"}]}};
  const service=new CreatorService({$transaction:async(callback:(value:typeof tx)=>unknown)=>callback(tx)} as never);
  await expect(service.submitApplication("new",created.displayName,created.introduction,{plannedRoomTitle:created.plannedRoomTitle,plannedRoomLanguage:"Telugu",plannedRoomPurpose:created.plannedRoomPurpose,plannedRoomInterestIds:["music"]})).resolves.toMatchObject({plannedRoomTitle:created.plannedRoomTitle,plannedRoomInterestIds:["music"],status:"PENDING"});
  expect(create).toHaveBeenCalledWith({data:expect.objectContaining({hostNameKey:hostNameKey(created.displayName),plannedRoomTitle:created.plannedRoomTitle,plannedRoomInterestIds:["music"]})});
  await expect(service.submitApplication("new",created.displayName,created.introduction,{plannedRoomTitle:created.plannedRoomTitle,plannedRoomLanguage:"Telugu",plannedRoomPurpose:created.plannedRoomPurpose,plannedRoomInterestIds:["forged","music"]})).rejects.toMatchObject({response:{code:"CREATOR_HOST_PLAN_INVALID"}});
  expect(create).toHaveBeenCalledTimes(1);
 });
});
