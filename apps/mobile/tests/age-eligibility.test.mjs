import test from "node:test";
import assert from "node:assert/strict";
import { isAdult } from "../src/age-eligibility.ts";

const today = new Date("2026-12-12T12:00:00");

test("accepts the exact eighteenth birthday", () => {
  assert.equal(isAdult("2008-12-12", today), true);
});

test("rejects a date one day short of eighteen", () => {
  assert.equal(isAdult("2008-12-13", today), false);
});

test("rejects invalid, future, and non-ISO dates", () => {
  assert.equal(isAdult("2020-02-30", today), false);
  assert.equal(isAdult("2027-01-01", today), false);
  assert.equal(isAdult("12/12/2000", today), false);
});

test("validates leap-day dates against the exact adult cutoff", () => {
  const leapDay = new Date(2028, 1, 29);
  assert.equal(isAdult("2010-02-28", leapDay), true);
  assert.equal(isAdult("2010-03-01", leapDay), false);
  assert.equal(isAdult("2008-02-29", new Date(2026, 1, 28)), false);
});
