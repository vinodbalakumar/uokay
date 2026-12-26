import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { FavouritesStore, EMPTY_SNAPSHOT, peerPresenceAt, withCanonicalPeerPresence } from "../src/favourites-store-core.ts";
import { homeFavouritesView } from "../src/home-favourites-model.ts";
import { favouriteReadyToTalk, sessionCallEnabled } from "../src/sessions-model.ts";
const profile = (id, presence="UNKNOWN") => ({id,nickname:id,presence,online:true});
const session = id => ({user:{id}});
const deferred = () => { let resolve,reject; const promise=new Promise((yes,no)=>{resolve=yes;reject=no;}); return {promise,resolve,reject}; };
const api = getFavourites => ({getFavourites,addFavourite:async()=>({added:true,alreadyAdded:false}),removeFavourite:async()=>({removed:true,alreadyRemoved:false}),updateFavouriteOnlinePreference:async(_,enabled)=>({enabled})});
const response = items=>({items,notifyWhenOnline:false});
const now=Date.now();

test("Home loading, explicit empty, success and failed/stale data stay distinct",()=>{
  const base={...EMPTY_SNAPSHOT,userId:"owner"};
  assert.equal(homeFavouritesView(base,"owner",now).kind,"loading");
  assert.equal(homeFavouritesView({...base,loadedAt:now},"owner",now).kind,"empty");
  const ready={...base,loadedAt:now,items:[profile("f","AVAILABLE")],favouriteIds:new Set(["f"])};
  assert.equal(homeFavouritesView(ready,"owner",now).kind,"ready");
  assert.deepEqual(homeFavouritesView({...ready,error:true},"owner",now),{kind:"error",items:[]});
  assert.deepEqual(homeFavouritesView(ready,"owner",now+60001),{kind:"error",items:[]});
  assert.deepEqual(homeFavouritesView(ready,"other",now),{kind:"loading",items:[]});
});

test("Home shows only authenticated favourite list's real identities and presence, dedup capped",()=>{
  const rows=[profile("owner"),profile("not-saved"),profile("x","UNKNOWN"),profile("x","AVAILABLE"),...Array.from({length:12},(_,i)=>profile(String(i),"BUSY"))];
  const view=homeFavouritesView({...EMPTY_SNAPSHOT,userId:"owner",loadedAt:now,items:rows,favouriteIds:new Set(rows.filter(x=>x.id!=="not-saved").map(x=>x.id))},"owner",now);
  assert.equal(view.items.length,8);
  assert.equal(view.items[0].id,"x");
  assert.equal(view.items[0].presence,"UNKNOWN");
  assert.equal(view.items[1].presence,"BUSY");
  assert.ok(!view.items.some(x=>x.id==="owner"||x.id==="not-saved"));
});

test("store coalesces same-session reads and rejects out-of-order old account/logout results",async()=>{
  const first=deferred(),second=deferred(),third=deferred();
  let count=0;
  const store=new FavouritesStore(api(()=>[first,second,third][count++].promise));
  store.setActiveUser("A");
  const a=store.load(session("A")); const duplicate=store.load(session("A"));
  assert.equal(count,1);
  store.setActiveUser("B"); const b=store.load(session("B"));
  store.setActiveUser(null); store.setActiveUser("A"); const again=store.load(session("A"));
  first.resolve(response([profile("oldA")])); await a; await duplicate;
  second.resolve(response([profile("oldB")])); await b;
  assert.equal(store.getSnapshot().userId,"A");
  assert.deepEqual(store.getSnapshot().items,[]);
  third.resolve(response([profile("currentA")])); await again;
  assert.equal(store.getSnapshot().items[0].id,"currentA");
  await store.load(session("B")); assert.equal(count,3);
});

test("failed refresh remains hidden while retry runs, then a successful response recovers", async()=>{
  const delayed=deferred();
  let calls=0;
  const store=new FavouritesStore(api(async()=>{ if (++calls===1) return response([profile("f","AVAILABLE")]); if(calls===2) throw new Error("offline"); return delayed.promise; }));
  store.setActiveUser("A"); await store.load(session("A"));
  assert.equal(homeFavouritesView(store.getSnapshot(),"A",Date.now()).kind,"ready");
  await store.load(session("A"));
  assert.equal(homeFavouritesView(store.getSnapshot(),"A",Date.now()).kind,"error");
  const retry=store.load(session("A"));
  assert.equal(homeFavouritesView(store.getSnapshot(),"A",Date.now()).kind,"error");
  delayed.resolve(response([])); await retry;
  assert.equal(homeFavouritesView(store.getSnapshot(),"A",Date.now()).kind,"empty");
});

test("old mutation and notification response cannot rebind a new account",async()=>{
  const pending=deferred(),preference=deferred();
  const store=new FavouritesStore({...api(async()=>response([])),addFavourite:()=>pending.promise,updateFavouriteOnlinePreference:()=>preference.promise});
  store.setActiveUser("A");
  const added=store.add(session("A"),"f"), pref=store.setNotifyWhenOnline(session("A"),true);
  store.setActiveUser("B"); await store.load(session("B"));
  pending.resolve({added:true,alreadyAdded:false}); preference.resolve({enabled:true});
  await assert.rejects(added,/session changed/); await assert.rejects(pref,/session changed/);
  assert.equal(store.getSnapshot().userId,"B");
  assert.deepEqual(store.getSnapshot().items,[]);
  assert.equal(store.getSnapshot().notifyWhenOnline,false);
});

test("Home section directly follows Explore Rooms; navigation reuses favourites tab and profile, never calls",()=>{
  const app=readFileSync(new URL("../App.tsx",import.meta.url),"utf8");
  const rail=readFileSync(new URL("../src/HomeFavouritesRail.tsx",import.meta.url),"utf8");
  const explore=app.indexOf(">Explore Rooms</Text>");
  const roomRail=app.indexOf("</ScrollView>",explore);
  const favourites=app.indexOf("<HomeFavouritesRail",roomRail);
  const celebrity=app.indexOf(">Celebrity Connect</Text>",favourites);
  assert.ok(explore<roomRail && roomRail<favourites && favourites<celebrity);
  assert.match(app,/onViewAll=\{openFavouritesFromPush\}/);
  assert.match(app,/setSessionsInitialTab\("favourites"\);\s*setScreen\("history"\)/);
  assert.match(app,/onOpenProfile=\{profile => \{ if \(sessionRef.current\?\.user.id !== session.user.id\) return; openPerson\(profile,"home",profile.featuredCelebrity !== true\)/);
  assert.match(rail,/online=\{presence === "AVAILABLE"\}/);
  assert.match(rail,/presenceLabel\(presence\)/);
  assert.match(rail, /favouriteReadyToTalk\(profile, sessionCallEnabled/);
  assert.match(rail, /<FavouriteReadyBadge reducedMotion=\{reducedMotion\} compact/);
  assert.doesNotMatch(rail,/callProfile|onCall=|addFavourite\(|getContacts|Math.random/);
  assert.match(app, /<HomeFavouritesRail[^\n]*caller=\{session.user\}[^\n]*callAvailable=/);
});

test("newer discovery online observation immediately replaces stale favorite offline for the exact peer without changing membership", async () => {
  const saved = { ...profile("dug", "OFFLINE"), online:false, audioCallsEnabled:true, videoCallsEnabled:false };
  const store = new FavouritesStore(api(async()=>response([saved])));
  const owner = session("owner");
  store.setActiveUser("owner");
  await store.load(owner);
  assert.equal(withCanonicalPeerPresence(saved, store.getSnapshot()).presence, "OFFLINE");
  const ticket = store.beginPresence(owner, "discovery");
  store.recordPresence(ticket, [{...saved,presence:"AVAILABLE",online:true,audioCallsEnabled:true,videoCallsEnabled:false}, profile("stranger","AVAILABLE")]);
  const observed = withCanonicalPeerPresence(saved, store.getSnapshot());
  assert.equal(observed.presence, "AVAILABLE");
  assert.equal(observed.online, true);
  assert.equal(observed.audioCallsEnabled,true);
  assert.equal(observed.videoCallsEnabled,false);
  assert.equal(withCanonicalPeerPresence(saved,store.getSnapshot(),Date.now(),false).presence,"UNKNOWN");
  assert.equal(withCanonicalPeerPresence(saved,store.getSnapshot(),Date.now(),false).audioCallsEnabled,false);
  assert.equal(peerPresenceAt(store.getSnapshot(),"dug"),ticket.startedAt);
  const stamp=peerPresenceAt(store.getSnapshot(),"dug");
  const caller={audioCallsEnabled:true,videoCallsEnabled:true};
  assert.equal(favouriteReadyToTalk(observed, sessionCallEnabled(observed,caller,"AUDIO",true),false,true,stamp),true);
  assert.equal(favouriteReadyToTalk(observed, sessionCallEnabled(observed,{audioCallsEnabled:false,videoCallsEnabled:true},"VIDEO",true),false,true,stamp),false);
  assert.deepEqual([...store.getSnapshot().favouriteIds],["dug"]);
  assert.equal(homeFavouritesView(store.getSnapshot(),"owner",Date.now()).items.length,1);
  // A separate legacy Recents response does not turn a known profile UNKNOWN.
  store.recordPresence(store.beginPresence(owner,"history"),[{...saved,presence:"UNKNOWN",online:false}]);
  assert.equal(withCanonicalPeerPresence(saved,store.getSnapshot()).presence,"AVAILABLE");
  // A newer actual offline favorite response overrides discovery immediately.
  await store.load(owner);
  assert.equal(withCanonicalPeerPresence(saved,store.getSnapshot()).presence,"OFFLINE");
});

test("late responses, expired observations and failures cannot restore stale availability or another session",async()=>{
  const owner=session("owner");
  const online={...profile("dug","AVAILABLE"),audioCallsEnabled:true,videoCallsEnabled:true};
  const offline={...online,presence:"OFFLINE",online:false};
  const store=new FavouritesStore(api(async()=>response([online])));
  store.setActiveUser("owner");
  const old=store.beginPresence(owner,"discovery"), newer=store.beginPresence(owner,"favourites");
  store.recordPresence(newer,[offline]);
  store.recordPresence(old,[online]);
  assert.equal(withCanonicalPeerPresence(online,store.getSnapshot()).presence,"OFFLINE");
  const good=store.beginPresence(owner,"discovery");
  store.recordPresence(good,[online]);
  assert.equal(withCanonicalPeerPresence(offline,store.getSnapshot()).presence,"AVAILABLE");
  store.failPresence(newer);
  assert.equal(withCanonicalPeerPresence(offline,store.getSnapshot()).presence,"AVAILABLE");
  const failure=store.beginPresence(owner,"discovery");
  store.failPresence(failure);
  const invalid=withCanonicalPeerPresence(online,store.getSnapshot());
  assert.equal(invalid.presence,"UNKNOWN");
  assert.equal(invalid.audioCallsEnabled,false);
  assert.equal(invalid.videoCallsEnabled,false);
  const again=store.beginPresence(owner,"favourites");
  store.recordPresence(again,[online]);
  assert.equal(withCanonicalPeerPresence(online,store.getSnapshot(),again.startedAt+45001).presence,"UNKNOWN");
  store.expirePresence(again.startedAt+45001);
  assert.equal(peerPresenceAt(store.getSnapshot(),"dug"),null);
  store.setActiveUser(null);store.setActiveUser("owner");
  store.recordPresence(again,[online]);
  assert.equal(withCanonicalPeerPresence(online,store.getSnapshot()).presence,"UNKNOWN");
});

test("actual Home, Connect, profile and both Sessions lists use one exact-ID presence observation source",()=>{
  const app=readFileSync(new URL("../App.tsx",import.meta.url),"utf8");
  const rail=readFileSync(new URL("../src/HomeFavouritesRail.tsx",import.meta.url),"utf8");
  const sessions=readFileSync(new URL("../src/SessionsScreen.tsx",import.meta.url),"utf8");
  const badge=readFileSync(new URL("../src/FavouriteReadyBadge.tsx",import.meta.url),"utf8");
  assert.match(app,/favouritesStore.recordPresence\(presenceTicket, deduped\)/);
  assert.match(app,/favouritesStore.failPresence\(presenceTicket\)/);
  assert.match(app,/const canonicalProfiles = profiles.map\(profile => withCanonicalPeerPresence\(profile, favouritesState\)\)/);
  assert.match(app,/profiles=\{canonicalProfiles\}/);
  assert.match(app,/\[...canonicalProfiles, ...offlineProfiles\]/);
  assert.match(app,/withCanonicalPeerPresence\(basePerson, favouritesState\)/);
  assert.match(rail,/withCanonicalPeerPresence\(member, snapshot, now\)/);
  assert.match(rail,/false, active, peerPresenceAt\(snapshot, profile.id, now\), now/);
  assert.match(sessions,/favouritesState.items.map\(profile => withCanonicalPeerPresence\(profile, favouritesState\)\)/);
  assert.match(sessions,/withCanonicalPeerPresence\(item.participant, favouritesState/);
  assert.match(sessions,/favouritesStore.recordPresence\(presenceTicket, result.items.flatMap/);
  assert.match(badge,/if \(reducedMotion\) return/);
  assert.match(badge,/setInterval\(\(\) => \{ greeting.reset\(\); greeting.start\(\); \}, 6500\)/);
  assert.match(badge,/clearInterval\(replay\); greeting.stop/);
});

test("premium Home rail uses real portrait cards and shared presence with an eligibility-only accent", () => {
  const rail=readFileSync(new URL("../src/HomeFavouritesRail.tsx",import.meta.url),"utf8");
  assert.match(rail,/name="heart" size=\{18\} color=\{colors.primaryButton\}/);
  assert.match(rail,/viewAll: \{ minHeight: sizes.touchTarget/);
  assert.match(rail,/viewAllPill: \{ backgroundColor: colors.blueSurface/);
  assert.match(rail,/<ProfileAvatar imageUri=\{profile.avatarUrl\} fallbackImageUri=\{profile.defaultAvatar\?\.assetKey\}[^\n]*variant="portrait"/);
  assert.match(rail,/testID="home-favourite-profile" style=\{\(\{ pressed \}\) => \[styles.person, ready && styles.personReady, pressed && styles.personPressed\]\}/);
  assert.match(rail,/personReady: \{ borderColor: colors.pinkBorder, backgroundColor: colors.pinkSurfaceSoft \}/);
  assert.match(rail,/personNameSlot: \{ minHeight: 20/);
  assert.match(rail,/presence: \{ minHeight: 20/);
  assert.match(rail,/\{ready \? <FavouriteReadyBadge reducedMotion=\{reducedMotion\} compact \/> : null\}/);
  assert.match(rail,/if \(homeFavouritesView\(snapshot, sessionUserId, Date.now\(\)\).kind === "ready"\) onOpenProfile\(profile\)/);
});
