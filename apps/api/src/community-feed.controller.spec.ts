import { BadRequestException, ForbiddenException, NotFoundException } from "@nestjs/common";
import { readFileSync } from "node:fs";
import type { PrismaService } from "./prisma.service.js";
import { describe, expect, it, jest } from "@jest/globals";
jest.unstable_mockModule("./admin-auth.guard.js", () => ({ AdminAuthGuard: class MockAdminAuthGuard {} }));
jest.unstable_mockModule("./user-auth.guard.js", () => ({ UserAuthGuard: class MockUserAuthGuard {} }));
jest.unstable_mockModule("./prisma.service.js", () => ({ PrismaService: class MockPrismaService {} }));
const { CommunityFeedAdminController, CommunityFeedController, communityFeedEnabled, communityReviewAllowed, validateCommunitySubmission } = await import("./community-feed.controller.js");

describe("real community feed gates", () => {
  it("is explicitly opt-in, and never accepts synthetic flags", () => {
    expect(communityFeedEnabled("true")).toBe(true);
    expect(communityFeedEnabled("synthetic")).toBe(false);
    expect(communityFeedEnabled("false")).toBe(false);
  });
  it("accepts only bounded text and affirmative consent", () => {
    expect(validateCommunitySubmission({kind:"POST",body:"   real text  ",consent:true})).toEqual({kind:"POST",body:"real text",consent:true});
    const invalid = [null, {kind:"POST",body:"  ",consent:true}, {kind:"STORY",body:"x".repeat(301),consent:true},
      {kind:"POST",body:"x".repeat(1001),consent:true}, {kind:"POST",body:"safe",consent:false}, {kind:"POST",body:"safe",consent:true,status:"APPROVED"},
      {kind:"PREMIUM",body:"safe",consent:true}, {kind:"POST",body:"hello\0world",consent:true}];
    invalid.forEach(row=>expect(()=>validateCommunitySubmission(row)).toThrow(BadRequestException));
  });
  it("does not let support users review content", () => {
    expect(communityReviewAllowed("ADMIN")).toBe(true);
    expect(communityReviewAllowed("MODERATOR")).toBe(true);
    expect(communityReviewAllowed("SUPPORT")).toBe(false);
  });
  it("checks feature gate before touching database", async () => {
    const old=process.env.COMMUNITY_FEED_ENABLED;delete process.env.COMMUNITY_FEED_ENABLED;
    const query=jest.fn();
    try {
      const controller=new CommunityFeedController({$queryRaw:query} as unknown as PrismaService);
      await expect(controller.list({sub:"viewer"} as never)).rejects.toThrow(NotFoundException);
      expect(query).not.toHaveBeenCalled();
    } finally {if(old===undefined)delete process.env.COMMUNITY_FEED_ENABLED;else process.env.COMMUNITY_FEED_ENABLED=old;}
  });
  it("adult authorization and support role both fail closed", async () => {
    const old=process.env.COMMUNITY_FEED_ENABLED;process.env.COMMUNITY_FEED_ENABLED="true";
    const query=jest.fn(async()=>[{eligible:false}]);
    try {
      const db={$queryRaw:query} as unknown as PrismaService;
      await expect(new CommunityFeedController(db).list({sub:"viewer"} as never)).rejects.toThrow(ForbiddenException);
      await expect(new CommunityFeedAdminController(db).queue({sub:"support",role:"SUPPORT"} as never)).rejects.toThrow(ForbiddenException);
      expect(query).toHaveBeenCalledTimes(1);
    } finally {if(old===undefined)delete process.env.COMMUNITY_FEED_ENABLED;else process.env.COMMUNITY_FEED_ENABLED=old;}
  });
  it("migration implements real follow, adult, expiry, moderation and two-way block checks",()=>{
    const migration=readFileSync(new URL("../prisma/migrations/20261226030000_community_feed/migration.sql",import.meta.url),"utf8");
    expect(migration).toContain("community_feed_eligible(viewer) AND community_feed_eligible(p.\"author_id\")");
    expect(migration).toContain("p.\"status\" = 'APPROVED'");
    expect(migration).toContain("p.\"expires_at\" > CURRENT_TIMESTAMP");
    expect(migration).toContain('f."followerId" = viewer AND f."creatorId" = p."author_id"');
    expect(migration).toContain('b."blockerId" = viewer AND b."blockedId" = p."author_id"');
    expect(migration).toContain('b."blockedId" = viewer AND b."blockerId" = p."author_id"');
    expect(migration).toContain('PRIMARY KEY ("moment_id", "user_id")');
    expect(migration).not.toContain("feed_qa.");
  });
});
