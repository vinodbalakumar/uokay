import test from "node:test";
import assert from "node:assert/strict";
import { radioRoomJoinNotice } from "../src/radio-room-activity.ts";

const member = (id,nickname)=>({user:{id,nickname}});

test("room activity notices only members newly present in the server snapshot",()=>{
  const previous=new Set(["host","self","stayed"]);
  assert.equal(radioRoomJoinNotice(previous,[member("host","Host"),member("self","Me"),member("stayed","Ari"),member("new","Rohit")],"self"),"Rohit joined live!");
  assert.equal(radioRoomJoinNotice(previous,[member("host","Host"),member("self","Me"),member("stayed","Ari")],"self"),"");
});

test("bulk membership notices use the actual count and never include the local viewer",()=>{
  assert.equal(radioRoomJoinNotice(new Set(["host"]),[member("host","Host"),member("self","Me"),member("a","A"),member("b","B")],"self"),"A and B joined live!");
  assert.equal(radioRoomJoinNotice(new Set(["host"]),[member("host","Host"),member("a","A"),member("b","B"),member("c","C")],"self"),"3 people joined live!");
});
