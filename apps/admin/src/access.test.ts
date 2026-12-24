import { describe, expect, it } from "vitest";
import { canViewAdminSection, type AdminSectionId } from "./access";

const allSections: AdminSectionId[] = ["overview", "users", "creators", "reports", "calls", "rooms", "finance", "audit", "contact", "deletions", "settings", "release-notes", "advertiser-analytics"];

describe("admin section visibility", () => {
  it("shows all sections to administrators", () => {
    expect(allSections.filter((section) => canViewAdminSection("ADMIN", section))).toEqual(allSections);
  });

  it("hides the ledger from moderators", () => {
    expect(canViewAdminSection("MODERATOR", "finance")).toBe(false);
    expect(canViewAdminSection("MODERATOR", "reports")).toBe(true);
  });

  it("shows public support queues to support staff and administrators only", () => {
    expect(canViewAdminSection("SUPPORT", "contact")).toBe(true);
    expect(canViewAdminSection("SUPPORT", "deletions")).toBe(true);
    expect(canViewAdminSection("MODERATOR", "contact")).toBe(false);
    expect(canViewAdminSection("ADMIN", "deletions")).toBe(true);
  });

  it("shows QA code controls only to the configured owner admin", () => {
    expect(canViewAdminSection("ADMIN", "qa-codes")).toBe(false);
    expect(canViewAdminSection("ADMIN", "qa-codes", true)).toBe(true);
    expect(canViewAdminSection("MODERATOR", "qa-codes", true)).toBe(false);
    expect(canViewAdminSection("SUPPORT", "qa-codes", true)).toBe(false);
  });

  it("keeps release-note publication navigation administrator-only", () => {
    expect(canViewAdminSection("ADMIN", "release-notes")).toBe(true);
    expect(canViewAdminSection("MODERATOR", "release-notes")).toBe(false);
    expect(canViewAdminSection("SUPPORT", "release-notes")).toBe(false);
    expect(canViewAdminSection(undefined, "release-notes")).toBe(false);
  });

  it("restricts advertiser aggregate reports and QA setup to administrators", () => {
    expect(canViewAdminSection("ADMIN", "advertiser-analytics")).toBe(true);
    expect(canViewAdminSection("MODERATOR", "advertiser-analytics")).toBe(false);
    expect(canViewAdminSection("SUPPORT", "advertiser-analytics")).toBe(false);
    expect(canViewAdminSection(undefined, "advertiser-analytics")).toBe(false);
  });

  it("makes personal settings available to every signed-in admin role", () => {
    expect(canViewAdminSection("ADMIN", "settings")).toBe(true);
    expect(canViewAdminSection("MODERATOR", "settings")).toBe(true);
    expect(canViewAdminSection("SUPPORT", "settings")).toBe(true);
    expect(canViewAdminSection(undefined, "settings")).toBe(false);
  });

  it("limits support navigation to overview, member records, and public support", () => {
    expect(allSections.filter((section) => canViewAdminSection("SUPPORT", section))).toEqual(["overview", "users", "contact", "deletions", "settings"]);
  });

  it("grants no sections to an unknown role", () => {
    expect(allSections.some((section) => canViewAdminSection("UNKNOWN", section))).toBe(false);
    expect(allSections.some((section) => canViewAdminSection(undefined, section))).toBe(false);
  });
});
