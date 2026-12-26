import assert from "node:assert/strict";
import test from "node:test";
import {readFileSync} from "node:fs";
import {getLocalizedMessageCount,translateMessage} from "../src/localization-catalog.ts";
import {publicProfileAbout} from "../src/connect-profile-state.ts";

test("new current screen labels have real script translations, not English fallbacks",()=>{
  const labels=["Favorites","Featured Celebrity","Retry","View all","Live Room","Join Room","Follow","Following \u00b7 Unfollow","Audio call available","Call Preferences","Mute","Unmute","End call","CALL FEEDBACK","Private feedback for UOkay","Set up permissions","Not now","Approximate location while the app is open.","Microphone","Not enabled","Detect approximate location","Save changes","Search interests","Select call type","Random Audio","Random Video","Watch Video","Gifts","Send a gift","Audio output","No alternate output available.","Nearby friends","No stories right now","Every conversation starts with a hello."];
  for(const label of labels){
    for(const [locale,script] of [["hi",/[\u0900-\u097f]/u],["te",/[\u0c00-\u0c7f]/u]]){
      const value=translateMessage(label,locale);
      assert.notEqual(value,label,label+" "+locale);
      assert.match(value,script,label+" "+locale);
      assert.doesNotMatch(value,/\?{3,}/);
    }
    assert.equal(translateMessage(label,"en"),label);
  }
  for(const locale of ["hi","te"]) assert.ok(getLocalizedMessageCount(locale)>450);
});
test("known dynamic UI labels localize without altering a captured member name or digit",()=>{
  for(const lang of ["hi","te"]){
    assert.match(translateMessage("Open Casey Online, Online",lang),/Casey Online/);
    assert.match(translateMessage("12 listeners",lang),/^12 /);
    assert.notEqual(translateMessage("Camera permission status: Allowed",lang),"Camera permission status: Allowed");
    assert.match(translateMessage("This is a completely uncatalogued member biography",lang),/^This is a completely uncatalogued member biography$/);
    assert.equal(translateMessage("UOkay",lang),"UOkay");
  }
});
test("member generated data bypasses the UI catalog even if it equals a source label",()=>{
  const wrapper=readFileSync(new URL("../src/localization.tsx",import.meta.url),"utf8");
  assert.match(wrapper,/translateContent \? translateNode\(children, language\) : children/);
  const person=readFileSync(new URL("../src/PublicPersonProfile.tsx",import.meta.url),"utf8");
  const app=readFileSync(new URL("../App.tsx",import.meta.url),"utf8");
  assert.match(person,/<Text translateContent=\{false\}[^>]*>\{p.nickname\}/);
  assert.match(person,/<Text translateContent=\{!p.bio\?\.trim\(\)\}[^>]*>\{publicProfileAbout\(p.bio\)\}/);
  // A genuine biography stays member data even when its text equals a UI key.
  for(const custom of ["Favorites", "Every conversation starts with a hello."]){
    assert.equal(publicProfileAbout(custom),custom);
    assert.notEqual(translateMessage(custom,"hi"),custom);
    assert.notEqual(translateMessage(custom,"te"),custom);
  }
  for(const empty of [null,undefined,""," \t\n"]){
    const fallback=publicProfileAbout(empty);
    assert.equal(fallback,"Every conversation starts with a hello.");
    assert.notEqual(translateMessage(fallback,"hi"),fallback);
    assert.notEqual(translateMessage(fallback,"te"),fallback);
  }
  assert.match(app,/<Text translateContent=\{false\}[^>]*>\{item.body\}/);
});
