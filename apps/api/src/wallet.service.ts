import { BadRequestException, ConflictException, ForbiddenException, Injectable } from "@nestjs/common";
import type { DemoWalletView, QaCoinPackage, RoomGift, VirtualGiftCatalogItem } from "@uokay/contracts";
import type { Prisma } from "@prisma/client";
import { PrismaService } from "./prisma.service.js";
import { configuration } from "./config.js";
import { eligibleQaDemoAccount, qaDemoEnabled } from "./qa-demo-eligibility.js";

export const VIRTUAL_GIFT_CATALOG: VirtualGiftCatalogItem[] = [
  { code: "heart", label: "Heart", emoji: "💛", credits: 5 },
  { code: "flower", label: "Flower", emoji: "🌼", credits: 25 },
  { code: "spark", label: "Spark", emoji: "✨", credits: 50 },
  { code: "celebration", label: "Celebration", emoji: "🎉", credits: 100 },
];

const DEMO_GRANT_CREDITS = 100;
const TEST_PACKAGES: QaCoinPackage[] = [
  { id: "qa100", credits: 100, currency: "USD", simulatedPriceCents: 99 },
  { id: "qa500", credits: 500, currency: "USD", simulatedPriceCents: 499 },
  { id: "qa1000", credits: 1000, currency: "USD", simulatedPriceCents: 999 },
];
const QA_PURCHASE_REASON = "QA_TEST_COIN_PURCHASE:";
const QA_PURCHASE_DAILY_LIMIT = 3;
const giftInclude = { sender: { select: { id: true, nickname: true } }, recipient: { select: { id: true, nickname: true } } } satisfies Prisma.VirtualGiftInclude;
type GiftRecord = Prisma.VirtualGiftGetPayload<{ include: typeof giftInclude }>;

@Injectable()
export class WalletService {
  constructor(private readonly prisma: PrismaService) {}

  async wallet(userId: string): Promise<DemoWalletView> {
    await this.assertActiveUser(userId);
    const [credits, debits, grant, entries, qaUser] = await Promise.all([
      this.prisma.ledgerEntry.aggregate({ where: { userId, direction: "CREDIT" }, _sum: { credits: true } }),
      this.prisma.ledgerEntry.aggregate({ where: { userId, direction: "DEBIT" }, _sum: { credits: true } }),
      this.prisma.demoCreditGrant.findUnique({ where: { userId }, select: { id: true } }),
      this.prisma.ledgerEntry.findMany({ where: { userId }, orderBy: { createdAt: "desc" }, take: 20 }),
      qaDemoEnabled("QA_COIN_PURCHASE_ENABLED") ? this.prisma.user.findUnique({ where: { id: userId }, select: { phoneE164: true, qaTestAccount: true, status: true, acceptedTermsAt: true, acceptedPrivacyAt: true } }) : Promise.resolve(null),
    ]);
    return {
      balance: (credits._sum.credits ?? 0) - (debits._sum.credits ?? 0),
      unit: "DEMO_UCOINS",
      isSimulation: true,
      hasCashValue: false,
      purchasable: false,
      redeemable: false,
      grantAvailable: grant === null,
      ...(eligibleQaDemoAccount(qaUser) ? { qaCoinPackages: TEST_PACKAGES } : {}),
      entries: entries.map((entry) => ({ id: entry.id, direction: entry.direction, credits: entry.credits, reason: entry.reason, createdAt: entry.createdAt.toISOString() })),
    };
  }

  async simulateQaPurchase(userId: string, packageId: string, idempotencyKey: string): Promise<DemoWalletView> {
    if (!qaDemoEnabled("QA_COIN_PURCHASE_ENABLED")) throw new ForbiddenException({ code: "QA_PURCHASE_DISABLED", message: "Test coin purchases are disabled." });
    const selected = TEST_PACKAGES.find(item => item.id === packageId);
    if (!selected) throw new BadRequestException({ code: "QA_PACKAGE_UNKNOWN", message: "Choose a QA package." });
    await this.prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM users WHERE id=${userId}::uuid FOR UPDATE`;
      const owner = await tx.user.findUnique({ where: { id: userId }, select: { phoneE164: true, qaTestAccount: true, status: true, acceptedTermsAt: true, acceptedPrivacyAt: true } });
      if (!eligibleQaDemoAccount(owner)) throw new ForbiddenException({ code: "QA_PURCHASE_DISABLED", message: "Test purchases require an enrolled private QA account." });
      const prior = await tx.ledgerEntry.findFirst({ where: { userId, referenceId: idempotencyKey, reason: { startsWith: QA_PURCHASE_REASON } } });
      if (prior) {
        if (prior.reason !== QA_PURCHASE_REASON + selected.id) throw new ConflictException({ code: "QA_PURCHASE_CONFLICT", message: "This test request was already used for another package." });
        return;
      }
      const count = await tx.ledgerEntry.count({ where: { userId, reason: { startsWith: QA_PURCHASE_REASON }, createdAt: { gte: new Date(Date.now() - 86400000) } } });
      if (count >= QA_PURCHASE_DAILY_LIMIT) throw new ConflictException({ code: "QA_PURCHASE_LIMIT", message: "Three simulated test packages per 24 hours." });
      await tx.ledgerEntry.create({ data: { userId, direction: "CREDIT", credits: selected.credits, reason: QA_PURCHASE_REASON + selected.id, referenceId: idempotencyKey } });
    }, { isolationLevel: "ReadCommitted" });
    return this.wallet(userId);
  }

  async grantDemoCredits(userId: string): Promise<DemoWalletView> {
    if (configuration.nodeEnv !== "development") throw new ForbiddenException({ code: "DEMO_WALLET_UNAVAILABLE", message: "Demo credits are available only in local development." });
    await this.assertActiveUser(userId);
    try {
      await this.prisma.$transaction(async (tx) => {
        const existing = await tx.demoCreditGrant.findUnique({ where: { userId }, select: { id: true } });
        if (existing) return;
        const grant = await tx.demoCreditGrant.create({ data: { userId, credits: DEMO_GRANT_CREDITS } });
        await tx.ledgerEntry.create({ data: { userId, direction: "CREDIT", credits: DEMO_GRANT_CREDITS, reason: "LOCAL_DEMO_GRANT", referenceId: grant.id } });
      }, { isolationLevel: "Serializable" });
    } catch (error) {
      if (isUniqueConstraintError(error)) return this.wallet(userId);
      if (isSerializationError(error)) throw new ConflictException({ code: "WALLET_CHANGED", message: "The demo wallet changed while credits were being granted. Refresh and try again." });
      throw error;
    }
    return this.wallet(userId);
  }

  async giftCatalog(userId: string, roomId: string): Promise<VirtualGiftCatalogItem[]> {
    await this.assertRoomMember(userId, roomId);
    return VIRTUAL_GIFT_CATALOG;
  }

  async roomGifts(userId: string, roomId: string): Promise<RoomGift[]> {
    await this.assertRoomMember(userId, roomId);
    const gifts = await this.prisma.virtualGift.findMany({ where: { roomId }, include: giftInclude, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 30 });
    return gifts.map((gift) => this.toRoomGift(gift));
  }

  async sendRoomGift(userId: string, roomId: string, recipientId: string, giftCode: string, idempotencyKey: string): Promise<RoomGift> {
    const gift = VIRTUAL_GIFT_CATALOG.find((item) => item.code === giftCode);
    if (!gift) throw new BadRequestException({ code: "GIFT_UNKNOWN", message: "Choose a gift from the room catalog." });
    if (userId === recipientId) throw new BadRequestException({ code: "GIFT_SELF_SEND", message: "Choose another room member to receive the gift." });
    await this.assertActiveUser(userId);
    try {
      const result = await this.prisma.$transaction(async (tx) => {
        const room = await tx.liveRoom.findUnique({ where: { id: roomId }, select: { status: true } });
        if (!room || room.status !== "LIVE") throw new ConflictException({ code: "ROOM_ENDED", message: "Gifts can only be sent in a live room." });
        const memberships = await tx.roomParticipant.findMany({
          where: { roomId, userId: { in: [userId, recipientId] }, leftAt: null, user: { status: "ACTIVE" } },
          select: { userId: true },
        });
        if (memberships.length !== 2) throw new ForbiddenException({ code: "ROOM_MEMBERSHIP_REQUIRED", message: "Both people must be active members of this live room." });
        const prior = await tx.virtualGift.findUnique({ where: { senderId_idempotencyKey: { senderId: userId, idempotencyKey } }, include: giftInclude });
        if (prior) {
          if (prior.roomId !== roomId || prior.recipientId !== recipientId || prior.giftCode !== gift.code) throw new ConflictException({ code: "GIFT_IDEMPOTENCY_CONFLICT", message: "This idempotency key was already used for a different gift." });
          return prior;
        }
        const blocked = await tx.userBlock.findFirst({ where: { OR: [{ blockerId: userId, blockedId: recipientId }, { blockerId: recipientId, blockedId: userId }] }, select: { id: true } });
        if (blocked) throw new ForbiddenException({ code: "ROOM_BLOCKED_PAIR", message: "Gifts are unavailable between blocked accounts." });
        const [credits, debits] = await Promise.all([
          tx.ledgerEntry.aggregate({ where: { userId, direction: "CREDIT" }, _sum: { credits: true } }),
          tx.ledgerEntry.aggregate({ where: { userId, direction: "DEBIT" }, _sum: { credits: true } }),
        ]);
        const balance = (credits._sum.credits ?? 0) - (debits._sum.credits ?? 0);
        if (balance < gift.credits) throw new ConflictException({ code: "WALLET_INSUFFICIENT_DEMO_CREDITS", message: "There are not enough demo UCoins for this gift." });
        const created = await tx.virtualGift.create({ data: { roomId, senderId: userId, recipientId, idempotencyKey, giftCode: gift.code, credits: gift.credits }, include: giftInclude });
        await tx.ledgerEntry.createMany({ data: [
          { userId, direction: "DEBIT", credits: gift.credits, reason: "VIRTUAL_GIFT_SENT", referenceId: created.id },
          { userId: recipientId, direction: "CREDIT", credits: gift.credits, reason: "VIRTUAL_GIFT_RECEIVED", referenceId: created.id },
        ] });
        return created;
      }, { isolationLevel: "Serializable" });
      return this.toRoomGift(result);
    } catch (error) {
      if (isSerializationError(error)) throw new ConflictException({ code: "WALLET_CHANGED", message: "The room or demo wallet changed while this gift was being sent. Refresh and try again." });
      if (isUniqueConstraintError(error)) {
        const prior = await this.prisma.virtualGift.findUnique({ where: { senderId_idempotencyKey: { senderId: userId, idempotencyKey } }, include: giftInclude });
        if (prior && prior.roomId === roomId && prior.recipientId === recipientId && prior.giftCode === gift.code) return this.toRoomGift(prior);
        throw new ConflictException({ code: "GIFT_IDEMPOTENCY_CONFLICT", message: "This gift request was already processed." });
      }
      throw error;
    }
  }

  private async assertActiveUser(userId: string): Promise<void> {
    const user = await this.prisma.user.findFirst({ where: { id: userId, status: "ACTIVE" }, select: { id: true } });
    if (!user) throw new ForbiddenException({ code: "ACCOUNT_UNAVAILABLE", message: "An active account is required for demo credits." });
  }

  private async assertRoomMember(userId: string, roomId: string): Promise<void> {
    await this.assertActiveUser(userId);
    const membership = await this.prisma.roomParticipant.findFirst({ where: { roomId, userId, leftAt: null, user: { status: "ACTIVE" }, room: { status: "LIVE" } }, select: { id: true } });
    if (!membership) throw new ForbiddenException({ code: "ROOM_MEMBERSHIP_REQUIRED", message: "Join the live room to use its gift features." });
  }

  private toRoomGift(gift: GiftRecord): RoomGift {
    const giftInfo = VIRTUAL_GIFT_CATALOG.find((item) => item.code === gift.giftCode);
    return { id: gift.id, roomId: gift.roomId, senderId: gift.senderId, senderNickname: gift.sender.nickname, recipientId: gift.recipientId, recipientNickname: gift.recipient.nickname, giftCode: gift.giftCode, giftLabel: giftInfo?.label ?? gift.giftCode, credits: gift.credits, createdAt: gift.createdAt.toISOString() };
  }
}

function isUniqueConstraintError(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "P2002";
}

function isSerializationError(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "P2034";
}
