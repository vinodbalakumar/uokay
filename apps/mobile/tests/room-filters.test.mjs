import test from "node:test";
import assert from "node:assert/strict";
import { buildRoomFilterQuery } from "../src/room-filters.ts";

test("room list defaults to all languages", () => {
  assert.equal(buildRoomFilterQuery(), "");
  assert.equal(buildRoomFilterQuery("   "), "");
});

test("room language query is trimmed and URL encoded", () => {
  assert.equal(buildRoomFilterQuery("  Hindi & English  "), "?language=Hindi+%26+English");
});

test("room category combines with an optional language filter", () => {
  assert.equal(buildRoomFilterQuery(undefined, "RADIO"), "?category=RADIO");
  assert.equal(buildRoomFilterQuery("Hindi", "WATCH_TOGETHER"), "?language=Hindi&category=WATCH_TOGETHER");
});
