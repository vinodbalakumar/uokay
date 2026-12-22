import { jest } from "@jest/globals";
import type { PrismaService } from "./prisma.service.js";
import { SafetyService } from "./safety.service.js";

describe("SafetyService blocked accounts", () => {
  const ownerId = "owner-1";
  const blockedId = "blocked-1";
  const findMany = jest.fn<() => Promise<Array<{
    createdAt: Date;
    blocked: { id: string; nickname: string; avatarUrl: string | null; bio: string | null; languages: string[]; interests: string[] };
  }>>>();
  const deleteMany = jest.fn<(args: { where: { blockerId: string; blockedId: string } }) => Promise<{ count: number }>>();
  const prisma = {
    userBlock: { findMany, deleteMany },
  } as unknown as PrismaService;
  const service = new SafetyService(prisma);

  beforeEach(() => jest.clearAllMocks());

  it("lists only owner-scoped blocks and returns profile-safe fields with the blocked date", async () => {
    findMany.mockResolvedValue([{
      createdAt: new Date("2026-12-12T10:00:00.000Z"),
      blocked: {
        id: blockedId,
        nickname: "A member",
        avatarUrl: null,
        bio: "Likes music",
        languages: ["English"],
        interests: ["Music"],
      },
    }]);

    await expect(service.listBlocks(ownerId)).resolves.toEqual([{
      id: blockedId,
      nickname: "A member",
      avatarUrl: null,
      bio: "Likes music",
      languages: ["English"],
      interests: ["Music"],
      blockedAt: "2026-12-12T10:00:00.000Z",
    }]);
    expect(findMany).toHaveBeenCalledWith({
      where: { blockerId: ownerId },
      orderBy: { createdAt: "desc" },
      select: {
        createdAt: true,
        blocked: { select: { id: true, nickname: true, avatarUrl: true, bio: true, languages: true, interests: true } },
      },
    });
  });

  it("unblocks only for the requesting owner and remains successful when already unblocked", async () => {
    deleteMany.mockResolvedValue({ count: 0 });
    await expect(service.unblock(ownerId, blockedId)).resolves.toEqual({ unblocked: true });
    expect(deleteMany).toHaveBeenCalledWith({ where: { blockerId: ownerId, blockedId } });
  });

  it("removes favourite relationships in both directions inside the successful block transaction", async () => {
    const favouriteDeleteMany = jest.fn<() => Promise<{ count: number }>>().mockResolvedValue({ count: 1 });
    const tx = {
      $queryRaw: jest.fn(async () => []),
      userBlock: { upsert: async () => ({}) },
      userFavourite: { deleteMany: favouriteDeleteMany },
      callSession: { updateMany: async () => ({ count: 0 }) },
      roomParticipant: { findMany: async () => [] },
    };
    const transactionalService = new SafetyService({
      user: { findFirst: async () => ({ id: blockedId }) },
      $transaction: async (operation: (transaction: typeof tx) => Promise<unknown>) => operation(tx),
    } as unknown as PrismaService);

    await expect(transactionalService.block(ownerId, blockedId)).resolves.toEqual({ blocked: true });
    expect(tx.$queryRaw).toHaveBeenCalledTimes(1);
    expect(favouriteDeleteMany).toHaveBeenCalledWith({ where: { OR: [{ ownerId, targetId: blockedId }, { ownerId: blockedId, targetId: ownerId }] } });
  });
});
