import { describe, expect, it } from "@jest/globals";
import { isActiveTemporaryQaCreatorAccess } from "./qa-temporary-creator-access.js";

const assignment = { userId: "qa-1681-user-id", startsAt: "2026-12-23T10:00:00.000Z", expiresAt: "2026-12-25T10:00:00.000Z" };
const base = { assignment, userId: "qa-1681-user-id", qaTestAccount: true, qaCredentialAllowlisted: true, nodeEnv: "development", now: new Date("2026-12-24T10:00:00.000Z") };

describe("temporary QA creator access", () => {
  it("accepts only the exact QA account during the assignment window", () => {
    expect(isActiveTemporaryQaCreatorAccess(base)).toBe(true);
    expect(isActiveTemporaryQaCreatorAccess({ ...base, userId: "same-name-non-qa" })).toBe(false);
    expect(isActiveTemporaryQaCreatorAccess({ ...base, qaTestAccount: false })).toBe(false);
    expect(isActiveTemporaryQaCreatorAccess({ ...base, qaCredentialAllowlisted: false })).toBe(false);
  });

  it("automatically expires, respects the start time, and refuses production", () => {
    expect(isActiveTemporaryQaCreatorAccess({ ...base, now: new Date("2026-12-25T10:00:00.000Z") })).toBe(false);
    expect(isActiveTemporaryQaCreatorAccess({ ...base, now: new Date("2026-12-23T09:59:59.000Z") })).toBe(false);
    expect(isActiveTemporaryQaCreatorAccess({ ...base, nodeEnv: "production" })).toBe(false);
  });

  it("rejects malformed or overlong assignments", () => {
    expect(isActiveTemporaryQaCreatorAccess({ ...base, assignment: { ...assignment, expiresAt: "bad" } })).toBe(false);
    expect(isActiveTemporaryQaCreatorAccess({ ...base, assignment: { ...assignment, expiresAt: "2026-12-31T10:00:00.000Z" } })).toBe(false);
  });
});
