import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException, Optional } from "@nestjs/common";
import type { CreatorApplicationView, CreatorHostPlan, CreatorDiscoveryProfile, CreatorFollowResult, StartCreatorLiveRoom } from "@uokay/contracts";
import { PrismaService } from "./prisma.service.js";
import { RoomsService, type CreatorLiveMediaSnapshot } from "./rooms.service.js";
import { publicCreatorCountryCode, toUserProfile } from "./users.js";
import { configuration } from "./config.js";
import { isActiveTemporaryQaCreatorAccess } from "./qa-temporary-creator-access.js";
import { isQaOtpAccountAllowlisted } from "./qa-otp-credentials.js";
import { hostNameKey } from "./host-name-policy.js";
import { getQaFeaturedCelebrity } from "./qa-featured-celebrity.js";

const ENGAGED_CALL_STATUSES = ["QUEUED", "RINGING", "ACTIVE"] as const;
const CREATOR_PRESENCE_PRIORITY = { AVAILABLE: 0, BUSY: 1, DO_NOT_DISTURB: 2, AWAY: 3, OFFLINE: 4, UNKNOWN: 5 } as const;

function adultBirthdateCutoff(now = new Date()): Date {
  const year = now.getUTCFullYear() - 18;
  const month = now.getUTCMonth();
  const day = Math.min(now.getUTCDate(), new Date(Date.UTC(year, month + 1, 0)).getUTCDate());
  return new Date(Date.UTC(year, month, day));
}

@Injectable()
export class CreatorService {
  constructor(private readonly prisma: PrismaService, @Optional() private readonly rooms?: RoomsService) {}

  async getApplication(userId: string): Promise<CreatorApplicationView | null> {
    const application = await this.prisma.creatorApplication.findUnique({ where: { userId } });
    const qaAccount = await this.temporaryQaAccount(userId);
    if (qaAccount) return {
      id: `qa-temporary:${userId}`,
      displayName: application?.displayName ?? qaAccount.nickname,
      introduction: application?.introduction ?? "Temporary development QA creator access.",
      status: "APPROVED",
      createdAt: configuration.qaTemporaryCreatorStartsAt!,
      updatedAt: new Date().toISOString(),
      qaTemporary: true,
      qaAccessExpiresAt: configuration.qaTemporaryCreatorExpiresAt!,
    };
    return application ? toApplicationView(application) : null;
  }

  async discover(userId: string, limit: number): Promise<CreatorDiscoveryProfile[]> {
    const requestedLimit = Math.min(Math.max(Math.floor(limit), 1), 50);
    const relationships = await this.prisma.userBlock.findMany({
      where: { OR: [{ blockerId: userId }, { blockedId: userId }] },
      select: { blockerId: true, blockedId: true },
    });
    const excludedUserIds = new Set<string>([userId]);
    for (const relationship of relationships) {
      excludedUserIds.add(relationship.blockerId);
      excludedUserIds.add(relationship.blockedId);
    }
    const applications = await this.prisma.creatorApplication.findMany({
      where: {
        status: "APPROVED",
        userId: { notIn: [...excludedUserIds] },
        user: {
          status: "ACTIVE",
          dateOfBirth: { lte: adultBirthdateCutoff() },
        },
      },
      orderBy: [{ updatedAt: "desc" }, { createdAt: "desc" }, { userId: "asc" }],
      take: 50,
      include: {
        user: {
          include: {
            initiatedCalls: { where: { status: { in: [...ENGAGED_CALL_STATUSES] } }, select: { id: true } },
            receivedCalls: { where: { status: { in: [...ENGAGED_CALL_STATUSES] } }, select: { id: true } },
            defaultAvatar: { select: { id: true, avatarCode: true, genderCategory: true, assetKey: true, displayName: true } },
            creatorFollowsReceived: { where: { followerId: userId }, select: { followerId: true } },
            hostedRooms: {
              where: { status: "LIVE", category: "CELEBRITY_LIVE" },
              orderBy: { createdAt: "desc" },
              take: 1,
            },
          },
        },
      },
    });
    const temporaryQaAccount = configuration.qaTemporaryCreatorUserId
      ? await this.temporaryQaAccount(configuration.qaTemporaryCreatorUserId)
      : null;
    const creatorRooms = applications.flatMap(({ user }) => (user.hostedRooms ?? []).map((room) => ({ roomId: room.id, hostUserId: user.id })));
    let mediaSnapshots = new Map<string, CreatorLiveMediaSnapshot>();
    try { if (this.rooms) mediaSnapshots = await this.rooms.getCreatorLiveMediaSnapshots(creatorRooms); } catch { /* Hide live state when LiveKit cannot verify it. */ }
    const profiles = applications.map(({ displayName, user }) => {
      const room = user.hostedRooms?.[0];
      const media = room ? mediaSnapshots.get(room.id) : null;
      return {
        ...toUserProfile(user),
        publicCountryCode:publicCreatorCountryCode(user),
        displayName,
        isFollowing: (user.creatorFollowsReceived?.length ?? 0) > 0,
        ...(this.hasActiveQaAssignment(user, temporaryQaAccount?.id === user.id) ? { qaTemporary: true as const } : {}),
        liveRoom: room && media ? {
          id: room.id,
          title: room.title,
          language: room.language,
          createdAt: room.createdAt.toISOString(),
          viewerCount: media.viewerCount,
          mediaMode: media.mediaMode,
        } : null,
      };
    });
    const temporaryUserId = temporaryQaAccount?.id;
    if (temporaryUserId && !excludedUserIds.has(temporaryUserId) && !profiles.some((profile) => profile.id === temporaryUserId)) {
      const account = await this.prisma.user.findUnique({
        where: { id: temporaryUserId },
        include: {
          initiatedCalls: { where: { status: { in: [...ENGAGED_CALL_STATUSES] } }, select: { id: true } },
          receivedCalls: { where: { status: { in: [...ENGAGED_CALL_STATUSES] } }, select: { id: true } },
          defaultAvatar: { select: { id: true, avatarCode: true, genderCategory: true, assetKey: true, displayName: true } },
          creatorFollowsReceived: { where: { followerId: userId }, select: { followerId: true } },
          hostedRooms: { where: { status: "LIVE", category: "CELEBRITY_LIVE" }, orderBy: { createdAt: "desc" }, take: 1 },
        },
      });
      if (account && this.hasActiveQaAssignment(account, temporaryQaAccount.id === account.id)) {
        const room = account.hostedRooms?.[0];
        let media = room ? mediaSnapshots.get(room.id) : null;
        if (room && !media && this.rooms) media = await this.rooms.getCreatorLiveMediaSnapshot(room.id, account.id).catch(() => null);
        profiles.push({
          ...toUserProfile(account),
          publicCountryCode:publicCreatorCountryCode(account),
          displayName: account.nickname,
          isFollowing: (account.creatorFollowsReceived?.length ?? 0) > 0,
          liveRoom: room && media ? { id: room.id, title: room.title, language: room.language, createdAt: room.createdAt.toISOString(), viewerCount: media.viewerCount, mediaMode: media.mediaMode } : null,
          qaTemporary: true,
        });
      }
    }
    const featured = await getQaFeaturedCelebrity(this.prisma, userId);
    if (featured && !excludedUserIds.has(featured.id)) {
      const existing = profiles.find(profile => profile.id === featured.id);
      // Preserve existing genuine live room only if the normal creator path verified it.
      const promoted = existing ? { ...existing, featuredCelebrity: true as const } : featured;
      return [promoted, ...profiles.filter(profile => profile.id !== featured.id).sort((left,right)=>CREATOR_PRESENCE_PRIORITY[left.presence]-CREATOR_PRESENCE_PRIORITY[right.presence])].slice(0,requestedLimit);
    }
    return profiles.sort((left, right) => CREATOR_PRESENCE_PRIORITY[left.presence] - CREATOR_PRESENCE_PRIORITY[right.presence]).slice(0, requestedLimit);
  }

  async startLive(userId: string, input: StartCreatorLiveRoom) {
    const application = await this.prisma.creatorApplication.findUnique({ where: { userId }, select: { status: true } });
    if (application?.status !== "APPROVED" && !(await this.temporaryQaAccount(userId))) throw new ForbiddenException({ code: "CREATOR_APPROVAL_REQUIRED", message: "Only an approved creator can start a live broadcast." });
    const existing = await this.prisma.liveRoom.findFirst({ where: { hostUserId: userId, category: "CELEBRITY_LIVE", status: "LIVE" }, select: { id: true, createdAt: true, mediaMode: true } });
    if (existing) {
      const snapshot = await this.rooms?.getCreatorLiveMediaSnapshot(existing.id, userId).catch(() => null);
      if (snapshot && this.rooms) return { room: await this.rooms.get(userId, existing.id), mediaMode: existing.mediaMode ?? snapshot.mediaMode };
      if (this.rooms?.isCreatorLiveStarting(existing.createdAt)) return { room: await this.rooms.get(userId, existing.id), mediaMode: existing.mediaMode ?? input.mediaMode };
      if (this.rooms) await this.rooms.end(userId, existing.id);
    }
    if (!this.rooms) throw new ConflictException({ code: "CREATOR_LIVE_UNAVAILABLE", message: "Creator live rooms are unavailable in this environment." });
    const room = await this.rooms.create(userId, { ...input, category: "CELEBRITY_LIVE" });
    return { room, mediaMode: input.mediaMode };
  }

  async follow(userId: string, creatorId: string): Promise<CreatorFollowResult> {
    if (userId === creatorId) throw new BadRequestException({ code: "CREATOR_FOLLOW_SELF", message: "You cannot follow your own creator profile." });
    const [blocked, application] = await Promise.all([
      this.prisma.userBlock.findFirst({ where: { OR: [{ blockerId: userId, blockedId: creatorId }, { blockerId: creatorId, blockedId: userId }] }, select: { id: true } }),
      this.prisma.creatorApplication.findFirst({
        where: { userId: creatorId, status: "APPROVED", user: { status: "ACTIVE", dateOfBirth: { lte: adultBirthdateCutoff() } } },
        select: { userId: true },
      }),
    ]);
    const temporaryAccount = application ? null : await this.temporaryQaAccount(creatorId);
    if (blocked) throw new ForbiddenException({ code: "CREATOR_FOLLOW_BLOCKED", message: "This creator is unavailable." });
    if (!application && !temporaryAccount) throw new NotFoundException({ code: "CREATOR_NOT_FOUND", message: "This creator profile is unavailable." });
    await this.prisma.creatorFollow.upsert({
      where: { followerId_creatorId: { followerId: userId, creatorId } },
      create: { followerId: userId, creatorId },
      update: {},
    });
    return { creatorId, isFollowing: true };
  }

  async unfollow(userId: string, creatorId: string): Promise<CreatorFollowResult> {
    await this.prisma.creatorFollow.deleteMany({ where: { followerId: userId, creatorId } });
    return { creatorId, isFollowing: false };
  }

  async submitApplication(userId: string, displayName: string, introduction: string, plan:CreatorHostPlan={}): Promise<CreatorApplicationView> {
    const cleanName = displayName.trim();
    const cleanIntroduction = introduction.trim();
    const key=hostNameKey(cleanName);
    if (await this.temporaryQaAccount(userId)) throw new ConflictException({ code: "CREATOR_QA_ACCESS_TEMPORARY", message: "Temporary QA creator access cannot be converted into a persisted creator application." });
    if (!key || Array.from(cleanName).length<2 || Array.from(cleanName).length>80 || Array.from(cleanIntroduction).length<20 || Array.from(cleanIntroduction).length>500) throw new BadRequestException({code:"CREATOR_APPLICATION_INCOMPLETE",message:"Enter a host name and an introduction of 20–500 characters."});
    const hasPlan=plan.plannedRoomTitle!==undefined||plan.plannedRoomLanguage!==undefined||plan.plannedRoomPurpose!==undefined||plan.plannedRoomInterestIds!==undefined;
    const title=plan.plannedRoomTitle?.trim(),language=plan.plannedRoomLanguage?.trim(),purpose=plan.plannedRoomPurpose?.trim(),ids=[...new Set(plan.plannedRoomInterestIds??[])];
    if(hasPlan&&(!title||Array.from(title).length<3||Array.from(title).length>100||!language||Array.from(language).length>32||!purpose||Array.from(purpose).length<10||Array.from(purpose).length>500||ids.length>5))throw new BadRequestException({code:"CREATOR_HOST_PLAN_INVALID",message:"Add a room title, purpose, supported language and up to five interests."});
    try {
      const application=await this.prisma.$transaction(async tx=>{
        // All new submissions use a unique reservation; legacy reserved rows are checked too.
        const existing=await tx.creatorApplication.findUnique({where:{userId}});
        if(existing?.status==="PENDING"||existing?.status==="APPROVED")throw new ConflictException({code:"CREATOR_APPLICATION_EXISTS",message:"An application is already pending or approved."});
        const reserved=await tx.creatorApplication.findMany({where:{userId:{not:userId},status:{in:["PENDING","APPROVED"]},OR:[{hostNameKey:key},{hostNameKey:null}]},select:{displayName:true,hostNameKey:true}});
        if(reserved.some(row=>row.hostNameKey===key||hostNameKey(row.displayName)===key))throw new ConflictException({code:"HOST_NAME_TAKEN",message:"This host name is already reserved. Choose another."});
        if(hasPlan){
          const valid=await tx.languageMaster.findFirst({where:{englishName:language!,isActive:true},select:{id:true}});
          const interests=ids.length?await tx.interestMaster.findMany({where:{id:{in:ids},isActive:true,category:{isActive:true}},select:{id:true}}):[];
          if(!valid||interests.length!==ids.length)throw new BadRequestException({code:"CREATOR_HOST_PLAN_INVALID",message:"Choose a supported language and interests."});
        }
        const data={displayName:cleanName,introduction:cleanIntroduction,hostNameKey:key,status:"PENDING" as const,...(hasPlan?{plannedRoomTitle:title!,plannedRoomLanguage:language!,plannedRoomPurpose:purpose!,plannedRoomInterestIds:ids}:{})};
        if(existing){
          const changed=await tx.creatorApplication.updateMany({where:{userId,status:{in:["REJECTED","WITHDRAWN"]}},data});
          if(!changed.count)throw new ConflictException({code:"CREATOR_APPLICATION_EXISTS",message:"Application changed. Refresh and retry."});
          return tx.creatorApplication.findUniqueOrThrow({where:{userId}});
        }
        return tx.creatorApplication.create({data:{...data,userId}});
      },{isolationLevel:"Serializable"});
      return toApplicationView(application);
    }catch(error){
      if(isUniqueConstraintError(error)){
        const target=JSON.stringify((error as {meta?:unknown}).meta??{});
        if(target.includes("hostNameKey"))throw new ConflictException({code:"HOST_NAME_TAKEN",message:"This host name is already reserved. Choose another."});
        throw new ConflictException({code:"CREATOR_APPLICATION_EXISTS",message:"Application changed. Refresh and retry."});
      }
      if(typeof error==="object"&&error!==null&&"code" in error&&error.code==="P2034")throw new ConflictException({code:"CREATOR_APPLICATION_CHANGED",message:"Application changed. Refresh and retry."});
      throw error;
    }
  }

  async withdrawApplication(userId: string): Promise<CreatorApplicationView> {
    const changed=await this.prisma.creatorApplication.updateMany({where:{userId,status:"PENDING"},data:{status:"WITHDRAWN",hostNameKey:null}});
    if(!changed.count)throw new ConflictException({code:"CREATOR_APPLICATION_NOT_PENDING",message:"Only a pending application can be withdrawn."});
    const row=await this.prisma.creatorApplication.findUniqueOrThrow({where:{userId}});
    return toApplicationView(row);
  }

  private async temporaryQaAccount(userId: string) {
    if (configuration.qaTemporaryCreatorUserId !== userId) return null;
    const qaCredentialAllowlisted = await isQaOtpAccountAllowlisted(configuration.qaOtpCredentialsFile, userId);
    if (!qaCredentialAllowlisted) return null;
    const account = await this.prisma.user.findUnique({ where: { id: userId }, select: { id: true, nickname: true, status: true, dateOfBirth: true, qaTestAccount: true } });
    return account && this.hasActiveQaAssignment(account, qaCredentialAllowlisted) ? account : null;
  }

  private hasActiveQaAssignment(account: { id: string; status: string; dateOfBirth: Date | null; qaTestAccount: boolean }, qaCredentialAllowlisted: boolean): boolean {
    return account.status === "ACTIVE" && account.dateOfBirth !== null && account.dateOfBirth <= adultBirthdateCutoff() && isActiveTemporaryQaCreatorAccess({
      assignment: { userId: configuration.qaTemporaryCreatorUserId, startsAt: configuration.qaTemporaryCreatorStartsAt, expiresAt: configuration.qaTemporaryCreatorExpiresAt },
      userId: account.id,
      qaTestAccount: account.qaTestAccount,
      qaCredentialAllowlisted,
      nodeEnv: configuration.nodeEnv,
    });
  }
}

function isUniqueConstraintError(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "P2002";
}

function toApplicationView(application: { id: string; displayName: string; introduction: string; status: "PENDING" | "APPROVED" | "REJECTED" | "WITHDRAWN"; createdAt: Date; updatedAt: Date;plannedRoomTitle?:string|null;plannedRoomLanguage?:string|null;plannedRoomPurpose?:string|null;plannedRoomInterestIds?:string[] }): CreatorApplicationView {
  return { id: application.id, displayName: application.displayName, introduction: application.introduction, ...(application.plannedRoomTitle?{plannedRoomTitle:application.plannedRoomTitle,...(application.plannedRoomLanguage?{plannedRoomLanguage:application.plannedRoomLanguage}:{}),...(application.plannedRoomPurpose?{plannedRoomPurpose:application.plannedRoomPurpose}:{}),plannedRoomInterestIds:application.plannedRoomInterestIds??[]}:{}), status: application.status, createdAt: application.createdAt.toISOString(), updatedAt: application.updatedAt.toISOString() };
}
