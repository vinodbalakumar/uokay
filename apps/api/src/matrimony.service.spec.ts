import { AdminRole } from "@prisma/client";
import { ForbiddenException } from "@nestjs/common";
import { MatrimonyService, isCandidateCompatible, type MatchPreferences } from "./matrimony.service.js";
import { PrismaService } from "./prisma.service.js";

const base = (overrides: Partial<MatchPreferences> = {}): MatchPreferences => ({
  minAge: 25, maxAge: 40, preferredCities: ["Hyderabad"], preferredLanguages: ["Telugu"],
  preferredGenders: ["FEMALE"], gender: "MALE", city: "Hyderabad", languages: ["Telugu", "Hindi"], ...overrides,
});

describe("Matrimony matching", () => {
  it("accepts candidates when both members' stated preferences fit", () => {
    expect(isCandidateCompatible(base(), 31, base({ gender: "FEMALE", preferredGenders: ["MALE"] }), 29)).toBe(true);
  });

  it("rejects age, gender, city, and language mismatches without inventing a score", () => {
    expect(isCandidateCompatible(base(), 31, base({ gender: "FEMALE", preferredGenders: ["MALE"] }), 45)).toBe(false);
    expect(isCandidateCompatible(base(), 31, base({ gender: "MALE", preferredGenders: ["MALE"] }), 29)).toBe(false);
    expect(isCandidateCompatible(base(), 31, base({ gender: "FEMALE", preferredGenders: ["MALE"], city: "Chennai" }), 29)).toBe(false);
    expect(isCandidateCompatible(base(), 31, base({ gender: "FEMALE", preferredGenders: ["MALE"], languages: ["Tamil"] }), 29)).toBe(false);
    expect(isCandidateCompatible(base(), 31, base({ gender: "FEMALE", preferredGenders: ["MALE"], languages: [] }), 29)).toBe(false);
  });

  it("does not discover anyone until the member opts in with recorded consent", async () => {
    let discoveryQuery = false;
    const prisma = {
      user: { findUnique: async () => ({ id: "user-1", status: "ACTIVE", dateOfBirth: new Date("1990-01-01"), countryCode: "+91", languages: ["Telugu"], gender: "MALE" }) },
      matrimonyProfile: {
        findUnique: async () => ({ enabled: false, consentAt: null }),
        findMany: async () => { discoveryQuery = true; return []; },
      },
    };
    const service = new MatrimonyService(prisma as unknown as PrismaService);
    await expect(service.discover("user-1")).resolves.toEqual([]);
    expect(discoveryQuery).toBe(false);
  });
});

describe("Matrimony local profile review workflow", () => {
  const member = { id: "user-1", status: "ACTIVE", dateOfBirth: new Date("1990-01-01"), countryCode: "+91", languages: ["Telugu"], gender: "MALE" };

  it("creates a request only for an adult opted-in member and returns pending status", async () => {
    const prisma = {
      user: { findUnique: async () => member },
      matrimonyProfile: { findUnique: async () => ({ enabled: true, consentAt: new Date() }) },
      matrimonyVerificationRequest: {
        findUnique: async () => null,
        upsert: async () => ({ status: "PENDING", requestedAt: new Date("2026-12-16T00:00:00Z"), reviewedAt: null, reviewerNote: null }),
      },
    };
    const service = new MatrimonyService(prisma as unknown as PrismaService);
    await expect(service.requestVerificationReview("user-1")).resolves.toEqual({
      status: "PENDING", requestedAt: "2026-12-16T00:00:00.000Z", reviewedAt: null, reviewerNote: null,
    });
  });

  it("rejects non-admin review access", async () => {
    const service = new MatrimonyService({} as PrismaService);
    await expect(service.listVerificationReviews(AdminRole.MODERATOR)).rejects.toBeInstanceOf(ForbiddenException);
  });

  it("audits a local profile review while explicitly recording no provider verification", async () => {
    let audit: unknown;
    const base = {
      id: "request-1", userId: "user-1", status: "PENDING", requestedAt: new Date("2026-12-16T00:00:00Z"), reviewedAt: null,
      reviewerNote: null, user: { id: "user-1", nickname: "Test member", countryCode: "+91", status: "ACTIVE", dateOfBirth: new Date("1990-01-01"), matrimonyProfile: { city: "Hyderabad", enabled: true, consentAt: new Date() } },
    };
    const saved = { ...base, status: "REVIEWED", reviewedAt: new Date("2026-12-16T01:00:00Z"), reviewerNote: "REVIEWED_LOCAL_PROFILE" };
    const tx = {
      matrimonyVerificationRequest: {
        findUnique: async () => base,
        updateMany: async () => ({ count: 1 }),
        findUniqueOrThrow: async () => saved,
      },
      adminAuditLog: { create: async (input: unknown) => { audit = input; } },
    };
    const prisma = { $transaction: async (work: (client: typeof tx) => unknown) => work(tx) };
    const service = new MatrimonyService(prisma as unknown as PrismaService);
    await expect(service.reviewVerificationRequest("admin-1", AdminRole.ADMIN, "request-1", "REVIEWED", "REVIEWED_LOCAL_PROFILE"))
      .resolves.toMatchObject({ status: "REVIEWED", userId: "user-1", reviewerNote: "REVIEWED_LOCAL_PROFILE" });
    expect(JSON.stringify(audit)).toContain('"verificationProviderConfigured":false');
  });
});
