import test from "node:test";
import assert from "node:assert/strict";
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
