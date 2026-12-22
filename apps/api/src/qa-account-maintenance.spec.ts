import { describe, expect, it } from "@jest/globals";
import { newQaCredential, summarizeQaMaintenance, validateQaMaintenanceTargets, type QaMaintenanceTarget } from "./qa-account-maintenance.js";

const targets: QaMaintenanceTarget[] = [
  { phoneE164: "+15550001001", suffix: "1001" },
  { phoneE164: "+15550001002", suffix: "1002" },
  { phoneE164: "+15550001003", suffix: "1003" },
];

describe("QA account maintenance policy (synthetic fixtures)", () => {
  it("accepts only three unique canonical E.164 targets", () => {
    expect(() => validateQaMaintenanceTargets(targets)).not.toThrow();
    expect(() => validateQaMaintenanceTargets(targets.slice(0, 2))).toThrow();
    expect(() => validateQaMaintenanceTargets([targets[0]!, targets[0]!, targets[2]!])).toThrow();
  });

  it("summarizes only approved existing accounts and leaves missing targets untouched", () => {
    const summary = summarizeQaMaintenance(targets, [
      { id: "fixture-1", phoneE164: targets[0]!.phoneE164, status: "ACTIVE", qaTestAccount: false, acceptedTermsAt: new Date("2026-01-01T00:00:00.000Z") },
      { id: "fixture-2", phoneE164: targets[1]!.phoneE164, status: "ACTIVE", qaTestAccount: true, acceptedTermsAt: new Date("2026-01-01T00:00:00.000Z") },
    ], new Map([["fixture-1", 2], ["fixture-2", 1]]));
    expect(summary).toEqual({
      existing: [
        { suffix: "1001", wasQa: false, activeSessions: 2 },
        { suffix: "1002", wasQa: true, activeSessions: 1 },
      ],
      missingSuffixes: ["1003"],
      qaAccountsEnabled: 1,
      sessionsRevoked: 3,
      identityFingerprint: expect.any(String),
    });
    expect(summary.identityFingerprint).toMatch(/^[a-f0-9]{64}$/);
  });

  it("refuses a suspended account or an account without recorded terms acceptance", () => {
    expect(() => summarizeQaMaintenance(targets, [
      { id: "fixture-1", phoneE164: targets[0]!.phoneE164, status: "SUSPENDED", qaTestAccount: false, acceptedTermsAt: new Date() },
    ], new Map())).toThrow();
    expect(() => summarizeQaMaintenance(targets, [
      { id: "fixture-1", phoneE164: targets[0]!.phoneE164, status: "ACTIVE", qaTestAccount: false, acceptedTermsAt: null },
    ], new Map())).toThrow();
  });

  it("generates an unguessable 32-byte base64url credential without embedding it in output", () => {
    const first = newQaCredential();
    const second = newQaCredential();
    expect(first).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(Buffer.from(first, "base64url")).toHaveLength(32);
    expect(first).not.toBe(second);
  });
});
