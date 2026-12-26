import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const app=readFileSync(new URL("../App.tsx",import.meta.url),"utf8");
const list=readFileSync(new URL("../src/FollowListScreen.tsx",import.meta.url),"utf8");
test("Profile shows genuine Following and Followers and both lists open their own routes",()=>{
 const stats=app.slice(app.indexOf("profileStatsRow,(width"),app.indexOf("Manage presence. Current status"));
 assert.match(stats,/openProfileRoute\("demoWallet"\)/);
 assert.match(stats,/\["following","followers"\]/);
 assert.match(stats,/onPress=\{\(\)=>setScreen\(direction\)\}/);
 assert.match(stats,/followCounts\?followCounts\[direction\].toLocaleString\(\):followLoading\?"…":"—"/);
 assert.doesNotMatch(stats,/friendsOverview/);
 assert.match(app,/sessionRef.current\?\.user.id!==target.user.id/);
 assert.match(app,/onBack=\{\(\)=>setScreen\("profile"\)\} onOpen=\{profile=>openPerson\(profile,screen\)\}/);
 assert.match(app,/screen==="following"\|\|screen==="followers"\)setScreen\("profile"\)/);
});
test("follow lists use genuine paginated data with unavailable/empty distinction and existing profile navigation",()=>{
 assert.match(list,/getFollowList\(owner.current,direction\)/);
 assert.match(list,/getFollowList\(owner.current,direction,page\+1\)/);
 assert.match(list,/setTotal\(null\)/);
 assert.match(list,/!busy&&!error&&total===0/);
 assert.match(list,/onPress=\{\(\)=>onOpen\(profile\)\}/);
 assert.doesNotMatch(list,/setMemberFollow|startDirectCall|Math.random/);
});
