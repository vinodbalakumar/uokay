import { describe, expect, it, jest } from "@jest/globals";
import { BadRequestException } from "@nestjs/common";
import { OnboardingService } from "./onboarding.service.js";

describe("OnboardingService", () => {
  it("persists the requested resumable step", async () => {
    const prisma = { user: { update: async (args: { data: { onboardingStep: number } }) => ({ onboardingStep: args.data.onboardingStep, onboardingCompleted: false }) } };
    await expect(new OnboardingService(prisma as never).saveProgress("member", 4)).resolves.toEqual({ onboardingStep: 4, onboardingCompleted: false });
  });

  it("derives the first missing requirement while preserving completed steps", async () => {
    const updates: unknown[] = [];
    const prisma = {
      user: {
        findUnique: async () => ({ onboardingStep: 1, onboardingCompleted: false, dateOfBirth: new Date("1990-01-01T00:00:00.000Z"), gender: "MALE", discoveryPreference: "WOMEN", languages: ["hi"], interests: ["music"], fullName: "Member", nickname: "Member", bio: "Hello" }),
        update: async (args: unknown) => { updates.push(args); return {}; },
      },
    };
    await expect(new OnboardingService(prisma as never).status("member")).resolves.toEqual({ onboardingStep: 4, onboardingCompleted: false });
    expect(updates).toEqual([{ where: { id: "member" }, data: { onboardingStep: 4 } }]);
  });

  it("resumes an incomplete record at the final real step when the stored step is 7", async () => {
    const prisma = {
      user: {
        findUnique: async () => ({ onboardingStep: 7, onboardingCompleted: false, dateOfBirth: new Date("1990-01-01T00:00:00.000Z"), gender: "MALE", discoveryPreference: "WOMEN", languages: ["hi"], interests: ["music", "travel", "art"], fullName: "Member", nickname: "Member", bio: "Hello" }),
        update: async () => ({}),
      },
    };
    await expect(new OnboardingService(prisma as never).status("member")).resolves.toEqual({ onboardingStep: 6, onboardingCompleted: false });
  });

  it("rejects completion until required profile data and selections are valid", async () => {
    const findUnique = jest.fn(async () => ({
      dateOfBirth: new Date("1990-01-01T00:00:00.000Z"), gender: "MALE" as const, discoveryPreference: "WOMEN" as const,
      fullName: "Member", nickname: "Member", bio: "Hello", languages: ["en"], interests: ["music"],
    }));
    const update = jest.fn(async () => ({ onboardingStep: 7, onboardingCompleted: true }));
    const tx = { user: { findUnique, update }, avatarMaster: { findMany: jest.fn() } };
    const service = new OnboardingService({ $transaction: async (action: (value: typeof tx) => unknown) => action(tx) } as never);
    await expect(service.complete("member")).rejects.toBeInstanceOf(BadRequestException);
    expect(update).not.toHaveBeenCalled();
  });

  it("assigns the gender-matched avatar atomically with onboarding completion", async () => {
    const user = {
      dateOfBirth: new Date("1990-01-01T00:00:00.000Z"), gender: "FEMALE" as const, discoveryPreference: "MEN" as const,
      fullName: "Member", nickname: "Member", bio: "Hello", languages: ["en"], interests: ["music", "travel", "art"],
      id: "member", defaultAvatarId: null as string | null, onboardingStep: 6, onboardingCompleted: false,
    };
    const tx = {
      user: {
        findUnique: jest.fn(async () => ({ ...user, defaultAvatar: null })),
        updateMany: jest.fn(async ({ data }: { data: { defaultAvatarId: string | null } }) => { Object.assign(user, data); return { count: 1 }; }),
        update: jest.fn(async ({ data }: { data: { onboardingStep: number; onboardingCompleted: boolean } }) => { Object.assign(user, data); return { onboardingStep: user.onboardingStep, onboardingCompleted: user.onboardingCompleted }; }),
      },
      avatarMaster: { findMany: jest.fn(async () => [{ id: "female-01" }]) },
    };
    const service = new OnboardingService({ $transaction: async (action: (value: typeof tx) => unknown) => action(tx) } as never);

    await expect(service.complete("member")).resolves.toEqual({ onboardingStep: 7, onboardingCompleted: true });
    expect(user.defaultAvatarId).toBe("female-01");
  });

  it("replaces the database placeholder with a persisted gender-matched nickname on completion", async () => {
    const user = {
      dateOfBirth: new Date("1990-01-01T00:00:00.000Z"), gender: "MALE" as const, discoveryPreference: "WOMEN" as const,
      fullName: "Member", nickname: "New member", bio: "Hello", languages: ["en"], interests: ["music", "travel", "art"],
      id: "member", defaultAvatarId: "male-01" as string | null, onboardingStep: 6, onboardingCompleted: false,
    };
    const tx = {
      user: {
        findUnique: jest.fn(async () => ({ ...user, defaultAvatar: null })),
        updateMany: jest.fn(async ({ data }: { data: { defaultAvatarId: string | null } }) => { Object.assign(user, data); return { count: 1 }; }),
        update: jest.fn(async ({ data }: { data: { onboardingStep: number; onboardingCompleted: boolean; nickname?: string } }) => { Object.assign(user, data); return { onboardingStep: user.onboardingStep, onboardingCompleted: user.onboardingCompleted }; }),
      },
      avatarMaster: { findMany: jest.fn(async () => [{ id: "male-01" }]) },
    };
    const service = new OnboardingService({ $transaction: async (action: (value: typeof tx) => unknown) => action(tx) } as never);

    await service.complete("member");
    expect(["Rocky", "Sunny", "Buddy", "Champ", "Bujjigadu", "Tiger", "Lucky", "Mithra", "Hero", "Chinnu"]).toContain(user.nickname);
  });
});
