import { canManagePublicSupport, canManageSpinRewards, canManageUserAccess, canReadAdminResource, canReadSpinClaims, canReadUserDetails, canReviewCreator, canReviewSafetyReports } from "./admin-authorization.js";

describe("creator-review authorization", () => {
  it("allows administrators and moderators", () => {
    expect(canReviewCreator("ADMIN")).toBe(true);
    expect(canReviewCreator("MODERATOR")).toBe(true);
  });

  it("denies support role", () => {
    expect(canReviewCreator("SUPPORT")).toBe(false);
  });
});

describe("safety-report review authorization", () => {
  it("allows administrators and moderators", () => {
    expect(canReviewSafetyReports("ADMIN")).toBe(true);
    expect(canReviewSafetyReports("MODERATOR")).toBe(true);
  });

  it("denies support role", () => {
    expect(canReviewSafetyReports("SUPPORT")).toBe(false);
  });
});

describe("member access authorization", () => {
  it("allows administrators and moderators to suspend or reactivate members", () => {
    expect(canManageUserAccess("ADMIN")).toBe(true);
    expect(canManageUserAccess("MODERATOR")).toBe(true);
  });

  it("denies support role", () => {
    expect(canManageUserAccess("SUPPORT")).toBe(false);
  });
});

describe("member detail authorization", () => {
  it("allows operational roles to view member details", () => {
    expect(canReadUserDetails("ADMIN")).toBe(true);
    expect(canReadUserDetails("MODERATOR")).toBe(true);
  });

  it("keeps support limited to masked member lists", () => {
    expect(canReadUserDetails("SUPPORT")).toBe(false);
  });
});

describe("admin read authorization", () => {
  const resources = ["overview", "users", "creators", "reports", "calls", "rooms", "finance", "audit", "support"] as const;

  it("allows administrators to read every operational section", () => {
    for (const resource of resources) expect(canReadAdminResource("ADMIN", resource)).toBe(true);
  });

  it("keeps finance restricted to administrators", () => {
    expect(canReadAdminResource("MODERATOR", "finance")).toBe(false);
    expect(canReadAdminResource("SUPPORT", "finance")).toBe(false);
  });

  it("limits moderators to non-financial operational sections", () => {
    for (const resource of resources.filter((item) => item !== "finance" && item !== "support")) {
      expect(canReadAdminResource("MODERATOR", resource)).toBe(true);
    }
    expect(canReadAdminResource("MODERATOR", "support")).toBe(false);
  });

  it("limits support to overview, masked member records, and public support queues", () => {
    expect(canReadAdminResource("SUPPORT", "overview")).toBe(true);
    expect(canReadAdminResource("SUPPORT", "users")).toBe(true);
    expect(canReadAdminResource("SUPPORT", "support")).toBe(true);
    for (const resource of resources.filter((item) => !["overview", "users", "support"].includes(item))) {
      expect(canReadAdminResource("SUPPORT", resource)).toBe(false);
    }
  });
});

describe("public support management authorization", () => {
  it("allows only administrators and support staff to change public requests", () => {
    expect(canManagePublicSupport("ADMIN")).toBe(true);
    expect(canManagePublicSupport("SUPPORT")).toBe(true);
    expect(canManagePublicSupport("MODERATOR")).toBe(false);
  });
});

describe("spin administration authorization", () => {
  it("restricts reward configuration and claim browsing to finance administrators", () => {
    expect(canManageSpinRewards("ADMIN")).toBe(true);
    expect(canManageSpinRewards("MODERATOR")).toBe(false);
    expect(canManageSpinRewards("SUPPORT")).toBe(false);
    expect(canReadSpinClaims("ADMIN")).toBe(true);
    expect(canReadSpinClaims("MODERATOR")).toBe(false);
    expect(canReadSpinClaims("SUPPORT")).toBe(false);
  });
});
