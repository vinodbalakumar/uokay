import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { publicProfileAbout, publicProfileAvailability, publicProfileCallEnabled } from "../src/connect-profile-state.ts";
import { translateMessage } from "../src/localization-catalog.ts";

const online={presence:"AVAILABLE",online:true,audioCallsEnabled:true,videoCallsEnabled:false};

test("Public profile only enables eligible actual modes, never stale/busy/unknown or unsupported caller",()=>{
  assert.equal(publicProfileCallEnabled(online,"AUDIO",["AUDIO","VIDEO"],false),true);
  assert.equal(publicProfileCallEnabled(online,"VIDEO",["AUDIO","VIDEO"],false),false);
  const videoOnly={...online,audioCallsEnabled:false,videoCallsEnabled:true};
  assert.equal(publicProfileCallEnabled(videoOnly,"VIDEO",["AUDIO","VIDEO"],false),true);
  assert.equal(publicProfileCallEnabled(videoOnly,"AUDIO",["AUDIO","VIDEO"],false),false);
  assert.equal(publicProfileCallEnabled(online,"AUDIO",["AUDIO"],false,true,true),false);
  assert.equal(publicProfileCallEnabled(online,"AUDIO",["VIDEO"],false),false);
  assert.equal(publicProfileCallEnabled(online,"AUDIO",["AUDIO"],true),false);
  assert.equal(publicProfileCallEnabled(online,"AUDIO",["AUDIO"],false,false),false);
  for(const presence of ["BUSY","OFFLINE","AWAY","DO_NOT_DISTURB","UNKNOWN"]) assert.equal(publicProfileCallEnabled({...online,presence},"AUDIO",["AUDIO"],false),false);
  assert.equal(publicProfileCallEnabled({...online,online:false},"AUDIO",["AUDIO"],false),false);
});

test("Status labels reflect actual presence and unknown on stale/failure",()=>{
  assert.deepEqual(publicProfileAvailability(online),{label:"Online",presence:"AVAILABLE"});
  assert.deepEqual(publicProfileAvailability({...online,online:false}),{label:"Offline",presence:"OFFLINE"});
  assert.deepEqual(publicProfileAvailability({...online,presence:"BUSY"}),{label:"Busy",presence:"BUSY"});
  assert.deepEqual(publicProfileAvailability(online,false),{label:"Status unavailable",presence:"UNKNOWN"});
  assert.deepEqual(publicProfileAvailability(online,true,true),{label:"Blocked",presence:"UNKNOWN"});
});

test("Public person UI uses real profile, original logo, consistent accessible actions, opt-in location only",()=>{
  const screen=readFileSync(new URL("../src/PublicPersonProfile.tsx",import.meta.url),"utf8");
  assert.match(screen,/<UOkayLogo width=\{104\} height=\{42\}/);
  assert.match(screen,/imageUri=\{p.avatarUrl\} fallbackImageUri=\{p.defaultAvatar\?\.assetKey\}/);
  assert.match(screen,/p.nickname/);
  assert.match(screen,/publicLocationPresentation\(p.showLocation, p.locationName, false\)/);
  assert.match(screen,/publicProfileCallEnabled\(p, mode, props.callerModes, props.busy, props.fresh, props.blocked\)/);
  assert.match(screen,/disabled=\{!active\} onPress=\{\(\)=>props.onCall\(mode\)\}/);
  assert.match(screen,/callTarget:\{[^\n]*minHeight:sizes.touchTarget/);
  assert.match(screen,/favourite:\{[^\n]*minHeight:sizes.touchTarget/);
  assert.match(screen,/rowAction:\{[^\n]*minHeight:sizes.touchTarget/);
  assert.match(screen,/props.favourite\?"heart":"heart-outline"/);
  assert.match(screen,/\{publicProfileAbout\(p.bio\)\}/);
  assert.doesNotMatch(screen,/phoneE164|dateOfBirth|coordinates|latitude|longitude|fake|placeholder/i);
});

test("Blank public About uses the exact display-only fallback and preserves custom member content",()=>{
  for(const value of [null, undefined, "", "   ", "\t\n", "\u00a0"]) assert.equal(publicProfileAbout(value), "Every conversation starts with a hello.");
  assert.equal(publicProfileAbout("  I enjoy music and cooking.  "), "I enjoy music and cooking.");
  assert.match(translateMessage(publicProfileAbout(null), "hi"), /[\u0900-\u097f]/);
  assert.match(translateMessage(publicProfileAbout(null), "te"), /[\u0c00-\u0c7f]/);
  assert.equal(publicProfileAbout("తెలుగు మాట్లాడుతాను"), "తెలుగు మాట్లాడుతాను");
  const screen=readFileSync(new URL("../src/PublicPersonProfile.tsx",import.meta.url),"utf8");
  const app=readFileSync(new URL("../App.tsx",import.meta.url),"utf8");
  assert.match(screen, /<Text accessibilityRole="header" style=\{styles.sectionTitle\}>About<\/Text><Text translateContent=\{!p.bio\?\.trim\(\)\} style=\{styles.bio\}>\{publicProfileAbout\(p.bio\)\}<\/Text>/);
  assert.doesNotMatch(screen,/updateProfile|patch.bio/);
  assert.doesNotMatch(app,/publicProfileAbout/);
  assert.match(app,/patch.bio = bio.trim\(\) \|\| null/);
});

test("Home Favorites and other real entry points preserve origin, server state, explicit actions",()=>{
  const app=readFileSync(new URL("../App.tsx",import.meta.url),"utf8");
  assert.match(app,/<HomeFavouritesRail[^\n]*openPerson\(profile,"home",profile.featuredCelebrity !== true\)/);
  assert.match(app,/openPerson\(profile,"discover"\)/);
  assert.match(app,/openPerson\(profile,"history",sessionsInitialTab==="favourites"\)/);
  assert.match(app,/openPerson\(profile,"friends"\)/);
  assert.match(app,/onBack=\{\(\) => setScreen\(personReturnScreen\)\}/);
  assert.match(app,/if \(action === "person-return"\) \{ setScreen\(personReturnScreen\)/);
  assert.match(app,/favouritesState.items.find\(row => row.id === person.id\)/);
  assert.match(app,/Date.now\(\) - favouritesState.loadedAt <= HOME_FAVOURITES_MAX_AGE_MS/);
  assert.match(app,/toggleConnectFavourite\(displayPerson\)/);
  assert.match(app,/if \(displayPerson && personFresh && !personBlocked\) void callProfile\(displayPerson, mode\)/);
  assert.match(app,/startReport\(displayPerson\)/);
  assert.match(app,/block\(displayPerson\)/);
});

test("Celebrity stamp is exact explicit server classification only, not creator approval or identity",()=>{
  const contracts=readFileSync(new URL("../../../packages/contracts/src/index.ts",import.meta.url),"utf8");
  assert.match(contracts,/admin-approved creator application. No verification or schedule is implied/);
  const screen=readFileSync(new URL("../src/PublicPersonProfile.tsx",import.meta.url),"utf8");
  assert.match(screen,/p.celebrityApproved === true \|\| p.featuredCelebrity === true\) && props.fresh && !props.blocked/);
  assert.match(screen,/accessibilityLabel="Celebrity"/);
  assert.doesNotMatch(screen,/checkmark-circle|verified celebrity|identity verified|creatorApplication|qaTemporary/i);
});

test("One confirmed Following control uses a check; only explicit Unfollow confirmation mutates the server",()=>{
  const screen=readFileSync(new URL("../src/PublicPersonProfile.tsx",import.meta.url),"utf8");
  const app=readFileSync(new URL("../App.tsx",import.meta.url),"utf8");
  assert.equal((screen.match(/testID="public-person-follow"/g)??[]).length,1);
  assert.doesNotMatch(screen,/Following[^"\n]*Unfollow"|person-remove-outline/);
  assert.match(screen,/accessibilityLabel=\{following\?"Following":"Follow"\}/);
  assert.match(screen,/following\?<Ionicons name="checkmark"/);
  assert.match(screen,/function pressFollow\(\)\{if\(followDisabled\)return;if\(following\)\{setConfirmUnfollow\(true\);return;\}void updateFollow\(true\);\}/);
  assert.match(screen,/confirmUnfollow&&following&&!props.blocked\?<View testID="public-person-unfollow-confirmation"/);
  assert.match(screen,/testID="public-person-unfollow-cancel"[^\n]*onPress=\{\(\)=>setConfirmUnfollow\(false\)\}/);
  assert.match(screen,/testID="public-person-unfollow-confirm"[^\n]*onPress=\{\(\)=>void updateFollow\(false\)\}/);
  assert.match(screen,/if\(!next&&!confirmUnfollow\)return;/);
  assert.match(screen,/scope\.working\|\|followDisabled/);
  assert.match(screen,/await setMemberFollow\(props.session,scope.id,next\);if\(scopeRef.current===scope\)setFollow\(\{id:scope.id,accountId:scope.accountId,following:r.isFollowing\}\)/);
  assert.match(screen,/catch\{if\(scopeRef.current===scope\)setFollowError\("Could not update follow. Try again."\);\}/);
  assert.match(screen,/unfollowChoice:\{minHeight:sizes.touchTarget,minWidth:sizes.touchTarget/);
  assert.match(app,/onProfile=\{profile => openPerson\(profile,"history",sessionsInitialTab==="favourites"\)\}/);
  assert.match(app,/const personPage = <PublicPersonProfile/);
  for(const key of ["Following","Follow","Unfollow","Cancel","Unfollow this person?"]){
    assert.match(translateMessage(key,"hi"),/[\u0900-\u097f]/);
    assert.match(translateMessage(key,"te"),/[\u0c00-\u0c7f]/);
  }
});
