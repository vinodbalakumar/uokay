import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { colors, sizes } from "../src/theme.ts";

const sessions = readFileSync(new URL("../src/SessionsScreen.tsx", import.meta.url), "utf8");
const connect = readFileSync(new URL("../src/ConnectScreen.tsx", import.meta.url), "utf8");
const app = readFileSync(new URL("../App.tsx", import.meta.url), "utf8");
const flow = readFileSync(new URL("../../../.maestro/flows/recents-favourites-compact-ui.yaml", import.meta.url), "utf8");

test("Recents and Favourites are equal compact segmented tabs with native accessibility state", () => {
  assert.equal(sizes.button.minHeight, 48);
  assert.match(sessions, /history-tab-recents/);
  assert.match(sessions, /history-tab-favourites/);
  assert.match(sessions, /accessibilityRole="tab" accessibilityLabel=\{label\} accessibilityState=\{\{ selected: active \}\}/);
  assert.match(sessions, /tabCard: \{ flex: 1, minHeight: sizes\.button\.minHeight/);
  assert.match(sessions, /tabCardActive: \{ borderColor: colors\.primaryButton, backgroundColor: colors\.primaryButton \}/);
  assert.match(sessions, /backgroundColor: colors\.white/);
  assert.doesNotMatch(sessions, /tabCard: \{[^\n]*height:/);
});

test("Connect retains compact People heading and call touch targets without a Spin entry", () => {
  assert.doesNotMatch(connect, /connect-spin-banner|onOpenSpin|spinStatus|Spin the Wheel/);
  assert.doesNotMatch(app, /onOpenSpin=|spinStatus=\{spinStatus\}/);
  assert.match(app, /<HomeSpinBanner subtitle=\{spinBannerSubtitle\}/);
  assert.match(app, /const spinPage = <SpinWinScreen/);
  assert.match(app, /onOpenWallet=\{openWallet\}/);
  assert.match(connect, /accessibilityRole="header" style=\{styles.title\}>Making Friends Connect Room<\/Text>/);
  assert.match(connect, /testID="connect-people-heading"/);
  assert.match(connect, /feedTitle: \{[^\n]*fontSize: 18/);
  assert.match(connect, /callButton: \{[^\n]*minHeight: sizes\.touchTarget/);
  assert.match(connect, /audioButton: \{ backgroundColor: colors\.pinkSurface, borderColor: colors\.pinkBorder \}/);
  assert.match(connect, /videoButton: \{ backgroundColor: colors\.blueSurface, borderColor: colors\.blueBorder \}/);
  assert.equal(colors.pinkSurface, "#FCE5F1");
  assert.equal(colors.blueSurface, "#E6F0FF");
  assert.ok(sizes.touchTarget >= 44);
});

test("sessions call actions keep a 44 point target with restrained semantic surfaces", () => {
  assert.match(sessions, /callButton: \{ width: sizes\.touchTarget, height: sizes\.touchTarget/);
  assert.match(sessions, /audioEnabled: \{ borderColor: colors\.pinkBorder, backgroundColor: colors\.pinkSurface \}/);
  assert.match(sessions, /videoEnabled: \{ borderColor: colors\.blueBorder, backgroundColor: colors\.blueSurface \}/);
  assert.match(sessions, /Audio call \$\{profile/);
  assert.match(sessions, /Video call \$\{profile/);
});

test("bottom navigation retains existing route IDs and native tab state", () => {
  for (const key of ["home", "discover", "friends", "rooms", "history"]) assert.ok(app.includes(`{ key: "${key}"`), `${key} remains a navigation destination`);
  assert.match(app, /testID=\{`tab-\$\{tab\.key\}`\}/);
  assert.match(app, /accessibilityRole="tab" accessibilityState=\{\{ selected: activeTabKey === tab\.key \}\}/);
  assert.match(app, /tab: \{ flex: 1, minWidth: 0, minHeight: sizes\.button\.minHeight/);
  assert.match(app, /\{ key: "friends", label: "UOkay", icon: "heart-outline" \}/);
  assert.match(app, /tabs: \{ minHeight: 72/);
});

test("Maestro flow asserts the actual Connect and Recents/Favourites entry points", () => {
  assert.match(flow, /id: tab-discover/);
  assert.match(flow, /assertNotVisible:\s+id: connect-spin-banner/);
  assert.match(flow, /assertVisible:\s+id: home-spin-navigation/);
  assert.match(flow, /id: connect-people-heading/);
  assert.match(flow, /id: tab-history/);
  assert.match(flow, /id: history-tab-recents/);
  assert.match(flow, /id: history-tab-favourites/);
});


test("marked Connect header and pinned Random dock keep existing profiles/nav and use verified pricing",()=>{
 assert.match(connect,/testID="connect-own-profile"/);
 assert.match(connect,/testID="connect-hero"/);
 assert.match(connect,/require\("\.\.\/assets\/rooms\/connect-rooms\.jpg"\)/);
 assert.match(connect,/getRandomConnectPricing\(props.session\)/);
 assert.match(connect,/pricing\?\.ratesPerMinute\[mode\]/);
 assert.match(connect,/Boolean\(pricing && !pricing.billingEnabled\)/);
 assert.match(connect,/testID=\{\`connect-random-\$\{mode.toLowerCase\(\)\}\`\}/);
 assert.match(connect,/matchDock: \{ flexShrink:0/);
 assert.doesNotMatch(connect,/matchDock: \{[^\n]*position:/);
 assert.match(connect,/profileList:\{flex:1,minHeight:0\}/);
 assert.match(connect,/onPress=\{\(\)=>props.onMatch\(mode\)\}/);
});
test("Customize is visible above People, uses master catalog and existing backend filters with safe clear",()=>{
 assert.ok(connect.indexOf('testID="connect-customize"')<connect.indexOf('testID="connect-people-heading"'));
 assert.match(connect,/getLanguageCatalogue\(props.session\),getInterestCatalogue\(props.session\)/);
 assert.match(connect,/toggleDiscoveryCategory/);
 assert.match(connect,/testID="connect-filters-apply"/);
 assert.match(connect,/testID="connect-filters-clear"/);
 assert.match(connect,/No matching profiles/);
 assert.match(app,/getRecommended\(session, filters, CONNECT_PAGE_SIZE, 0\)/);
 assert.match(app,/getRecommended\(session, filters, CONNECT_PAGE_SIZE, offset\)/);
 assert.match(app,/discoveryRequestGate.isCurrent/);
});


test("top plus opens real temporary waiting room, not coins or persistent preferences",()=>{
 const sheet=readFileSync(new URL("../src/ConnectCallPreferencesSheet.tsx",import.meta.url),"utf8");
 const calls=readFileSync(new URL("../../api/src/calls.service.ts",import.meta.url),"utf8");
 assert.match(connect,/testID="connect-join-calls"[\s\S]*?onPress=\{props.onOpenWaitingRoom\}/);
 assert.match(connect,/showAddIcon=\{false\}/);
 assert.match(sheet,/Join Audio Waiting Room/);
 assert.match(sheet,/Join Video Waiting Room/);
 assert.match(sheet,/joinCallWaitingRoom\(target,mode,directAudioJoin\)/);
 assert.match(sheet,/renewCallWaitingRoom\(current.session,current.lease.id\)/);
 assert.match(sheet,/leaveCallWaitingRoom\(current.session,current.lease.id\)/);
 assert.match(sheet,/testID="connect-waiting-active"/);
 assert.match(sheet,/Leave Waiting Room/);
 assert.doesNotMatch(sheet,/updateV2Preferences\(|requestCallPermissions\(|startMatch\(|startDirectCall\(/);
 assert.match(calls,/randomReceiverModeAvailability\(preferences.mode,/);
 assert.match(calls,/mode === "AUDIO" \? \{ audioCallsEnabled: true \} : \{ videoCallsEnabled: true \}/);
});

test("Connect removes the redundant no-charge notice while retaining rate and unavailable state", () => {
  assert.doesNotMatch(connect, /No UCoins charged/);
  assert.match(connect, /pricingError\?<Pressable[\s\S]*?Rates unavailable\. Retry/);
  assert.match(connect, /pricing\?\.billingEnabled\?<Text style=\{styles.matchNotice\}>Paid matching unavailable<\/Text>:!pricing\?<Text style=\{styles.matchNotice\}>Checking call rates<\/Text>:null/);
  assert.match(connect, /Boolean\(pricing && !pricing.billingEnabled\)/);
  assert.match(connect, /ratesPerMinute\[mode\]/);
});
