import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { PROFILE_CHILD_ROUTES, PROFILE_ROUTE_BY_ACTION, routeForProfileAction,accountChildBack,SUPPORT_PORTAL_URLS } from "../src/profile-navigation.ts";

test("each profile dashboard action has its own destination", () => {
  assert.deepEqual(PROFILE_ROUTE_BY_ACTION, {
    editProfile: "edit-profile",
    profilePhoto: "photo",
    chooseAvatar: "avatar-selection",
    demoWallet: "wallet",
    creatorHost: "host",
    gender: "gender-settings",
    showMe: "discovery-settings",
    languages: "language-settings",
    location: "location-settings",
    interests: "interest-settings",
    callAvailability: "call-settings",
  });
  for (const [action, route] of Object.entries(PROFILE_ROUTE_BY_ACTION)) {
    assert.equal(routeForProfileAction(action), route);
  }
  assert.equal(PROFILE_CHILD_ROUTES.includes("onboarding"), false);
});

test("the profile dashboard no longer sends preference buttons into onboarding", () => {
  const app = readFileSync(new URL("../App.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(app, /manageProfileSettings|setScreen\("onboarding"\).*ProfileNavigationRow/);
  for (const action of Object.keys(PROFILE_ROUTE_BY_ACTION)) {
    assert.match(app, new RegExp(`openProfileRoute\\("${action}"\\)`), `missing app integration for ${action}`);
  }
  assert.match(app, /"gender-settings": profileSettingsPage/);
  assert.match(app, /"language-settings": profileSettingsPage/);
  assert.match(app, /"location-settings": profileSettingsPage/);
  assert.match(app, /"interest-settings": profileSettingsPage/);
  assert.match(app, /"call-settings": profileSettingsPage/);
  assert.match(app, /accessibilityLabel="Go back" onPress=\{goBackFromProfile\}/);
  assert.match(app, /if \(screen === "profile"\) goBackFromProfile\(\)/);
});

test("authenticated Settings children never route back to public Welcome or Login",()=>{
 assert.equal(accountChildBack("help"),"settings");
 assert.equal(accountChildBack("privacy"),"settings");
 assert.equal(accountChildBack("blocked"),"privacy");
 assert.equal(accountChildBack("notifications"),"settings");
 assert.equal(accountChildBack("release-notes"),"settings");
 assert.equal(accountChildBack("profile"),null);
 assert.deepEqual(SUPPORT_PORTAL_URLS,{help:"https://vinodbalakumar.com/help",contact:"https://vinodbalakumar.com/contact"});
 const app=readFileSync(new URL("../App.tsx",import.meta.url),"utf8");
 const help=app.slice(app.indexOf("const helpPage ="),app.indexOf("const privacyPage"));
 assert.match(help,/testID="authenticated-help-screen"/);
 assert.match(help,/testID="help-back"[^\n]*setScreen\("settings"\)/);
 assert.match(help,/Linking.openURL\(SUPPORT_PORTAL_URLS.help\)/);
 assert.match(help,/setLegalDocument\("privacy"\)/);
 assert.doesNotMatch(help,/clearSession|logout\(|resetAuthForm|setScreen\("welcome"\)|setScreen\("auth"\)/);
 const privacy=app.slice(app.indexOf("const privacyPage"),app.indexOf("const notificationsPage"));
 assert.match(privacy,/accessibilityLabel="Back to Settings"[^\n]*setScreen\("settings"\)/);
 const blocked=app.slice(app.indexOf("const blockedAccountsPage"),app.indexOf("const page =",app.indexOf("const blockedAccountsPage")));
 assert.match(blocked,/Back to Privacy & Safety[^\n]*setScreen\("privacy"\)/);
 assert.match(app,/else if \(accountChildBack\(screen\)\) setScreen\(accountChildBack\(screen\)!\)/);
});
test("one canonical Help and Privacy menu, with profile identity and preferences preserved",()=>{
 const app=readFileSync(new URL("../App.tsx",import.meta.url),"utf8");
 const profile=app.slice(app.indexOf("label=\"My Profile\""),app.indexOf("const profilePhoto"));
 assert.doesNotMatch(profile,/label="Settings"|label="Help & Support"|label="Privacy & Safety"/);
 assert.match(profile,/label="Creator & Host"/);
 assert.match(profile,/label="Call Preferences"/);
 const settings=app.slice(app.indexOf("const settings ="),app.indexOf("const helpPage"));
 assert.match(settings,/testID="settings-help"/);
 assert.match(settings,/setScreen\("privacy"\)/);
 assert.doesNotMatch(settings,/setScreen\("blocked"\)/);
 assert.match(app,/setScreen\(sessionRef.current \? "home" : "welcome"\)/);
});
