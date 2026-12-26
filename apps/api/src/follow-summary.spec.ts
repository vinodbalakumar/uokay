import {describe,it,expect,jest} from "@jest/globals";
import {SocialService} from "./social.service.js";
import {readFileSync} from "node:fs";
const member={id:"peer",nickname:"Telugu host",dateOfBirth:new Date("1990-01-01"),avatarUrl:null,bio:null,languages:["Telugu"],interests:[],lastSeenAt:null,callAvailability:null,gender:null,audioCallsEnabled:false,videoCallsEnabled:false,defaultAvatarId:null};
function fixture(active=true){
 const count=jest.fn(async(_args:unknown)=>3);
 const findMany=jest.fn(async(_args:unknown)=>[{creator:member,follower:member}]);
 const tx={user:{findFirst:async()=>active?{id:"me"}:null},userBlock:{findMany:async()=>[{blockerId:"me",blockedId:"blocked"},{blockerId:"blocked2",blockedId:"me"}]},creatorFollow:{count,findMany}};
 return {service:new SocialService({$transaction:async(fn:(value:typeof tx)=>unknown)=>fn(tx)} as never),count,findMany};
}
describe("owner follow summaries and lists",()=>{
 it("counts only actual directional active, mutually unblocked members",async()=>{
  const {service,count}=fixture();
  await expect(service.followSummary("me")).resolves.toEqual({following:3,followers:3});
  expect(count).toHaveBeenCalledWith({where:{followerId:"me",creatorId:{notIn:["me","blocked","blocked2"]},creator:{status:"ACTIVE"}}});
  expect(count).toHaveBeenCalledWith({where:{creatorId:"me",followerId:{notIn:["me","blocked","blocked2"]},follower:{status:"ACTIVE"}}});
 });
 it("lists owner scope with bounded pagination and only selected counterpart fields",async()=>{
  const {service,findMany,count}=fixture();
  const result=await service.followList("me","following",2,10);
  expect(result).toMatchObject({page:2,pageSize:10,total:3,items:[{id:"peer",nickname:"Telugu host",locationName:null}]});
  expect(result.items[0]).not.toHaveProperty("phoneE164");
  expect(findMany).toHaveBeenCalledWith(expect.objectContaining({skip:10,take:10,where:{followerId:"me",creatorId:{notIn:["me","blocked","blocked2"]},creator:{status:"ACTIVE"}}}));
  expect(count).toHaveBeenCalledWith({where:{followerId:"me",creatorId:{notIn:["me","blocked","blocked2"]},creator:{status:"ACTIVE"}}});
  await service.followList("me","followers",1,10);
  expect(findMany).toHaveBeenLastCalledWith(expect.objectContaining({where:{creatorId:"me",followerId:{notIn:["me","blocked","blocked2"]},follower:{status:"ACTIVE"}}}));
 });
 it("inactive account cannot count or browse; invalid paging rejected",async()=>{
  const {service,count}=fixture(false);
  await expect(service.followSummary("me")).rejects.toMatchObject({response:{code:"ACCOUNT_UNAVAILABLE"}});
  await expect(service.followList("me","followers",1,10)).rejects.toMatchObject({response:{code:"ACCOUNT_UNAVAILABLE"}});
  await expect(service.followList("me","following",1,51)).rejects.toMatchObject({response:{code:"FOLLOW_PAGE_INVALID"}});
  expect(count).not.toHaveBeenCalled();
 });
 it("controller derives owner from auth claims, bounds pagination and preserves the legacy overview route",()=>{
  const source=readFileSync(new URL("./social.controller.ts",import.meta.url),"utf8");
  expect(source).toMatch(/@Controller\("friends"\)\s*@UseGuards\(UserAuthGuard\)/);
  expect(source).toMatch(/this.social.followList\(user.sub,direction,clampInt\(rawPage,1,1000,1\),clampInt\(rawLimit,1,50,25\)\)/);
  expect(source).toMatch(/this.social.followSummary\(user.sub\)/);
  expect(source).toMatch(/this.social.friends\(user.sub\)/);

 });
});
