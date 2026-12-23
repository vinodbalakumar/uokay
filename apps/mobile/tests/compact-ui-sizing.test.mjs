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

test("Connect banner and People heading are compact while preserving full-width navigation and touch targets", () => {
  assert.match(connect, /testID="connect-spin-banner"/);
  assert.match(connect, /spinBanner: \{ minHeight: sizes\.button\.minHeight/);
  assert.match(connect, /spinIcon: \{ width: 36, height: 36/);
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
  assert.match(flow, /id: connect-spin-banner/);
  assert.match(flow, /id: connect-people-heading/);
  assert.match(flow, /id: tab-history/);
  assert.match(flow, /id: history-tab-recents/);
  assert.match(flow, /id: history-tab-favourites/);
});
