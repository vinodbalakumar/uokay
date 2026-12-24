import { afterEach, beforeEach, describe, expect, it, jest } from "@jest/globals";
import { QA_SPIN_VIDEO_BYTES, QA_SPIN_VIDEO_SHA256 } from "@uokay/contracts";
import type { Prisma } from "@prisma/client";
import type { AdminClaims } from "./admin-auth.guard.js";
import type { PrismaService } from "./prisma.service.js";
import { qaAdAnalyticsEnabled, qaAdReport, recordQaAdAttempt, recordQaAdMediaRequest, registerQaAdFixture } from "./qa-ad-analytics.js";
jest.unstable_mockModule("./admin-auth.guard.js", () => ({ AdminAuthGuard: class MockAdminAuthGuard {} }));
const { QaAdAnalyticsController } = await import("./qa-ad-analytics.controller.js");

const attemptId = "15f8eb74-de25-410d-b35b-ac648dbc7080";
const userId = "16f8eb74-de25-410d-b35b-ac648dbc7080";
const admin = { sub: "17f8eb74-de25-410d-b35b-ac648dbc7080", typ: "admin", role: "ADMIN" } as AdminClaims;
const keys = ["NODE_ENV", "QA_SPIN_SIMULATION_ENABLED", "QA_SPIN_AD_ANALYTICS_ENABLED"] as const;
const saved = keys.map(key => [key, process.env[key]] as const);
function fixture(results: unknown[] = []) {
  const $queryRaw = jest.fn(async (_query: unknown) => results.shift() ?? []);
  const $executeRaw = jest.fn(async (_query: unknown) => 1);
  const tx = { $queryRaw, $executeRaw, adminAuditLog: { create: jest.fn(async () => ({})) } };
  const prisma = { ...tx, $transaction: jest.fn(async (work: (value: typeof tx) => unknown) => work(tx)) };
  return { db: tx as unknown as Prisma.TransactionClient, prisma: prisma as unknown as PrismaService, tx, $queryRaw, $executeRaw };
}
function sql(mock: { mock: { calls: unknown[][] } }, index = 0) {
  return mock.mock.calls[index]?.[0] as { sql: string; values: unknown[] };
}
describe("private advertiser QA analytics", () => {
  beforeEach(() => {
    process.env.NODE_ENV = "development";
    process.env.QA_SPIN_SIMULATION_ENABLED = "true";
    process.env.QA_SPIN_AD_ANALYTICS_ENABLED = "true";
  });
  afterEach(() => { for (const [key,value] of saved) { if (value === undefined) delete process.env[key]; else process.env[key] = value; } });

  it("fails closed unless both QA flags and development are explicit", async () => {
    const { db, $executeRaw, $queryRaw } = fixture();
    delete process.env.QA_SPIN_AD_ANALYTICS_ENABLED;
    expect(qaAdAnalyticsEnabled()).toBe(false);
    await recordQaAdAttempt(db, attemptId);
    await recordQaAdMediaRequest(db, userId, attemptId);
    expect(await qaAdReport(db, 1, 20)).toMatchObject({ enabled: false, testOnly: true, billingEnabled: false, items: [] });
    await expect(registerQaAdFixture(db)).rejects.toThrow();
    expect($executeRaw).not.toHaveBeenCalled();
    expect($queryRaw).not.toHaveBeenCalled();
    process.env.QA_SPIN_AD_ANALYTICS_ENABLED = "true";
    process.env.NODE_ENV = "production";
    expect(qaAdAnalyticsEnabled()).toBe(false);
    process.env.NODE_ENV = "development";
    process.env.QA_SPIN_SIMULATION_ENABLED = "false";
    expect(qaAdAnalyticsEnabled()).toBe(false);
  });

  it("registers only internal metadata, without new users or playback rows", async () => {
    const { db, $executeRaw } = fixture();
    await registerQaAdFixture(db);
    expect($executeRaw).toHaveBeenCalledTimes(3);
    const creative = sql($executeRaw, 2);
    expect(creative.values).toEqual(expect.arrayContaining([QA_SPIN_VIDEO_SHA256, QA_SPIN_VIDEO_BYTES]));
    expect(creative.sql).toContain("ON CONFLICT (code) DO NOTHING");
    expect(sql($executeRaw).sql).toContain("UOkay internal QA");
    expect($executeRaw.mock.calls.map(c => (c[0] as { sql: string }).sql).join(" ")).not.toContain("qa_ad_playbacks");
  });

  it("binds one attribution to the exact server QA video attempt and pinned media", async () => {
    const { db, $executeRaw } = fixture();
    await recordQaAdAttempt(db, attemptId);
    expect(sql($executeRaw).values).toEqual(expect.arrayContaining([attemptId, QA_SPIN_VIDEO_SHA256, QA_SPIN_VIDEO_BYTES]));
    expect(sql($executeRaw).sql).toContain("ON CONFLICT (attempt_id) DO NOTHING");
    expect(sql($executeRaw).sql).toContain("g.expires_at>now()");
  });

  it("ignores malformed/absent metadata and binds valid media requests to the owner, live attempt and first request", async () => {
    const { db, $executeRaw } = fixture();
    await recordQaAdMediaRequest(db, userId, undefined);
    await recordQaAdMediaRequest(db, userId, ["bad"]);
    await recordQaAdMediaRequest(db, userId, "invalid");
    expect($executeRaw).not.toHaveBeenCalled();
    await recordQaAdMediaRequest(db, userId, attemptId);
    const query = sql($executeRaw);
    expect(query.values).toEqual([attemptId,userId]);
    expect(query.sql).toContain("g.user_id=?::uuid");
    expect(query.sql).toContain("g.expires_at>now()");
    expect(query.sql).toContain("p.media_requested_at IS NULL");
  });

  it("returns aggregate numeric values only, never identities or billable claims", async () => {
    const { db, $queryRaw } = fixture([[{
      creativeId: attemptId, advertiser: "Internal QA", campaign: "QA campaign", creative: "QA video",
      attempts: 7n, mediaRequests: 5n, uniqueViewers: 3n, completions: 2n, timeQualifiedCompletions: 1n,
      dropOffs: 2n, pending: 1n, noMediaAttempts: 2n, completionsWithoutMedia: 1n,
      userId, unexpected: "not returned",
    }], [{ total: 1n }]]);
    const result = await qaAdReport(db, 1, 20);
    expect(result).toMatchObject({ enabled: true, testOnly: true, billingEnabled: false, total: 1,
      items: [{ attempts: 7, mediaRequests: 5, uniqueViewers: 3, completions: 2, timeQualifiedCompletions: 1, dropOffs: 2, pending: 1, noMediaAttempts: 2, completionsWithoutMedia: 1, verifiedBillableViews: 0 }] });
    expect(result.items[0]).not.toHaveProperty("userId");
    expect(result.items[0]).not.toHaveProperty("unexpected");
    expect(sql($queryRaw).sql).toContain("count(DISTINCT g.user_id)");
    expect(sql($queryRaw).sql).toContain("o.detail='PRIVATE_VIDEO_COMPLETED'");
  });

  it("blocks non-admin report and mutation before database access and audits internal fixture registration", async () => {
    const { prisma, $queryRaw, $executeRaw, tx } = fixture();
    const controller = new QaAdAnalyticsController(prisma);
    await expect(controller.report({ ...admin, role: "SUPPORT" })).rejects.toMatchObject({ status: 403 });
    await expect(controller.register({ ...admin, role: "MODERATOR" })).rejects.toMatchObject({ status: 403 });
    expect($queryRaw).not.toHaveBeenCalled();
    expect($executeRaw).not.toHaveBeenCalled();
    process.env.QA_SPIN_AD_ANALYTICS_ENABLED = "false";
    await expect(controller.register(admin)).rejects.toMatchObject({ status: 403 });
    process.env.QA_SPIN_AD_ANALYTICS_ENABLED = "true";
    await expect(controller.register(admin)).resolves.toMatchObject({ data: { registered: true, testOnly: true, billingEnabled: false } });
    expect(tx.adminAuditLog.create).toHaveBeenCalledTimes(1);
  });
});
