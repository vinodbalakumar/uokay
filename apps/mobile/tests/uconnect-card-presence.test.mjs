import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { uconnectCardPresenceCopy } from "../src/uconnect-card-presence.ts";

test("UConnect cards show Online only for available server presence", () => {
  const fixtures = [
    ["AVAILABLE", "Online"],
    ["BUSY", "Busy"],
    ["AWAY", "Away"],
    ["DO_NOT_DISTURB", "Do not disturb"],
    ["OFFLINE", "Offline"],
  ];
  for (const [presence, expected] of fixtures) {
    assert.equal(uconnectCardPresenceCopy(presence), expected);
  }
});

test("all presence states use identical centered dot and label geometry, independent of card size, location, and wave badge", () => {
  const read = file => readFileSync(new URL(file, import.meta.url), "utf8");
  const component = read("../src/CardPresenceLabel.tsx");
  const app = read("../App.tsx");
  const home = app.slice(app.indexOf("const HomeProfileCard"), app.indexOf("function relativeCallDate"));
  const connect = read("../src/ConnectScreen.tsx");
  const favorites = read("../src/HomeFavouritesRail.tsx");
  const profile = read("../src/PublicPersonProfile.tsx");
  const sessions = read("../src/SessionsScreen.tsx");
  assert.match(component, /const copy = label \?\? presenceLabel\(presence\)/);
  assert.match(component, /const color = presenceColor\(presence\)/);
  assert.match(component, /row: \{ minHeight: 20[^\n]*alignItems: "center"/);
  assert.match(component, /label: \{ fontSize: 11, lineHeight: 16, fontWeight: "700"/);
  assert.match(component, /dot: \{ width: 7, height: 7/);
  assert.doesNotMatch(component, /presence ===|numberOfLines/);
  assert.match(home, /<View style=\{homeCardStyles.nameStatusRow\}>/);
  assert.match(home, /<CardPresenceLabel presence=\{presence\} label=\{statusText\} \/>/);
  assert.doesNotMatch(home, /onlineNameStyles|transform: \[\{ scale \}\]/);
  assert.match(app, /nameStatusRow: \{ width: "100%", minHeight: 24[^\n]*alignItems: "center"/);
  assert.match(app, /content: \{ alignItems: "flex-start", paddingBottom: 4/);
  assert.match(connect, /cardBody: \{[^\n]*justifyContent: "flex-start"/);
  assert.match(connect, /<CardPresenceLabel presence=/);
  assert.match(favorites, /<View style=\{styles.presence\}><CardPresenceLabel[^\n]*<\/View>\s*\{ready \? <FavouriteReadyBadge/);
  assert.match(profile, /<CardPresenceLabel presence=\{status.presence\} label=\{status.label\}/);
  assert.match(sessions, /<CardPresenceLabel presence=\{!freshCallPresence[^\n]*?\/>\{ready \? <FavouriteReadyBadge/);
});
