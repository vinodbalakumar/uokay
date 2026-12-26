import assert from "node:assert/strict";
import test from "node:test";
import {readFileSync} from "node:fs";
import {getConversationStarters, STARTER_LANGUAGES, STARTER_TOPICS, STARTER_MOODS} from "../src/conversation-starters.ts";
import {androidBackAction} from "../src/android-back-navigation.ts";
const read = path => readFileSync(new URL(path, import.meta.url),"utf8");

test("starters require explicit supported language, interest and mood",()=>{
  for(const args of [[null,null,null],["en","music",null],["te","unknown","warm"],["auto","food","playful"],["hi","travel","__proto__"],[{},["music"],"warm"]])
    assert.deepEqual(getConversationStarters(...args),[]);
});
test("all supported combinations provide two unique relevant curated questions in the selected language",()=>{
  const sets=new Set();
  for(const language of STARTER_LANGUAGES)for(const topic of STARTER_TOPICS)for(const mood of STARTER_MOODS){
    const prompts=getConversationStarters(language.id,topic.id,mood.id);
    assert.equal(prompts.length,2);
    assert.notEqual(prompts[0],prompts[1]);
    for(const prompt of prompts){
      assert.ok(prompt.endsWith("?"));
      assert.ok(prompt.length>15);
      assert.equal(/[\u0900-\u097f]/.test(prompt),language.id==="hi");
      assert.equal(/[\u0c00-\u0c7f]/.test(prompt),language.id==="te");
    }
    sets.add(prompts.join("|"));
    assert.deepEqual(getConversationStarters(language.id,topic.id,mood.id),prompts);
  }
  assert.equal(sets.size,36);
});
test("existing game entry offers the new local feature without replacing the game or contacting anyone",()=>{
  const screen=read("../src/ConversationGames.tsx"), starter=read("../src/ConversationStarters.tsx");
  assert.match(screen,/tool === "starters" \? <ConversationStarters \/>/);
  assert.match(screen,/drawPromptIndex/);
  assert.match(screen,/setTool\("game"\)/);
  assert.match(starter,/useState<StarterLanguage \| null>\(null\)/);
  assert.match(starter,/useState<StarterTopic \| null>\(null\)/);
  assert.match(starter,/useState<StarterMood \| null>\(null\)/);
  assert.match(starter,/curated suggestions, not AI-generated messages/);
  assert.match(starter,/setSelected\(index\)/);
  assert.match(starter,/translateContent=\{false\} selectable/);
  assert.match(starter,/Your selections stay on this device/);
  assert.match(starter,/minHeight:sizes.touchTarget/);
  assert.doesNotMatch(starter,/from ".+\/services\/|fetch\(|sendMessage\(|startCall\(|requestPayment|purchase\(|AsyncStorage|Clipboard\./);
  const app=read("../App.tsx");
  assert.match(app,/<ConversationGames onBack=/);
});

test("Connect exposes exactly one accessible entry whose action opens the existing tool and returns to Connect",()=>{
  const app=read("../App.tsx"), connect=read("../src/ConnectScreen.tsx"), screen=read("../src/ConversationGames.tsx");
  const entry=connect.match(/<Pressable testID="connect-conversation-starters"[^>]*>[\s\S]*?<\/Pressable>/g);
  assert.equal(entry?.length,1);
  assert.match(entry[0],/accessibilityRole="button" onPress=\{props.onOpenConversationStarters\}/);
  assert.match(entry[0],/>Conversation starters<\/Text>/);
  assert.match(connect,/conversationEntry: \{[^}]*minHeight: sizes.touchTarget/);
  assert.equal((app.match(/setScreen\("games"\)/g)??[]).length,1);
  assert.match(app,/onOpenConversationStarters=\{\(\) => setScreen\("games"\)\}/);
  assert.match(app,/games: session \? <ConversationGames onBack=\{\(\) => setScreen\("discover"\)\} \/> : welcome/);
  assert.match(app,/const activeTabKey: Tab = screen === "games" \? "discover"/);
  assert.match(app,/const showTabBar = [^;]+screen === "games";/);
  assert.match(screen,/accessibilityLabel="Go back" onPress=\{onBack\}/);
  assert.doesNotMatch(entry[0],/onCall|onMatch|sendMessage|onOpenWaitingRoom/);
  assert.equal(androidBackAction("games"),"discover");
  assert.equal(androidBackAction("games","ACTIVE"),"discover");
  assert.equal(androidBackAction("games","RINGING"),"call");
});
