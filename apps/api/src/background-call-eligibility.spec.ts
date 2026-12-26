import { BACKGROUND_CALL_MAX_LEASE_MS, permitsBackgroundDirectCall, type BackgroundCallEligibility } from "./background-call-eligibility.js";

describe("background direct-call candidate policy", () => {
  const now = 10_000;
  const base: BackgroundCallEligibility = {
    enabled: true, providerDeliveryProven: true, providerReady: true,
    directKnownPeer: true, callerForegroundEligible: true, blocked: false, busy: false,
    receiverActiveAdult: true, modeEnabled: true, presenceAllowsIncoming: true, now,
    receiverId: "user",
    lease: { explicitOptIn: true, userId: "user", sessionId: "session", installationId: "install", issuedAt: now - 1, expiresAt: now + 1 },
    registration: { userId: "user", sessionId: "session", installationId: "install", incomingAuthorized: true, sessionRevoked: false, sessionExpiresAt: now + 2, updatedAt: now },
  };
  it("only permits an explicit, bounded matching direct-call lease", () => {
    expect(permitsBackgroundDirectCall(base)).toBe(true);
  });
  it.each([
    { enabled: false }, { providerDeliveryProven: false }, { providerReady: false },
    { directKnownPeer: false }, { callerForegroundEligible: false }, { blocked: true }, { busy: true },
    { receiverActiveAdult: false }, { modeEnabled: false }, { presenceAllowsIncoming: false },
    { lease: null }, { registration: null },
  ])("fails closed for %j", patch => {
    expect(permitsBackgroundDirectCall({ ...base, ...patch })).toBe(false);
  });
  it.each([
    { explicitOptIn: false }, { userId: "other" }, { sessionId: "older" }, { installationId: "other" },
    { issuedAt: now + 1 }, { expiresAt: now }, { expiresAt: now + BACKGROUND_CALL_MAX_LEASE_MS },
  ])("rejects invalid lease %j", patch => {
    expect(permitsBackgroundDirectCall({ ...base, lease: { ...base.lease!, ...patch } })).toBe(false);
  });
  it.each([
    { incomingAuthorized: false }, { sessionRevoked: true }, { sessionExpiresAt: now },
    { sessionId: "older" }, { installationId: "other" }, { userId: "other" }, { updatedAt: now - 2 },
  ])("rejects stale/unauthorized registration %j", patch => {
    expect(permitsBackgroundDirectCall({ ...base, registration: { ...base.registration!, ...patch } })).toBe(false);
  });
});
