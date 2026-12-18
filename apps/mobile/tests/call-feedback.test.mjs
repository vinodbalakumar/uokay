import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { formatCallDuration } from "../src/call-feedback.ts";

describe("call summary duration", () => {
  it("formats exact durations from server timestamps", () => {
    assert.equal(formatCallDuration("2026-12-16T12:00:00.000Z", "2026-12-16T12:02:05.900Z"), "2m 5s");
    assert.equal(formatCallDuration("2026-12-16T12:00:00.000Z", "2026-12-16T12:00:59.900Z"), "59s");
  });

  it("does not invent a duration for absent or invalid timestamps", () => {
    assert.equal(formatCallDuration(null, "2026-12-16T12:00:00.000Z"), "Duration unavailable");
    assert.equal(formatCallDuration("bad", "2026-12-16T12:00:00.000Z"), "Duration unavailable");
    assert.equal(formatCallDuration("2026-12-16T12:01:00.000Z", "2026-12-16T12:00:00.000Z"), "Duration unavailable");
  });
});
