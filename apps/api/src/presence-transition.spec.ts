import { offlineTransitionKey } from "./presence-transition.js";

describe("offline transition keys", () => {
  const now = new Date("2026-12-22T13:00:00.000Z");

  it("does not create an edge for a fresh visible heartbeat", () => {
    expect(offlineTransitionKey({ presencePreference: "ONLINE", lastSeenAt: new Date(now.getTime() - 10_000), offlineSinceAt: null }, now)).toBeNull();
  });

  it("uses the stale heartbeat as a stable id for one offline interval", () => {
    const lastSeenAt = new Date(now.getTime() - 6 * 60_000);
    expect(offlineTransitionKey({ presencePreference: "ONLINE", lastSeenAt, offlineSinceAt: null }, now)).toBe(`ONLINE:${lastSeenAt.getTime()}`);
  });

  it("prefers the explicit server disconnect time", () => {
    const lastSeenAt = new Date(now.getTime() - 30_000);
    const offlineSinceAt = new Date(now.getTime() - 10_000);
    expect(offlineTransitionKey({ presencePreference: "ONLINE", lastSeenAt, offlineSinceAt }, now)).toBe(`ONLINE:${offlineSinceAt.getTime()}`);
  });

  it("preserves a manual offline state as a transition candidate without making it available", () => {
    expect(offlineTransitionKey({ presencePreference: "OFFLINE", lastSeenAt: now, offlineSinceAt: null }, now)).toBe(`OFFLINE:${now.getTime()}`);
  });
});
