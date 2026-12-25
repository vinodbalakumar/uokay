import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { publicProfileAvailability, publicProfileCallEnabled } from "../src/connect-profile-state.ts";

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
  assert.match(screen,/p.bio\?\.trim\(\)/);
  assert.doesNotMatch(screen,/phoneE164|dateOfBirth|coordinates|latitude|longitude|fake|placeholder/i);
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