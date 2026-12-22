import { BadRequestException, ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import type { FavouriteUser, FavouritesResponse } from "@uokay/contracts";
import { PrismaService } from "./prisma.service.js";
import { toUserProfile } from "./users.js";

const ENGAGED_CALLS = ["QUEUED", "RINGING", "ACTIVE"] as const;

@Injectable()
export class FavouritesService {
  constructor(private readonly prisma: PrismaService) {}

  async list(ownerId: string): Promise<FavouritesResponse> {
    const owner = await this.prisma.user.findFirst({ where: { id: ownerId, status: "ACTIVE" }, select: { notifyFavouriteOnline: true } });
    if (!owner) throw new NotFoundException({ code: "ACCOUNT_UNAVAILABLE", message: "This account is not available." });
    const items = await this.prisma.userFavourite.findMany({
      where: {
        ownerId,
        target: {
          status: "ACTIVE",
          blocksMade: { none: { blockedId: ownerId } },
          blocksReceived: { none: { blockerId: ownerId } },
        },
      },
      orderBy: [{ createdAt: "desc" }, { id: "asc" }],
      include: {
        target: {
          include: {
            defaultAvatar: true,
            initiatedCalls: { where: { status: { in: [...ENGAGED_CALLS] } }, select: { id: true } },
            receivedCalls: { where: { status: { in: [...ENGAGED_CALLS] } }, select: { id: true } },
          },
        },
      },
    });
    return { items: items.map(({ target }) => toUserProfile(target) as FavouriteUser), notifyWhenOnline: owner.notifyFavouriteOnline };
  }

  async add(ownerId: string, targetId: string): Promise<{ userId: string; createdAt: string }> {
    if (ownerId === targetId) throw new BadRequestException({ code: "SELF_FAVOURITE", message: "You cannot favourite your own account." });
    const target = await this.prisma.user.findFirst({ where: { id: targetId, status: "ACTIVE" }, select: { id: true } });
    if (!target) throw new NotFoundException({ code: "USER_NOT_FOUND", message: "This account was not found." });
    const blocked = await this.prisma.userBlock.findFirst({
      where: { OR: [{ blockerId: ownerId, blockedId: targetId }, { blockerId: targetId, blockedId: ownerId }] }, select: { id: true },
    });
    if (blocked) throw new ConflictException({ code: "USER_BLOCKED", message: "This account cannot be added to favourites." });
    try {
      const favourite = await this.prisma.userFavourite.create({ data: { ownerId, targetId } });
      return { userId: favourite.targetId, createdAt: favourite.createdAt.toISOString() };
    } catch (error) {
      if (hasDatabaseErrorCode(error, "P2002")) {
        throw new ConflictException({ code: "ALREADY_FAVOURITE", message: "This account is already in your favourites." });
      }
      if (hasDatabaseErrorCode(error, "P2003")) {
        throw new NotFoundException({ code: "USER_NOT_FOUND", message: "This account was not found." });
      }
      throw error;
    }
  }

  async remove(ownerId: string, targetId: string): Promise<{ removed: true }> {
    const deleted = await this.prisma.userFavourite.deleteMany({ where: { ownerId, targetId } });
    if (!deleted.count) throw new NotFoundException({ code: "FAVOURITE_NOT_FOUND", message: "This account is not in your favourites." });
    return { removed: true };
  }

  async setNotifyWhenOnline(ownerId: string, enabled: boolean): Promise<{ enabled: boolean }> {
    const result = await this.prisma.user.updateMany({ where: { id: ownerId, status: "ACTIVE" }, data: { notifyFavouriteOnline: enabled } });
    if (result.count !== 1) throw new NotFoundException({ code: "ACCOUNT_UNAVAILABLE", message: "This account is not available." });
    return { enabled };
  }
}

function hasDatabaseErrorCode(error: unknown, code: string): boolean {
  return typeof error === "object" && error !== null && "code" in error && (error as { code?: unknown }).code === code;
}
