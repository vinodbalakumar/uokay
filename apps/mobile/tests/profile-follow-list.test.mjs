import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {formatFollowCount,translateMessage} from "../src/localization-catalog.ts";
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

test("follow counts use localized singular and plural without changing the server-provided number",()=>{
 assert.match(list,/total!==null\?<Text style=\{styles.note\}>\{formatFollowCount\(total\)\}/);
 for(const [total,english,hindi,telugu] of [[0,"0 people","0 लोग","0 మంది"],[1,"1 person","1 व्यक्ति","1 వ్యక్తి"],[2,"2 people","2 लोग","2 మంది"],[1234,"1,234 people","1,234 लोग","1,234 మంది"]]){
  const label=formatFollowCount(total,"en-US");
  assert.equal(label,english);assert.equal(translateMessage(label,"en"),english);
  assert.equal(translateMessage(label,"hi"),hindi);assert.equal(translateMessage(label,"te"),telugu);
 }
});
