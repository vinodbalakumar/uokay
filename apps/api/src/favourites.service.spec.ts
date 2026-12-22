import { jest } from "@jest/globals";
import { ConflictException, NotFoundException } from "@nestjs/common";
import { FavouritesService } from "./favourites.service.js";
import type { PrismaService } from "./prisma.service.js";

const ownerId = "d5192b92-d6d8-4f1b-a693-1fc13bb8b5a7";
const targetId = "9bcba31e-4882-4750-8fe0-75dd335c9247";

const profile = {
  id: targetId,
  dateOfBirth: new Date("1990-01-01T00:00:00.000Z"),
  nickname: "Asha",
  avatarUrl: null,
  bio: null,
  languages: ["English"],
  interests: [],
  lastSeenAt: new Date(),
  offlineSinceAt: null,
  presencePreference: "ONLINE" as const,
  presencePreferenceStartsAt: null,
  presencePreferenceExpiresAt: null,
  callAvailability: "AUDIO" as const,
  gender: "FEMALE" as const,
  audioCallsEnabled: true,
  videoCallsEnabled: false,
  defaultAvatarId: null,
  defaultAvatar: null,
  initiatedCalls: [],
  receivedCalls: [],
};

describe("FavouritesService", () => {
  it("returns private owner favourites with API-authoritative presence and call preferences", async () => {
    const findMany = jest.fn<() => Promise<unknown[]>>().mockResolvedValue([{ target: profile }]);
    const prisma = {
      user: { findFirst: async () => ({ notifyFavouriteOnline: false }) },
      userFavourite: { findMany },
    };
    const service = new FavouritesService(prisma as unknown as PrismaService);

    await expect(service.list(ownerId)).resolves.toMatchObject({
      notifyWhenOnline: false,
      items: [{ id: targetId, nickname: "Asha", presence: "AVAILABLE", audioCallsEnabled: true, videoCallsEnabled: false }],
    });
    expect(findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ ownerId, target: expect.objectContaining({ status: "ACTIVE" }) }),
    }));
  });

  it("does not expose favourites if the authenticated account is unavailable", async () => {
    const service = new FavouritesService({ user: { findFirst: async () => null } } as unknown as PrismaService);
    await expect(service.list(ownerId)).rejects.toBeInstanceOf(NotFoundException);
  });

  it("prevents duplicate database records from becoming duplicate success records", async () => {
    const duplicate = Object.assign(new Error("unique violation"), { code: "P2002" });
    const service = new FavouritesService({
      user: { findFirst: async () => ({ id: targetId }) },
      userBlock: { findFirst: async () => null },
      userFavourite: { create: async () => { throw duplicate; } },
    } as unknown as PrismaService);
    await expect(service.add(ownerId, targetId)).rejects.toBeInstanceOf(ConflictException);
  });

  it("persists notification preference without claiming a notification delivery", async () => {
    const updateMany = jest.fn<() => Promise<{ count: number }>>().mockResolvedValue({ count: 1 });
    const service = new FavouritesService({ user: { updateMany } } as unknown as PrismaService);
    await expect(service.setNotifyWhenOnline(ownerId, true)).resolves.toEqual({ enabled: true });
    expect(updateMany).toHaveBeenCalledWith({ where: { id: ownerId, status: "ACTIVE" }, data: { notifyFavouriteOnline: true } });
  });
});
