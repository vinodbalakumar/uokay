import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {groupCommunityStories,mergeCommunityPosts,communityShareMessage,communityErrorIsUnavailable} from "../src/community-feed-model.ts";

const now=Date.parse("2026-12-25T00:00:00Z");
const story=(id,authorId,publishedAt,expiresAt)=>({id,authorId,kind:"STORY",publishedAt,expiresAt});
const post=(id,publishedAt,liked=false)=>({id,kind:"POST",publishedAt,liked});
test("one story avatar per followed author, expired and invalid stories excluded, chronological viewer",()=>{
 const groups=groupCommunityStories([
  story("b","a","2026-12-24T17:00:00Z","2026-12-25T17:00:00Z"),
  story("a","a","2026-12-24T16:00:00Z","2026-12-25T16:00:00Z"),
  story("c","other","2026-12-24T12:00:00Z","2026-12-25T12:00:00Z"),
  story("expired","expired","2026-12-23T10:00:00Z","2026-12-24T10:00:00Z"),
  story("invalid","invalid","2026-12-24T10:00:00Z","bad"),
 ],now);
 assert.deepEqual(groups.map(g=>[g.authorId,g.moments.map(m=>m.id)]),[["a",["a","b"]],["other",["c"]]]);
});
test("post pagination merges by real ID without duplicate, uses new like state and latest-first ordering",()=>{
 assert.deepEqual(mergeCommunityPosts([post("a","2026-12-24T16:00:00Z")],[post("b","2026-12-24T17:00:00Z"),post("a","2026-12-24T16:00:00Z",true)]),[post("b","2026-12-24T17:00:00Z"),post("a","2026-12-24T16:00:00Z",true)]);
});
test("share text contains app link only, not follower-only captions or identifiers",()=>{
 assert.equal(communityShareMessage(),"Discover Stories and Moments from people you follow on UOkay. https://vinodbalakumar.com");
 assert.equal(communityErrorIsUnavailable(404),true);assert.equal(communityErrorIsUnavailable(403),true);assert.equal(communityErrorIsUnavailable(500),false);
});
test("native feed uses actual authenticated calls and explicit share, never synthetic QA fixtures",()=>{
 const screen=fs.readFileSync(new URL("../src/CommunityFeedScreen.tsx",import.meta.url),"utf8");
 assert.match(screen,/getCommunityFeed\(session/);
 assert.match(screen,/<ScrollView horizontal/);
 assert.match(screen,/<FlatList/);
 assert.match(screen,/setCommunityMomentLike\(session/);
 assert.match(screen,/Share\.share\(\{message:communityShareMessage\(\)\}\)/);
 assert.match(screen,/Submitted for review/);
 assert.doesNotMatch(screen,/qa-sunset|synthetic|feed_qa/);
});
