import assert from "node:assert/strict";
import test from "node:test";
import { dateOfBirthLabel, formatDateOnly, getAdultDateLimit, parseDateOnly } from "../src/date-only.ts";

test("date-only values round-trip without local time zone shifts", () => {
  const date = parseDateOnly("2000-02-29");
  assert.ok(date);
  assert.equal(formatDateOnly(date), "2000-02-29");
});

test("date-only parser rejects impossible dates and formatted timestamps", () => {
  assert.equal(parseDateOnly("2001-02-29"), null);
  assert.equal(parseDateOnly("2020-01-01T00:00:00Z"), null);
});

test("adult date limit is the exact eighteenth birthday cutoff", () => {
  assert.equal(formatDateOnly(getAdultDateLimit(new Date(2026, 11, 12))), "2008-12-12");
});

test("adult date limit clamps a leap-day cutoff to the last valid day in February", () => {
  assert.equal(formatDateOnly(getAdultDateLimit(new Date(2028, 1, 29))), "2010-02-28");
});

test("date labels are human-readable", () => {
  assert.equal(dateOfBirthLabel("1992-04-03", "en-US"), "April 3, 1992");
});
