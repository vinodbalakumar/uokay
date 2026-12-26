import { describe, expect, it, jest } from "@jest/globals";
import type { AvatarGenderCategory } from "@prisma/client";
// Optional IP geolocation provider is not under test here; keep this unit suite independent of its native data dependency.
jest.unstable_mockModule("./ip-geolocation.service.js", () => ({ IpGeolocationService: class {} }));
const { ProfileService } = await import("./profile.service.js");
import type { PrismaService } from "./prisma.service.js";

type Avatar = { id: string; avatarCode: string; genderCategory: AvatarGenderCategory; assetKey: string; displayName: string; sortOrder: number; isActive: boolean };

function harness({ gender = null, avatarUrl = null, defaultAvatarId = null, avatars = [] }: {
  gender?: "MALE" | "FEMALE" | "OTHER" | null;
  avatarUrl?: string | null;
  defaultAvatarId?: string | null;
  avatars?: Avatar[];
} = {}) {
  const account = {
    id: "user-1",
    dateOfBirth: new Date("1990-01-01T00:00:00.000Z"),
    fullName: "Asha Rao",
    nickname: "Asha",
    avatarUrl,
    bio: "Hello",
    languages: ["English"],
    interests: ["books", "travel", "music"],
    callAvailability: null,
    gender,
    discoveryPreference: null as "WOMEN" | "MEN" | "EVERYONE" | null,
    onboardingStep: 1,
    onboardingCompleted: false,
    audioCallsEnabled: true,
    videoCallsEnabled: true,
    waitingCallLeaseId: null as string | null,
    waitingCallMode: null as "AUDIO" | "VIDEO" | null,
    waitingCallExpiresAt: null as Date | null,
    waitingCallDirectAudioJoin: false,
    presencePreference: "ONLINE" as const,
    presencePreferenceStartsAt: null as Date | null,
    presencePreferenceExpiresAt: null as Date | null,
    defaultAvatarId,
    locationName: null as string | null,
    locationSource: null as "MANUAL" | "IP_GEOLOCATION" | "DEVICE_GPS" | "DEVICE_REGION" | null,
    locationCity: null as string | null,
    locationState: null as string | null,
    locationCountry: null as string | null,
    locationCountryCode: null as string | null,
    locationIsApproximate: null as boolean | null,
    locationUpdatedAt: null as Date | null,
    autoLocationEnabled: false,
    showLocation: false,
    status: "ACTIVE" as const,
    lastSeenAt: new Date(),
    initiatedCalls: [] as unknown[],
    receivedCalls: [] as unknown[],
  };
  const matchingAvatar = () => avatars.find((avatar) => avatar.id === account.defaultAvatarId) ?? null;
  const tx = {
    $queryRaw: jest.fn(async () => []),
    $executeRaw: jest.fn(async () => 0),
    callSession: { updateMany: jest.fn(async (args: unknown) => { void args; return { count: 0 }; }) },
    user: {
      findUnique: jest.fn(async () => ({ ...account, defaultAvatar: matchingAvatar() })),
      update: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
        Object.assign(account, data);
        return { ...account, defaultAvatar: matchingAvatar() };
      }),
      updateMany: jest.fn(async ({ where, data }: { where: { id: string; gender?: typeof account.gender; defaultAvatarId?: string | null; autoLocationEnabled?: boolean; locationUpdatedAt?: Date | null }; data: Record<string, unknown> }) => {
        if (where.id !== account.id || (Object.hasOwn(where, "gender") && where.gender !== account.gender) ||
          (Object.hasOwn(where, "defaultAvatarId") && where.defaultAvatarId !== account.defaultAvatarId) ||
          (Object.hasOwn(where, "autoLocationEnabled") && where.autoLocationEnabled !== account.autoLocationEnabled) ||
          (Object.hasOwn(where, "locationUpdatedAt") && where.locationUpdatedAt?.getTime() !== account.locationUpdatedAt?.getTime())) return { count: 0 };
        Object.assign(account, data);
        return { count: 1 };
      }),
    },
    avatarMaster: {
      findFirst: jest.fn(async ({ where }: { where: { id: string; isActive: boolean } }) => avatars.find((avatar) => avatar.id === where.id && avatar.isActive) ?? null),
      findMany: jest.fn(async ({ where }: { where: { genderCategory: AvatarGenderCategory; isActive: boolean } }) => avatars.filter((avatar) => avatar.genderCategory === where.genderCategory && avatar.isActive).map(({ id }) => ({ id }))),
    },
  };
  const prisma = { $transaction: jest.fn(async (action: (value: typeof tx) => unknown) => action(tx)) };
  return { service: new ProfileService(prisma as unknown as PrismaService), account, tx };
}

function avatar(id: string, genderCategory: AvatarGenderCategory): Avatar {
  return { id, avatarCode: id, genderCategory, assetKey: `uokay-avatar:${id}`, displayName: id, sortOrder: 1, isActive: true };
}

describe("ProfileService default avatar assignment", () => {
  it("repairs and persists a legacy placeholder nickname when the profile is loaded", async () => {
    const account = {
      id: "user-1", dateOfBirth: new Date("1990-01-01T00:00:00.000Z"), fullName: "Asha Rao", nickname: "New member",
      avatarUrl: null, bio: "Hello", languages: ["English"], interests: ["books"], callAvailability: null,
      gender: "FEMALE" as const, discoveryPreference: "MEN" as const, onboardingStep: 7, onboardingCompleted: true,
      audioCallsEnabled: true, videoCallsEnabled: false, defaultAvatarId: null, status: "ACTIVE" as const,
      lastSeenAt: new Date(), initiatedCalls: [] as unknown[], receivedCalls: [] as unknown[], defaultAvatar: null,
    };
    const prisma = {
      user: {
        updateMany: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
          Object.assign(account, data);
          return { count: 1 };
        }),
        findFirst: jest.fn(async () => ({ ...account })),
      },
    };
    const service = new ProfileService(prisma as never);

    const profile = await service.get("user-1");

    expect(["Sweety", "Bujji", "Puppy", "Chinni", "Bangaram", "Cutie", "Honey", "Dolly", "Angel", "Laddu"]).toContain(profile.nickname);
    expect(account.nickname).toBe(profile.nickname);
  });

  it("assigns and persists a gender-matched nickname when the submitted nickname is blank", async () => {
    const { service, account } = harness({ gender: "FEMALE" });
    account.nickname = "New member";

    const profile = await service.update("user-1", { nickname: "   " });

    expect(["Sweety", "Bujji", "Puppy", "Chinni", "Bangaram", "Cutie", "Honey", "Dolly", "Angel", "Laddu"]).toContain(profile.nickname);
    expect(account.nickname).toBe(profile.nickname);
  });

  it("uses a friendly gender-neutral nickname when gender is not reported", async () => {
    const { service } = harness();
    const profile = await service.update("user-1", { nickname: "" });
    expect(["Sparky", "Sunny", "Buddy", "Mithra", "Chinni", "Lucky", "Star", "Angel", "Bujji", "Champ"]).toContain(profile.nickname);
  });

  it("persists Away for exactly 48 hours and clears expiry for other presence choices", async () => {
    const { service, account, tx } = harness({ gender: "FEMALE" });
    const before = Date.now();
    const away = await service.update("user-1", { presencePreference: "AWAY" });
    expect(away.presencePreference).toBe("AWAY");
    expect(new Date(away.presencePreferenceStartsAt!).getTime()).toBeLessThanOrEqual(Date.now());
    expect(new Date(away.presencePreferenceExpiresAt!).getTime()).toBeGreaterThanOrEqual(before + 48 * 60 * 60 * 1000);
    expect(new Date(away.presencePreferenceExpiresAt!).getTime()).toBeLessThanOrEqual(Date.now() + 48 * 60 * 60 * 1000);
    const offline = await service.update("user-1", { presencePreference: "OFFLINE" });
    expect(offline.presencePreference).toBe("OFFLINE");
    expect(offline.presencePreferenceExpiresAt).toBeNull();
    expect(offline.presencePreferenceStartsAt).toBeNull();
    expect(account.presencePreference).toBe("OFFLINE");
    expect(tx.callSession.updateMany).toHaveBeenCalledWith(expect.objectContaining({ where: { receiverId: "user-1", status: "RINGING" }, data: expect.objectContaining({ status: "CANCELLED" }) }));
  });

  it("persists a custom Away interval and keeps a future schedule pending", async () => {
    const { service, account } = harness();
    const startsAt = new Date(Date.now() + 60 * 60 * 1000);
    const expiresAt = new Date(startsAt.getTime() + 4 * 60 * 60 * 1000);

    const profile = await service.update("user-1", { presencePreference: "AWAY", presencePreferenceStartsAt: startsAt.toISOString(), presencePreferenceExpiresAt: expiresAt.toISOString() });

    expect(profile.presencePreferenceStartsAt).toBe(startsAt.toISOString());
    expect(profile.presencePreferenceExpiresAt).toBe(expiresAt.toISOString());
    expect(account.presencePreferenceStartsAt).toEqual(startsAt);
    expect(account.presencePreferenceExpiresAt).toEqual(expiresAt);
    expect(profile.presence).toBe("AVAILABLE");
  });

  it("rejects an incomplete or reversed custom Away interval", async () => {
    const { service } = harness();
    await expect(service.update("user-1", { presencePreference: "AWAY", presencePreferenceStartsAt: new Date().toISOString() })).rejects.toMatchObject({ response: { code: "PRESENCE_SCHEDULE_INVALID" } });
    const startsAt = new Date(Date.now() + 60 * 60 * 1000);
    await expect(service.update("user-1", { presencePreference: "AWAY", presencePreferenceStartsAt: startsAt.toISOString(), presencePreferenceExpiresAt: new Date(startsAt.getTime() - 1000).toISOString() })).rejects.toMatchObject({ response: { code: "PRESENCE_SCHEDULE_INVALID" } });
  });

  it("assigns a gender-matched default on gender save and preserves the uploaded photo", async () => {
    const { service, account } = harness({
      avatarUrl: "https://images.example.test/asha.jpg",
      avatars: [avatar("f-01", "FEMALE"), avatar("m-01", "MALE"), avatar("n-01", "NEUTRAL")],
    });

    const profile = await service.update("user-1", { gender: "FEMALE" });

    expect(profile.defaultAvatarId).toBe("f-01");
    expect(profile.defaultAvatar?.genderCategory).toBe("FEMALE");
    expect(profile.avatarUrl).toBe("https://images.example.test/asha.jpg");
    expect(account.avatarUrl).toBe("https://images.example.test/asha.jpg");
  });

  it("replaces a mismatched default when the explicit gender changes", async () => {
    const { service } = harness({
      gender: "MALE",
      defaultAvatarId: "m-01",
      avatars: [avatar("f-01", "FEMALE"), avatar("m-01", "MALE")],
    });

    const profile = await service.update("user-1", { gender: "FEMALE" });

    expect(profile.defaultAvatarId).toBe("f-01");
    expect(profile.defaultAvatar?.genderCategory).toBe("FEMALE");
  });

  it("uses the neutral catalog for OTHER and unreported legacy gender", async () => {
    const avatars = [avatar("n-01", "NEUTRAL"), avatar("f-01", "FEMALE")];
    const other = harness({ avatars });
    expect((await other.service.update("user-1", { gender: "OTHER" })).defaultAvatarId).toBe("n-01");

    const legacy = harness({ avatars });
    const { ensureDefaultAvatarAssignment } = await import("./avatar-assignment.js");
    await legacy.service.update("user-1", { nickname: "Legacy" });
    // A null gender is resolved only to neutral when assignment is requested by completion.
    expect(legacy.account.defaultAvatarId).toBeNull();
    const tx = legacy.tx as unknown as import("@prisma/client").Prisma.TransactionClient;
    expect(await ensureDefaultAvatarAssignment(tx, "user-1")).toBe("n-01");
  });

  it("does not assign an avatar when the matching collection is empty", async () => {
    const { service } = harness();

    const profile = await service.update("user-1", { gender: "FEMALE" });

    expect(profile.defaultAvatarId).toBeNull();
    expect(profile.avatarUrl).toBeNull();
  });

  it("allows a different avatar collection without changing gender or matching preferences", async () => {
    const { service, account } = harness({ gender: "MALE", avatars: [avatar("f-01", "FEMALE")] });
    const profile = await service.update("user-1", { defaultAvatarId: "f-01" });
    expect(profile.defaultAvatarId).toBe("f-01");
    expect(account.gender).toBe("MALE");
    expect(account.discoveryPreference).toBeNull();
  });

  it("preserves the assigned fallback when a user removes their uploaded photo", async () => {
    const { service } = harness({
      gender: "FEMALE",
      avatarUrl: "https://images.example.test/asha.jpg",
      defaultAvatarId: "f-01",
      avatars: [avatar("f-01", "FEMALE")],
    });

    const profile = await service.update("user-1", { avatarUrl: null });

    expect(profile.avatarUrl).toBeNull();
    expect(profile.defaultAvatarId).toBe("f-01");
  });
});


describe("ProfileService paired location preference updates", () => {
  it("selects a newly entered manual city in the same patch as automatic opt-out", async () => {
    const { service, account } = harness();
    Object.assign(account, { autoLocationEnabled: true, showLocation: true, locationSource: "IP_GEOLOCATION", locationCity: "Old detected", locationCountry: "Old country" });
    const profile = await service.update("user-1", { autoLocationEnabled: false, manualLocationName: "New manual city" });
    expect(profile).toMatchObject({ autoLocationEnabled: false, locationSource: "IP_GEOLOCATION", manualLocationName: "New manual city", locationName: "New manual city", showLocation: true });
    expect(account.locationCity).toBe("Old detected");
  });

  it("does not select cached automatic location after opt-out without a manual value", async () => {
    const { service, account } = harness();
    Object.assign(account, { autoLocationEnabled: true, showLocation: true, locationSource: "IP_GEOLOCATION", locationCity: "Old detected", locationCountry: "Old country" });
    const profile = await service.update("user-1", { autoLocationEnabled: false });
    expect(profile).toMatchObject({ autoLocationEnabled: false, locationSource: "IP_GEOLOCATION", locationName: null, showLocation: true });
    expect(account.locationCity).toBe("Old detected");
  });
});

describe("consented device location fallback writes", () => {
  it("stores only place fields for an existing opted-in account, never manual or sharing fields", async () => {
    const { service, account, tx } = harness();
    account.locationName = "Owner-selected manual city";
    await service.saveDeviceLocation(account.id, { source: "DEVICE_GPS", city: "Phoenix", state: "Arizona", countryCode: "US" });
    expect(tx.user.updateMany).not.toHaveBeenCalled();
    account.autoLocationEnabled = true;
    await service.saveDeviceLocation(account.id, { source: "DEVICE_GPS", city: "Phoenix", state: "Arizona", countryCode: "US" });
    expect(account).toMatchObject({ locationName: "Owner-selected manual city", showLocation: false, locationCity: "Phoenix", locationState: "Arizona", locationCountryCode: "US", locationSource: "DEVICE_GPS" });
    const data = tx.user.updateMany.mock.calls[0]?.[0].data;
    expect(data).not.toHaveProperty("locationName");
    expect(data).not.toHaveProperty("showLocation");
    expect(data).not.toHaveProperty("latitude");
    expect(data).not.toHaveProperty("longitude");
    await service.saveDeviceLocation(account.id, { source: "DEVICE_REGION", countryCode: "IN" });
    expect(tx.user.updateMany).toHaveBeenCalledTimes(1);
    expect(account.locationCity).toBe("Phoenix");
    account.autoLocationEnabled = false;
    await service.saveDeviceLocation(account.id, { source: "DEVICE_GPS", city: "Another city", countryCode: "IN" });
    expect(tx.user.updateMany).toHaveBeenCalledTimes(1);
  });

  it("rejects invalid country, extra coordinate fields, and locale-derived fake city", async () => {
    const { service } = harness();
    await expect(service.saveDeviceLocation("user-1", { source: "DEVICE_REGION", countryCode: "ZZ" })).rejects.toThrow();
    await expect(service.saveDeviceLocation("user-1", { source: "DEVICE_REGION", city: "Fake", countryCode: "US" })).rejects.toThrow();
    await expect(service.saveDeviceLocation("user-1", { source: "DEVICE_GPS", countryCode: "US", latitude: 1 } as never)).rejects.toThrow();
  });
});

describe("Waiting Room preference revocation", () => {
  it.each([{presencePreference:"OFFLINE" as const},{presencePreference:"DO_NOT_DISTURB" as const},{audioCallsEnabled:false},{callAvailability:"VIDEO" as const}])("clears exact waiting context on receiver opt-out %j", async patch => {
    const { service, account, tx } = harness();
    account.waitingCallLeaseId = "wait";
    account.waitingCallMode = "AUDIO";
    account.waitingCallExpiresAt = new Date(Date.now()+30_000);
    await service.update("user-1",patch);
    expect(account).toMatchObject({waitingCallLeaseId:null,waitingCallMode:null,waitingCallExpiresAt:null});
    expect(tx.$queryRaw).toHaveBeenCalled();
    await service.update("user-1",{presencePreference:"ONLINE",audioCallsEnabled:true});
    expect(account.waitingCallLeaseId).toBeNull();
  });
  it("keeps selected audio waiting when only video is disabled", async () => {
    const {service,account}=harness();
    account.waitingCallLeaseId="wait";
    account.waitingCallMode="AUDIO";
    account.waitingCallExpiresAt=new Date(Date.now()+30_000);
    await service.update("user-1",{videoCallsEnabled:false});
    expect(account.waitingCallLeaseId).toBe("wait");
  });
});
