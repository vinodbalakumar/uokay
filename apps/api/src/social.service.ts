import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import type { ChatMessage, ConversationSummary, FriendRequestView, FriendsOverview,FollowDirection,FollowSummary,UserProfile, PaginatedResponse } from "@uokay/contracts";
import { FriendRequestStatus, Prisma } from "@prisma/client";
import { PrismaService } from "./prisma.service.js";
import { toUserProfile } from "./users.js";

const userSelect = {
  id: true, phoneE164: true, countryCode: true, dateOfBirth: true, nickname: true, avatarUrl: true,
  bio: true, languages: true, locationName: true, offlineSinceAt: true, interests: true, callAvailability: true, status: true, isDevelopmentSeed: true,
  gender: true, audioCallsEnabled: true, videoCallsEnabled: true, defaultAvatarId: true,
  defaultAvatar: { select: { id: true, avatarCode: true, genderCategory: true, assetKey: true, displayName: true } },
  acceptedTermsAt: true, acceptedTermsVersion: true, lastSeenAt: true, createdAt: true, updatedAt: true,
  initiatedCalls: { where: { status: { in: ["QUEUED", "RINGING", "ACTIVE"] } }, select: { id: true } },
  receivedCalls: { where: { status: { in: ["QUEUED", "RINGING", "ACTIVE"] } }, select: { id: true } },
} satisfies Prisma.UserSelect;

// Existing public-profile presentation fields only. Don't read phone, country, private location or auth metadata.
const followProfileSelect={
 id:true,dateOfBirth:true,nickname:true,avatarUrl:true,bio:true,languages:true,interests:true,lastSeenAt:true,offlineSinceAt:true,
 callAvailability:true,gender:true,audioCallsEnabled:true,videoCallsEnabled:true,defaultAvatarId:true,celebrityApproved:true,
 presencePreference:true,presencePreferenceStartsAt:true,presencePreferenceExpiresAt:true,
 defaultAvatar:{select:{id:true,avatarCode:true,genderCategory:true,assetKey:true,displayName:true}},
 initiatedCalls:{where:{status:{in:["QUEUED","RINGING","ACTIVE"]}},select:{id:true}},
 receivedCalls:{where:{status:{in:["QUEUED","RINGING","ACTIVE"]}},select:{id:true}},
} satisfies Prisma.UserSelect;

@Injectable()
export class SocialService {
  constructor(private readonly prisma: PrismaService) {}

  private async followScope(tx:Prisma.TransactionClient,userId:string){
    const owner=await tx.user.findFirst({where:{id:userId,status:"ACTIVE"},select:{id:true}});
    if(!owner)throw new ForbiddenException({code:"ACCOUNT_UNAVAILABLE",message:"An active account is required."});
    const blocks=await tx.userBlock.findMany({where:{OR:[{blockerId:userId},{blockedId:userId}]},select:{blockerId:true,blockedId:true}});
    const excluded=[...new Set([userId,...blocks.flatMap(row=>[row.blockerId,row.blockedId])])];
    return {
      following:{followerId:userId,creatorId:{notIn:excluded},creator:{status:"ACTIVE"}} satisfies Prisma.CreatorFollowWhereInput,
      followers:{creatorId:userId,followerId:{notIn:excluded},follower:{status:"ACTIVE"}} satisfies Prisma.CreatorFollowWhereInput,
    };
  }

  async followSummary(userId:string):Promise<FollowSummary>{
    return this.prisma.$transaction(async tx=>{
      const scope=await this.followScope(tx,userId);
      const [following,followers]=await Promise.all([tx.creatorFollow.count({where:scope.following}),tx.creatorFollow.count({where:scope.followers})]);
      return {following,followers};
    },{isolationLevel:"RepeatableRead"});
  }

  async followList(userId:string,direction:FollowDirection,page:number,pageSize:number):Promise<PaginatedResponse<UserProfile>>{
    if(direction!=="following"&&direction!=="followers")throw new BadRequestException({code:"FOLLOW_DIRECTION_INVALID",message:"Choose following or followers."});
    if(!Number.isSafeInteger(page)||page<1||page>1000||!Number.isSafeInteger(pageSize)||pageSize<1||pageSize>50)throw new BadRequestException({code:"FOLLOW_PAGE_INVALID",message:"Invalid follow list page."});
    return this.prisma.$transaction(async tx=>{
      const scope=await this.followScope(tx,userId);
      const where=scope[direction];
      const pagination={where,orderBy:[{createdAt:"desc" as const},{followerId:"asc" as const},{creatorId:"asc" as const}],skip:(page-1)*pageSize,take:pageSize};
      const items=direction==="following"
        ? (await tx.creatorFollow.findMany({...pagination,select:{creator:{select:followProfileSelect}}})).map(row=>toUserProfile(row.creator))
        : (await tx.creatorFollow.findMany({...pagination,select:{follower:{select:followProfileSelect}}})).map(row=>toUserProfile(row.follower));
      const total=await tx.creatorFollow.count({where});
      return {items,page,pageSize,total};
    },{isolationLevel:"RepeatableRead"});
  }

  async followStatus(userId:string,targetId:string) {
    await this.ensureDistinct(userId,targetId);await this.ensureActivePair(userId,targetId);await this.ensureNotBlocked(userId,targetId);
    return {creatorId:targetId,isFollowing:!!await this.prisma.creatorFollow.findUnique({where:{followerId_creatorId:{followerId:userId,creatorId:targetId}},select:{followerId:true}})};
  }

  async followMember(userId:string,targetId:string) {
    await this.followStatus(userId,targetId);
    await this.prisma.creatorFollow.upsert({where:{followerId_creatorId:{followerId:userId,creatorId:targetId}},create:{followerId:userId,creatorId:targetId},update:{}});
    return {creatorId:targetId,isFollowing:true};
  }

  async unfollowMember(userId:string,targetId:string) {
    await this.ensureDistinct(userId,targetId);
    await this.prisma.creatorFollow.deleteMany({where:{followerId:userId,creatorId:targetId}});
    return {creatorId:targetId,isFollowing:false};
  }

  async friends(userId: string): Promise<FriendsOverview> {
    const [acceptedRows, incomingRows, outgoingRows] = await Promise.all([
      this.prisma.friendRequest.findMany({
        where: { status: FriendRequestStatus.ACCEPTED, OR: [{ senderId: userId }, { receiverId: userId }] },
        include: { sender: { select: userSelect }, receiver: { select: userSelect } }, orderBy: { updatedAt: "desc" },
      }),
      this.prisma.friendRequest.findMany({
        where: { receiverId: userId, status: FriendRequestStatus.PENDING },
        include: { sender: { select: userSelect } }, orderBy: { createdAt: "desc" },
      }),
      this.prisma.friendRequest.findMany({
        where: { senderId: userId, status: FriendRequestStatus.PENDING },
        include: { receiver: { select: userSelect } }, orderBy: { createdAt: "desc" },
      }),
    ]);
    const [accepted, incoming, outgoing] = await Promise.all([
      this.onlyVisiblePairs(acceptedRows, (row) => [row.senderId, row.receiverId]),
      this.onlyVisiblePairs(incomingRows, (row) => [row.senderId, row.receiverId]),
      this.onlyVisiblePairs(outgoingRows, (row) => [row.senderId, row.receiverId]),
    ]);
    return {
      friends: accepted.map((row) => toUserProfile(row.senderId === userId ? row.receiver : row.sender)),
      incoming: incoming.map((row) => this.toRequestView(row, row.sender)),
      outgoing: outgoing.map((row) => this.toRequestView(row, row.receiver)),
    };
  }

  async createFriendRequest(senderId: string, receiverId: string): Promise<FriendRequestView> {
    await this.ensureDistinct(senderId, receiverId);
    await this.ensureActivePair(senderId, receiverId);
    await this.ensureNotBlocked(senderId, receiverId);
    if (await this.areFriends(senderId, receiverId)) {
      throw new ConflictException({ code: "ALREADY_FRIENDS", message: "These accounts are already friends." });
    }

    const existing = await this.prisma.friendRequest.findUnique({ where: { senderId_receiverId: { senderId, receiverId } }, include: { receiver: { select: userSelect } } });
    if (existing?.status === FriendRequestStatus.PENDING) return this.toRequestView(existing, existing.receiver);
    const reversePending = await this.prisma.friendRequest.findFirst({
      where: { senderId: receiverId, receiverId: senderId, status: FriendRequestStatus.PENDING }, select: { id: true },
    });
    if (reversePending) {
      throw new ConflictException({ code: "INCOMING_REQUEST_EXISTS", message: "Accept or decline the incoming friend request instead." });
    }
    const request = await this.prisma.$transaction(async (tx) => {
      const next = existing
        ? await tx.friendRequest.update({
            where: { id: existing.id }, data: { status: FriendRequestStatus.PENDING, createdAt: new Date() },
            include: { receiver: { select: userSelect } },
          })
        : await tx.friendRequest.create({
            data: { senderId, receiverId }, include: { receiver: { select: userSelect } },
          });
      await tx.notification.create({ data: {
        userId: receiverId,
        kind: "FRIEND_REQUEST",
        title: "New friend request",
        body: "Someone sent you a friend request.",
      } });
      return next;
    });
    return this.toRequestView(request, request.receiver);
  }

  async acceptFriendRequest(userId: string, requestId: string): Promise<FriendRequestView> {
    const request = await this.prisma.friendRequest.findUnique({ where: { id: requestId }, include: { sender: { select: userSelect }, receiver: { select: userSelect } } });
    if (!request) throw new NotFoundException({ code: "FRIEND_REQUEST_NOT_FOUND", message: "Friend request not found." });
    if (request.receiverId !== userId) throw new ForbiddenException({ code: "FRIEND_REQUEST_FORBIDDEN", message: "You cannot accept this friend request." });
    if (request.status !== FriendRequestStatus.PENDING) throw new ConflictException({ code: "FRIEND_REQUEST_CLOSED", message: "This friend request is no longer pending." });
    await this.ensureActivePair(request.senderId, request.receiverId);
    await this.ensureNotBlocked(request.senderId, request.receiverId);
    const accepted = await this.prisma.$transaction(async (tx) => {
      const changed = await tx.friendRequest.updateMany({
        where: { id: requestId, receiverId: userId, status: FriendRequestStatus.PENDING },
        data: { status: FriendRequestStatus.ACCEPTED },
      });
      if (changed.count === 0) {
        throw new ConflictException({ code: "FRIEND_REQUEST_CLOSED", message: "This friend request is no longer pending." });
      }
      const next = await tx.friendRequest.findUniqueOrThrow({
        where: { id: requestId },
        include: { sender: { select: userSelect }, receiver: { select: userSelect } },
      });
      await tx.notification.create({ data: {
        userId: request.senderId,
        kind: "FRIEND_ACCEPTED",
        title: "Friend request accepted",
        body: "Your friend request was accepted.",
      } });
      return next;
    });
    return this.toRequestView(accepted, accepted.sender);
  }

  async removeFriendRequest(userId: string, requestId: string): Promise<{ removed: true }> {
    const request = await this.prisma.friendRequest.findUnique({ where: { id: requestId } });
    if (!request) throw new NotFoundException({ code: "FRIEND_REQUEST_NOT_FOUND", message: "Friend request not found." });
    if (request.status !== FriendRequestStatus.PENDING || (request.senderId !== userId && request.receiverId !== userId)) {
      throw new ForbiddenException({ code: "FRIEND_REQUEST_FORBIDDEN", message: "You cannot remove this friend request." });
    }
    await this.prisma.friendRequest.update({
      where: { id: requestId },
      data: { status: request.senderId === userId ? FriendRequestStatus.CANCELLED : FriendRequestStatus.DECLINED },
    });
    return { removed: true };
  }

  async conversations(userId: string): Promise<ConversationSummary[]> {
    const rows = await this.prisma.conversation.findMany({
      where: { OR: [{ participantAId: userId }, { participantBId: userId }] },
      include: { participantA: { select: userSelect }, participantB: { select: userSelect } },
      orderBy: { updatedAt: "desc" },
    });
    const result: ConversationSummary[] = [];
    for (const row of rows) {
      const otherId = row.participantAId === userId ? row.participantBId : row.participantAId;
      if (!(await this.isActiveFriendPair(userId, otherId))) continue;
      const [last, unreadCount] = await Promise.all([
        this.prisma.chatMessage.findFirst({ where: { conversationId: row.id }, orderBy: { createdAt: "desc" } }),
        this.prisma.chatMessage.count({ where: { conversationId: row.id, senderId: { not: userId }, readAt: null } }),
      ]);
      result.push({
        id: row.id,
        participant: toUserProfile(row.participantAId === userId ? row.participantB : row.participantA),
        lastMessage: last ? this.toMessage(last) : null,
        unreadCount,
        updatedAt: row.updatedAt.toISOString(),
      });
    }
    return result;
  }

  async createConversation(userId: string, participantId: string): Promise<ConversationSummary> {
    await this.ensureDistinct(userId, participantId);
    await this.ensureActivePair(userId, participantId);
    await this.ensureNotBlocked(userId, participantId);
    if (!(await this.areFriends(userId, participantId))) {
      throw new ForbiddenException({ code: "FRIENDSHIP_REQUIRED", message: "You can start a conversation only with an accepted friend." });
    }
    const participantIds = [userId, participantId].sort((a, b) => a.localeCompare(b));
    const participantAId = participantIds[0]!;
    const participantBId = participantIds[1]!;
    const row = await this.prisma.conversation.upsert({
      where: { participantAId_participantBId: { participantAId, participantBId } },
      update: {},
      create: { participantAId, participantBId },
      include: { participantA: { select: userSelect }, participantB: { select: userSelect } },
    });
    return this.toConversationSummary(row, userId);
  }

  async messages(userId: string, conversationId: string, page: number, pageSize: number): Promise<PaginatedResponse<ChatMessage>> {
    await this.authorizedConversation(userId, conversationId);
    await this.prisma.chatMessage.updateMany({
      where: { conversationId, senderId: { not: userId }, readAt: null }, data: { readAt: new Date() },
    });
    const [items, total] = await this.prisma.$transaction([
      this.prisma.chatMessage.findMany({ where: { conversationId }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], skip: (page - 1) * pageSize, take: pageSize }),
      this.prisma.chatMessage.count({ where: { conversationId } }),
    ]);
    return { items: items.reverse().map((message) => this.toMessage(message)), page, pageSize, total };
  }

  async sendMessage(userId: string, conversationId: string, rawBody: string): Promise<ChatMessage> {
    const conversation = await this.authorizedConversation(userId, conversationId);
    const body = rawBody.trim();
    if (!body || body.length > 4000) throw new BadRequestException({ code: "MESSAGE_INVALID", message: "Message must contain 1 to 4000 characters." });
    const message = await this.prisma.$transaction(async (tx) => {
      const created = await tx.chatMessage.create({ data: { conversationId, senderId: userId, body } });
      await tx.conversation.update({ where: { id: conversationId }, data: { updatedAt: created.createdAt } });
      const recipientId = conversation.participantAId === userId ? conversation.participantBId : conversation.participantAId;
      await tx.notification.create({ data: {
        userId: recipientId,
        kind: "DIRECT_MESSAGE",
        title: "New direct message",
        body: "A friend sent you a direct message.",
      } });
      return created;
    });
    return this.toMessage(message);
  }

  private async toConversationSummary(row: Prisma.ConversationGetPayload<{ include: { participantA: { select: typeof userSelect }; participantB: { select: typeof userSelect } } }>, userId: string): Promise<ConversationSummary> {
    await this.authorizedConversation(userId, row.id);
    const [last, unreadCount] = await Promise.all([
      this.prisma.chatMessage.findFirst({ where: { conversationId: row.id }, orderBy: { createdAt: "desc" } }),
      this.prisma.chatMessage.count({ where: { conversationId: row.id, senderId: { not: userId }, readAt: null } }),
    ]);
    return { id: row.id, participant: toUserProfile(row.participantAId === userId ? row.participantB : row.participantA), lastMessage: last ? this.toMessage(last) : null, unreadCount, updatedAt: row.updatedAt.toISOString() };
  }

  private async authorizedConversation(userId: string, conversationId: string) {
    const row = await this.prisma.conversation.findUnique({ where: { id: conversationId } });
    if (!row) throw new NotFoundException({ code: "CONVERSATION_NOT_FOUND", message: "Conversation not found." });
    if (row.participantAId !== userId && row.participantBId !== userId) {
      throw new ForbiddenException({ code: "CONVERSATION_FORBIDDEN", message: "You cannot access this conversation." });
    }
    const otherId = row.participantAId === userId ? row.participantBId : row.participantAId;
    await this.ensureActivePair(userId, otherId);
    await this.ensureNotBlocked(userId, otherId);
    if (!(await this.areFriends(userId, otherId))) {
      throw new ForbiddenException({ code: "FRIENDSHIP_REQUIRED", message: "An accepted friendship is required for this conversation." });
    }
    return row;
  }

  private async ensureDistinct(first: string, second: string): Promise<void> {
    if (first === second) throw new BadRequestException({ code: "SELF_RELATIONSHIP", message: "You cannot create a relationship with yourself." });
  }

  private async onlyVisiblePairs<T extends { senderId: string; receiverId: string }>(rows: T[], pair: (row: T) => [string, string]): Promise<T[]> {
    const visible: T[] = [];
    for (const row of rows) {
      const [first, second] = pair(row);
      if (await this.isActiveUnblockedPair(first, second)) visible.push(row);
    }
    return visible;
  }

  private async ensureActivePair(first: string, second: string): Promise<void> {
    const users = await this.prisma.user.findMany({ where: { id: { in: [first, second] } }, select: { id: true, status: true } });
    if (users.length !== 2) throw new NotFoundException({ code: "USER_NOT_FOUND", message: "Account not found." });
    if (users.some((user) => user.status !== "ACTIVE")) throw new ForbiddenException({ code: "ACCOUNT_UNAVAILABLE", message: "This account is not available for social features." });
  }

  private async ensureNotBlocked(first: string, second: string): Promise<void> {
    const block = await this.prisma.userBlock.findFirst({
      where: { OR: [{ blockerId: first, blockedId: second }, { blockerId: second, blockedId: first }] }, select: { id: true },
    });
    if (block) throw new ForbiddenException({ code: "USER_BLOCKED", message: "Social features are unavailable for this account pair." });
  }

  private async areFriends(first: string, second: string): Promise<boolean> {
    return (await this.prisma.friendRequest.count({
      where: { status: FriendRequestStatus.ACCEPTED, OR: [{ senderId: first, receiverId: second }, { senderId: second, receiverId: first }] },
    })) > 0;
  }

  private async isActiveFriendPair(first: string, second: string): Promise<boolean> {
    if (!(await this.areFriends(first, second))) return false;
    return this.isActiveUnblockedPair(first, second);
  }

  private async isActiveUnblockedPair(first: string, second: string): Promise<boolean> {
    const blocked = await this.prisma.userBlock.count({ where: { OR: [{ blockerId: first, blockedId: second }, { blockerId: second, blockedId: first }] } });
    if (blocked) return false;
    const active = await this.prisma.user.count({ where: { id: { in: [first, second] }, status: "ACTIVE" } });
    return active === 2;
  }

  private toRequestView(row: { id: string; createdAt: Date }, user: Parameters<typeof toUserProfile>[0]): FriendRequestView {
    return { id: row.id, user: toUserProfile(user), createdAt: row.createdAt.toISOString() };
  }

  private toMessage(message: { id: string; conversationId: string; senderId: string; body: string; createdAt: Date }): ChatMessage {
    return { id: message.id, conversationId: message.conversationId, senderId: message.senderId, body: message.body, createdAt: message.createdAt.toISOString() };
  }
}
