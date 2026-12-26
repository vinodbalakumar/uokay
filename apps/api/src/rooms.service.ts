import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException, ServiceUnavailableException } from "@nestjs/common";
import type { CallMode, LiveRoomDetail, LiveRoomSummary, RoomCategory, RoomParticipant as ParticipantView, RoomSpeakerRequest as SpeakerRequestView } from "@uokay/contracts";
import type { Prisma } from "@prisma/client";
import { AccessToken, RoomServiceClient, TrackSource } from "livekit-server-sdk";
import { configuration } from "./config.js";
import { PrismaService } from "./prisma.service.js";
import { calculateAge, toUserProfile } from "./users.js";
import { isActiveTemporaryQaCreatorAccess } from "./qa-temporary-creator-access.js";
import { isQaOtpAccountAllowlisted } from "./qa-otp-credentials.js";

const includeRoom = {
  host: { include: { initiatedCalls: { where: { status: { in: ["QUEUED", "RINGING", "ACTIVE"] } }, select: { id: true } }, receivedCalls: { where: { status: { in: ["QUEUED", "RINGING", "ACTIVE"] } }, select: { id: true } } } },
  participants: { where: { leftAt: null, user: { status: "ACTIVE" } }, include: { user: { include: { initiatedCalls: { where: { status: { in: ["QUEUED", "RINGING", "ACTIVE"] } }, select: { id: true } }, receivedCalls: { where: { status: { in: ["QUEUED", "RINGING", "ACTIVE"] } }, select: { id: true } } } } }, orderBy: { joinedAt: "asc" as const } },
} satisfies Prisma.LiveRoomInclude;
const CREATOR_LIVE_STARTUP_GRACE_MS = 90_000;

type RoomRecord = Prisma.LiveRoomGetPayload<{ include: typeof includeRoom }>;
type SpeakerRequestRecord = Prisma.RoomSpeakerRequestGetPayload<{ include: { requester: true } }>;

export interface CreatorLiveMediaSnapshot {
  viewerCount: number;
  mediaMode: CallMode;
}

@Injectable()
export class RoomsService {
  constructor(private readonly prisma: PrismaService) {}

  async getMediaToken(userId: string, roomId: string): Promise<{ serverUrl: string; participantToken: string; canPublishAudio: boolean; canPublishVideo: boolean; isCreatorHost: boolean }> {
    await this.assertActiveUser(userId);
    if (!this.liveKitRoomService()) throw new ServiceUnavailableException({ code: "ROOM_MEDIA_UNAVAILABLE", message: "Public room audio is unavailable until LiveKit DNS and TURN connectivity have been verified." });
    const serverUrl = configuration.livekitUrl;
    if (!serverUrl) throw new ServiceUnavailableException({ code: "ROOM_MEDIA_UNAVAILABLE", message: "Public room media is unavailable." });
    const room = await this.findRoom(roomId);
    this.assertLive(room);
    if (room.category === "FLIRT_LOUNGE_18_PLUS") await this.assertFlirtAdult(userId);
    const participant = room.participants.find((item) => item.userId === userId && item.user.status === "ACTIVE");
    if (!participant) throw new ForbiddenException({ code: "ROOM_MEMBERSHIP_REQUIRED", message: "Join this live room before connecting to audio." });
    await this.assertNoBlockBetween(userId, room.participants.map((item) => item.userId));

    const isCreatorHost = room.category === "CELEBRITY_LIVE" && participant.role === "HOST" && await this.isApprovedCreator(userId);
    if (room.category === "CELEBRITY_LIVE" && participant.role === "HOST" && !isCreatorHost) throw new ForbiddenException({ code: "CREATOR_APPROVAL_REQUIRED", message: "Only an approved creator can publish in this live room." });
    if (room.category === "RADIO" && participant.role === "HOST" && !(await this.isApprovedCreator(userId))) throw new ForbiddenException({ code: "RADIO_HOST_APPROVAL_REQUIRED", message: "Only an approved live host can publish in an RJ audio room." });
    const canPublishAudio = isCreatorHost || (room.category !== "CELEBRITY_LIVE" && (participant.role === "HOST" || participant.role === "SPEAKER"));
    const canPublishVideo = isCreatorHost && room.mediaMode === "VIDEO";
    const token = new AccessToken(configuration.livekitApiKey, configuration.livekitApiSecret, {
      identity: userId,
      name: participant.user.nickname,
      ttl: "5m",
    });
    token.addGrant({
      roomJoin: true,
      room: roomId,
      canPublish: canPublishAudio,
      canPublishSources: [...(canPublishAudio ? [TrackSource.MICROPHONE] : []), ...(canPublishVideo ? [TrackSource.CAMERA] : [])],
      canPublishData: false,
      canSubscribe: true,
    });
    return { serverUrl, participantToken: await token.toJwt(), canPublishAudio, canPublishVideo, isCreatorHost };
  }

  async getCreatorLiveMediaSnapshot(roomId: string, hostUserId: string): Promise<CreatorLiveMediaSnapshot | null> {
    const service = this.liveKitRoomService();
    if (!service) return null;
    const snapshots = await this.loadCreatorLiveMediaSnapshots([{ roomId, hostUserId }], service);
    return snapshots.get(roomId) ?? null;
  }

  async getCreatorLiveMediaSnapshots(rooms: Array<{ roomId: string; hostUserId: string }>): Promise<Map<string, CreatorLiveMediaSnapshot>> {
    const service = this.liveKitRoomService();
    if (!service || rooms.length === 0) return new Map();
    return this.loadCreatorLiveMediaSnapshots(rooms, service);
  }

  private async getAudioRoomListenerCount(room: RoomRecord): Promise<number | null> {
    const service = this.liveKitRoomService();
    if (!service) return null;
    try {
      const [liveRoom] = await service.listRooms([room.id]);
      if (!liveRoom) return null;
      const participants = await service.listParticipants(room.id);
      const host = participants.find((participant) => participant.identity === room.hostUserId);
      if (!host?.tracks.some((track) => track.source === TrackSource.MICROPHONE)) return null;
      const speakerIds = new Set(room.participants.filter((participant) => participant.role === "HOST" || participant.role === "SPEAKER").map((participant) => participant.userId));
      return participants.filter((participant) => !speakerIds.has(participant.identity)).length;
    } catch {
      return null;
    }
  }

  private async loadCreatorLiveMediaSnapshots(rooms: Array<{ roomId: string; hostUserId: string }>, service: RoomServiceClient): Promise<Map<string, CreatorLiveMediaSnapshot>> {
    const liveRooms = await service.listRooms(rooms.map(({ roomId }) => roomId));
    const liveRoomIds = new Set(liveRooms.map((room) => room.name));
    const snapshots = new Map<string, CreatorLiveMediaSnapshot>();
    await Promise.all(rooms.filter(({ roomId }) => liveRoomIds.has(roomId)).map(async ({ roomId, hostUserId }) => {
    const participants = await service.listParticipants(roomId);
    const host = participants.find((participant) => participant.identity === hostUserId);
    if (!host) return;
    const hasCamera = host.tracks.some((track) => track.source === TrackSource.CAMERA);
    const hasMicrophone = host.tracks.some((track) => track.source === TrackSource.MICROPHONE);
    if (!hasCamera && !hasMicrophone) return;
    snapshots.set(roomId, {
      viewerCount: participants.filter((participant) => participant.identity !== hostUserId).length,
      mediaMode: hasCamera ? "VIDEO" : "AUDIO",
    });
    }));
    return snapshots;
  }

  async list(viewerId: string, language?: string, category?: RoomCategory): Promise<LiveRoomSummary[]> {
    await this.assertActiveUser(viewerId);
    if (category === "FLIRT_LOUNGE_18_PLUS") await this.assertFlirtAdult(viewerId);
    const rooms = await this.prisma.liveRoom.findMany({
      where: {
        status: "LIVE",
        ...(language ? { language: { equals: language.trim(), mode: "insensitive" } } : {}),
        ...(category ? { category } : {}),
      },
      include: includeRoom,
      orderBy: { createdAt: "desc" },
      take: 50,
    });
    const creatorRooms = rooms.filter((room) => room.category === "CELEBRITY_LIVE");
    const creatorMedia = await this.getCreatorLiveMediaSnapshots(creatorRooms.map((room) => ({ roomId: room.id, hostUserId: room.hostUserId })));
    const visible: LiveRoomSummary[] = [];
    for (const room of rooms) {
      const media = room.category === "CELEBRITY_LIVE" ? creatorMedia.get(room.id) : null;
      const audioListenerCount = room.category === "RADIO" || room.category === "FLIRT_LOUNGE_18_PLUS" ? await this.getAudioRoomListenerCount(room) : null;
      if ((room.category === "CELEBRITY_LIVE" && !media) || ((room.category === "RADIO" || room.category === "FLIRT_LOUNGE_18_PLUS") && audioListenerCount === null)) continue;
      const ids = [...new Set([room.hostUserId, ...room.participants.map((p) => p.userId)])].filter((id) => id !== viewerId);
      if (await this.hasBlockBetween(viewerId, ids)) continue;
      const summary = this.toSummary(room);
      visible.push(media ? { ...summary, listenerCount: media.viewerCount, viewerCount: media.viewerCount, mediaMode: media.mediaMode } : audioListenerCount !== null ? { ...summary, listenerCount: audioListenerCount, provider: "LIVEKIT_LOCAL" } : summary);
    }
    return visible;
  }

  async currentHosted(userId: string) {
    await this.assertActiveUser(userId);
    return this.prisma.liveRoom.findFirst({
      where: { hostUserId: userId, status: "LIVE" },
      select: { id: true, title: true, language: true, category: true, status: true, interestIds: true },
    });
  }

  async create(userId: string, input: { title: string; language: string; category?: RoomCategory; mediaMode?: CallMode; adultFlirtConsent?: boolean; interestIds?:string[] }): Promise<LiveRoomDetail> {
    await this.assertActiveUser(userId);
    const category = input.category ?? "CONNECT_ROOMS";
    if (category === "FLIRT_LOUNGE_18_PLUS") await this.assertFlirtConsent(userId, input.adultFlirtConsent);
    if (category === "CELEBRITY_LIVE") {
      if (!(await this.isApprovedCreator(userId))) throw new ForbiddenException({ code: "CREATOR_APPROVAL_REQUIRED", message: "Only an approved creator can start a live broadcast." });
    }
    if (category === "RADIO" && !(await this.isApprovedCreator(userId))) throw new ForbiddenException({ code: "RADIO_HOST_APPROVAL_REQUIRED", message: "Only an approved live host can start an RJ audio room." });
    const needsPublicMedia = category === "CELEBRITY_LIVE" || category === "RADIO" || category === "FLIRT_LOUNGE_18_PLUS";
    const mediaService = this.liveKitRoomService();
    if (needsPublicMedia && !mediaService) throw new ServiceUnavailableException({ code: "ROOM_MEDIA_UNAVAILABLE", message: "Public live audio is unavailable until LiveKit DNS and TURN connectivity have been verified." });
    const room = await this.prisma.$transaction(async (tx) => {
      // Serialize every create for this host, across room categories and API processes.
      // The LIVE check must run after the lock under ReadCommitted.
      const locked = await tx.$queryRaw<Array<{ id: string }>>`SELECT "id" FROM "users" WHERE "id" = ${userId}::uuid AND "status" = 'ACTIVE' FOR UPDATE`;
      if (!locked.length) throw new ForbiddenException({ code: "ACCOUNT_UNAVAILABLE", message: "An active account is required for this room action." });
      const existing = await tx.liveRoom.findFirst({ where: { hostUserId: userId, status: "LIVE" }, select: { id: true } });
      if (existing) throw new ConflictException({ code: "ROOM_ALREADY_LIVE", message: "End your active room before starting another.", roomId: existing.id });
      if (category === "RADIO") await this.validateRoomCatalogue(tx,input.language,input.interestIds??[],input.title);
      const created = await tx.liveRoom.create({ data: {
        hostUserId: userId,
        title: input.title.trim(),
        language: input.language.trim(),
        ...(category === "RADIO" ? {interestIds:[...new Set(input.interestIds??[])]}:{}),
        category,
        ...(category === "CELEBRITY_LIVE" ? { mediaMode: input.mediaMode ?? "AUDIO" } : {}),
      } });
      await tx.roomParticipant.create({ data: { roomId: created.id, userId, role: "HOST" } });
      return tx.liveRoom.findUniqueOrThrow({ where: { id: created.id }, include: includeRoom });
    }, { isolationLevel: "ReadCommitted" });
    if (needsPublicMedia) {
      try {
        await mediaService!.createRoom({ name: room.id, metadata: JSON.stringify({ category, mediaMode: input.mediaMode ?? "AUDIO" }) });
      } catch {
        await this.prisma.liveRoom.updateMany({ where: { id: room.id, status: "LIVE" }, data: { status: "ENDED", endedAt: new Date() } });
        await this.prisma.roomParticipant.updateMany({ where: { roomId: room.id, leftAt: null }, data: { leftAt: new Date() } });
        throw new ServiceUnavailableException({ code: "ROOM_MEDIA_UNAVAILABLE", message: "LiveKit could not start this room. No live media is available." });
      }
    }
    return this.toDetail(room);
  }

  private async validateRoomCatalogue(tx: Prisma.TransactionClient,language:string,interestIds:string[],title:string) {
    if(Array.from(title.trim()).length<3||Array.from(title.trim()).length>100)throw new BadRequestException({code:"ROOM_TITLE_INVALID",message:"Room title must be 3–100 characters."});
    const validLanguage=await tx.languageMaster.findFirst({where:{englishName:language.trim(),isActive:true},select:{id:true}});
    if(!validLanguage)throw new BadRequestException({code:"ROOM_LANGUAGE_INVALID",message:"Choose a supported language."});
    const ids=[...new Set(interestIds)];
    if(ids.length>5)throw new BadRequestException({code:"ROOM_INTEREST_INVALID",message:"Choose up to five interests."});
    const entries=ids.length?await tx.interestMaster.findMany({where:{id:{in:ids},isActive:true,category:{isActive:true}},select:{id:true}}):[];
    if(entries.length!==ids.length)throw new BadRequestException({code:"ROOM_INTEREST_INVALID",message:"Choose supported interests."});
  }

  async updateHostedRoom(userId:string,roomId:string,input:{title:string;language:string;interestIds:string[]}) {
    await this.assertActiveUser(userId);
    return this.prisma.$transaction(async tx=>{
      const locked=await tx.$queryRaw<Array<{id:string}>>`SELECT "id" FROM "users" WHERE "id" = ${userId}::uuid AND "status" = 'ACTIVE' FOR UPDATE`;
      if(!locked.length)throw new ForbiddenException({code:"ACCOUNT_UNAVAILABLE",message:"An active account is required."});
      const current=await tx.liveRoom.findFirst({where:{id:roomId,hostUserId:userId,status:"LIVE"},select:{id:true,category:true}});
      if(!current)throw new NotFoundException({code:"ROOM_HOST_REQUIRED",message:"Your active room was not found."});
      if(current.category!=="RADIO")throw new BadRequestException({code:"RADIO_ROOM_REQUIRED",message:"Only your live radio room can be edited here."});
      await this.validateRoomCatalogue(tx,input.language,input.interestIds,input.title);
      const updated=await tx.liveRoom.updateMany({where:{id:roomId,hostUserId:userId,status:"LIVE",category:"RADIO"},data:{title:input.title.trim(),language:input.language.trim(),interestIds:[...new Set(input.interestIds)]}});
      if(!updated.count)throw new ConflictException({code:"ROOM_ENDED",message:"This room has ended."});
      return tx.liveRoom.findUniqueOrThrow({where:{id:roomId},select:{id:true,title:true,language:true,category:true,status:true,interestIds:true}});
    },{isolationLevel:"ReadCommitted"});
  }

  async get(viewerId: string, roomId: string): Promise<LiveRoomDetail> {
    await this.assertActiveUser(viewerId);
    let room = await this.findRoom(roomId);
    if (room.category === "FLIRT_LOUNGE_18_PLUS") await this.assertFlirtAdult(viewerId);
    await this.assertNoBlockBetween(viewerId, [...new Set([room.hostUserId, ...room.participants.map((p) => p.userId)])]);
    if (!isMediaRoomCategory(room.category) || room.status !== "LIVE") return this.toDetail(room);
    const creatorMedia = room.category === "CELEBRITY_LIVE" ? await this.getCreatorLiveMediaSnapshot(room.id, room.hostUserId) : null;
    const audioListenerCount = room.category === "RADIO" || room.category === "FLIRT_LOUNGE_18_PLUS" ? await this.getAudioRoomListenerCount(room) : null;
    if (room.category !== "CELEBRITY_LIVE" && audioListenerCount !== null) return { ...this.toDetail(room), listenerCount: audioListenerCount, provider: "LIVEKIT_LOCAL" };
    const media = creatorMedia;
    if (!media) {
      if (Date.now() - room.createdAt.getTime() <= CREATOR_LIVE_STARTUP_GRACE_MS) {
        return { ...this.toDetail(room), listenerCount: 0, viewerCount: 0 };
      }
      await this.closeRoom(room.id);
      room = await this.findRoom(room.id);
      return this.toDetail(room);
    }
    return { ...this.toDetail(room), listenerCount: media.viewerCount, viewerCount: media.viewerCount, mediaMode: media.mediaMode };
  }

  isCreatorLiveStarting(createdAt: Date): boolean {
    return Date.now() - createdAt.getTime() <= CREATOR_LIVE_STARTUP_GRACE_MS;
  }

  async join(userId: string, roomId: string, adultFlirtConsent?: boolean): Promise<LiveRoomDetail> {
    await this.assertActiveUser(userId);
    const room = await this.findRoom(roomId);
    if (room.category === "FLIRT_LOUNGE_18_PLUS") await this.assertFlirtConsent(userId, adultFlirtConsent);
    this.assertLive(room);
    await this.assertNoBlockBetween(userId, [...new Set([room.hostUserId, ...room.participants.map((p) => p.userId)])]);
    const existing = await this.prisma.roomParticipant.findUnique({ where: { roomId_userId: { roomId, userId } } });
    if (!existing) await this.prisma.roomParticipant.create({ data: { roomId, userId, role: "LISTENER" } });
    else if (existing.leftAt !== null) await this.prisma.roomParticipant.update({ where: { id: existing.id }, data: { leftAt: null, joinedAt: new Date(), role: "LISTENER" } });
    return this.get(userId, roomId);
  }

  async leave(userId: string, roomId: string): Promise<LiveRoomDetail> {
    await this.assertActiveUser(userId);
    const room = await this.findRoom(roomId);
    const current = room.participants.find((p) => p.userId === userId);
    if (room.status === "LIVE" && current && current.role === "HOST") await this.closeRoom(roomId);
    else if (current) {
      const now = new Date();
      await this.prisma.$transaction([
        this.prisma.roomParticipant.updateMany({ where: { roomId, userId, leftAt: null }, data: { leftAt: now } }),
        this.prisma.roomSpeakerRequest.updateMany({ where: { roomId, userId, status: "PENDING" }, data: { status: "CANCELLED" } }),
      ]);
    }
    return this.get(userId, roomId);
  }

  async promote(hostId: string, roomId: string, targetId: string): Promise<LiveRoomDetail> {
    await this.assertActiveUser(hostId);
    const room = await this.findRoom(roomId);
    this.assertLive(room);
    this.assertHost(room, hostId);
    await this.assertActiveUser(targetId);
    await this.assertNoBlockBetween(hostId, [targetId]);
    const target = room.participants.find((p) => p.userId === targetId);
    if (target?.role === "SPEAKER" && room.category === "RADIO") {
      await this.syncRadioSpeakerPermission(roomId, targetId, true);
      return this.get(hostId, roomId);
    }
    if (!target || target.role !== "LISTENER") throw new BadRequestException({ code: "ROOM_LISTENER_REQUIRED", message: "Only an active listener can be promoted." });
    await this.prisma.$transaction(async (tx) => {
      const currentRoom = await tx.liveRoom.findUnique({ where: { id: roomId }, select: { hostUserId: true, status: true, category: true } });
      if (!currentRoom || currentRoom.status !== "LIVE") throw new ConflictException({ code: "ROOM_ENDED", message: "This room has ended." });
      if (currentRoom.hostUserId !== hostId) throw new ForbiddenException({ code: "ROOM_HOST_REQUIRED", message: "Only the room host can perform this action." });
      const speakers = await tx.roomParticipant.count({ where: { roomId, leftAt: null, role: { in: ["HOST", "SPEAKER"] }, user: { status: "ACTIVE" } } });
      if (speakers >= roomSpeakerCapacity(currentRoom.category)) throw new ConflictException({ code: "ROOM_SPEAKER_CAPACITY", message: "The room has reached its speaker capacity." });
      const promoted = await tx.roomParticipant.updateMany({ where: { id: target.id, role: "LISTENER", leftAt: null, user: { status: "ACTIVE" } }, data: { role: "SPEAKER" } });
      if (promoted.count !== 1) throw new BadRequestException({ code: "ROOM_LISTENER_REQUIRED", message: "Only an active listener can be promoted." });
    }, { isolationLevel: "Serializable" });
    if (room.category === "RADIO") await this.syncRadioSpeakerPermission(roomId, targetId, true);
    return this.get(hostId, roomId);
  }

  private async syncRadioSpeakerPermission(roomId: string, targetId: string, allow: boolean): Promise<void> {
    const media = this.liveKitRoomService();
    if (!media) throw new ServiceUnavailableException({ code: "ROOM_MEDIA_UNAVAILABLE", message: "Live microphone moderation is unavailable." });
    try {
      await this.prisma.$transaction(async tx => {
        // Serialize provider synchronization with role writes via the participant row.
        const locked = await tx.$queryRaw<Array<{ role: string }>>`SELECT "role" FROM "room_participants" WHERE "roomId" = ${roomId}::uuid AND "userId" = ${targetId}::uuid AND "leftAt" IS NULL FOR UPDATE`;
        if (locked[0]?.role !== (allow ? "SPEAKER" : "LISTENER")) throw new ConflictException({ code: "ROOM_CHANGED", message: "Speaking permission changed. Refresh the room." });
        const currentRoom = await tx.liveRoom.findUnique({ where: { id: roomId }, select: { status: true, category: true } });
        if (currentRoom?.status !== "LIVE" || currentRoom.category !== "RADIO") throw new ConflictException({ code: "ROOM_ENDED", message: "The room has ended." });
        const current = (await media.listParticipants(roomId)).find(p => p.identity === targetId);
        if (!current) return; // Next token is generated from the persisted role.
        if (!allow) {
          for (const track of current.tracks.filter(t => t.source === TrackSource.MICROPHONE && !t.muted)) {
            await media.mutePublishedTrack(roomId, targetId, track.sid, true);
          }
        }
        // Allow publishing capability only; never publish a track or remotely unmute.
        await media.updateParticipant(roomId, targetId, { permission: { canPublish: allow, canSubscribe: true, canPublishData: false, canPublishSources: allow ? [TrackSource.MICROPHONE] : [] } });
      }, { isolationLevel: "ReadCommitted", timeout: 10000 });
    } catch (error) {
      if (error instanceof ConflictException) throw error;
      throw new ServiceUnavailableException({ code: "ROOM_MODERATION_UNCONFIRMED", message: "The saved speaking permission changed; live microphone moderation was not confirmed. Retry." });
    }
  }

  async revokeSpeaker(hostId: string, roomId: string, targetId: string): Promise<LiveRoomDetail> {
    await this.assertActiveUser(hostId);
    const room = await this.findRoom(roomId);
    this.assertLive(room);
    this.assertHost(room, hostId);
    if (room.category !== "RADIO") throw new BadRequestException({ code: "RADIO_ROOM_REQUIRED", message: "Microphone moderation is available in Radio rooms." });
    if (targetId === hostId) throw new BadRequestException({ code: "ROOM_HOST_REQUIRED", message: "The host controls their own microphone." });
    const target = room.participants.find(p => p.userId === targetId);
    if (!target || (target.role !== "SPEAKER" && target.role !== "LISTENER")) throw new BadRequestException({ code: "ROOM_MEMBER_REQUIRED", message: "Only an active participant can be muted." });
    if (!this.liveKitRoomService()) throw new ServiceUnavailableException({ code: "ROOM_MEDIA_UNAVAILABLE", message: "Could not confirm microphone moderation." });
    // Persist listener role before external revoke. A failed provider call is retryable;
    // no fresh publishing token can be issued and no false success is returned.
    await this.prisma.$transaction(async tx => {
      const current = await tx.liveRoom.findUnique({ where: { id: roomId }, select: { status: true, hostUserId: true } });
      if (!current || current.status !== "LIVE") throw new ConflictException({ code: "ROOM_ENDED", message: "This room has ended." });
      if (current.hostUserId !== hostId) throw new ForbiddenException({ code: "ROOM_HOST_REQUIRED", message: "Only the host can moderate microphones." });
      const demoted = await tx.roomParticipant.updateMany({ where: { roomId, userId: targetId, leftAt: null, role: { in: ["SPEAKER","LISTENER"] } }, data: { role: "LISTENER" } });
      if (demoted.count !== 1) throw new ConflictException({ code: "ROOM_MEMBER_REQUIRED", message: "The participant is no longer in this room." });
      await tx.roomSpeakerRequest.updateMany({ where: { roomId, userId: targetId, status: { in: ["PENDING", "ACCEPTED"] } }, data: { status: "CANCELLED" } });
    }, { isolationLevel: "Serializable" });
    await this.syncRadioSpeakerPermission(roomId, targetId, false);
    return this.get(hostId, roomId);
  }

  async end(hostId: string, roomId: string): Promise<LiveRoomDetail> {
    await this.assertActiveUser(hostId);
    const room = await this.findRoom(roomId);
    this.assertHost(room, hostId);
    if (room.status === "LIVE") await this.closeRoom(roomId);
    return this.get(hostId, roomId);
  }

  async mySpeakerRequest(userId: string, roomId: string): Promise<SpeakerRequestView | null> {
    await this.assertActiveUser(userId);
    const room = await this.findRoom(roomId);
    this.assertLive(room);
    const participant = room.participants.find((item) => item.userId === userId);
    if (!participant) throw new ForbiddenException({ code: "ROOM_MEMBERSHIP_REQUIRED", message: "Join the room before requesting to speak." });
    await this.assertNoBlockBetween(userId, room.participants.map((item) => item.userId));
    const request = await this.prisma.roomSpeakerRequest.findUnique({ where: { roomId_userId: { roomId, userId } }, include: { requester: true } });
    return request ? this.toSpeakerRequest(request) : null;
  }

  async speakerRequests(hostId: string, roomId: string): Promise<SpeakerRequestView[]> {
    await this.assertActiveUser(hostId);
    const room = await this.findRoom(roomId);
    this.assertLive(room);
    this.assertHost(room, hostId);
    return (await this.prisma.roomSpeakerRequest.findMany({ where: { roomId, status: "PENDING" }, include: { requester: true }, orderBy: [{ createdAt: "asc" }, { id: "asc" }] })).map((request) => this.toSpeakerRequest(request));
  }

  async requestToSpeak(userId: string, roomId: string): Promise<SpeakerRequestView> {
    await this.assertActiveUser(userId);
    const room = await this.findRoom(roomId);
    this.assertLive(room);
    const participant = room.participants.find((item) => item.userId === userId);
    if (!participant || participant.role !== "LISTENER") throw new BadRequestException({ code: "ROOM_LISTENER_REQUIRED", message: "Join as a listener before requesting to speak." });
    await this.assertNoBlockBetween(userId, room.participants.map((item) => item.userId));
    try {
      const request = await this.prisma.$transaction(async (tx) => {
        const currentRoom = await tx.liveRoom.findUnique({ where: { id: roomId }, select: { status: true } });
        const currentParticipant = await tx.roomParticipant.findUnique({ where: { roomId_userId: { roomId, userId } }, select: { role: true, leftAt: true } });
        if (!currentRoom || currentRoom.status !== "LIVE") throw new ConflictException({ code: "ROOM_ENDED", message: "This room has ended." });
        if (!currentParticipant || currentParticipant.leftAt || currentParticipant.role !== "LISTENER") throw new ConflictException({ code: "ROOM_LISTENER_REQUIRED", message: "Only an active listener can request to speak." });
        const participants = await tx.roomParticipant.findMany({ where: { roomId, leftAt: null, user: { status: "ACTIVE" } }, select: { userId: true } });
        const participantIds = participants.map((item) => item.userId).filter((id) => id !== userId);
        const blocked = participantIds.length ? await tx.userBlock.findFirst({ where: { OR: [{ blockerId: userId, blockedId: { in: participantIds } }, { blockerId: { in: participantIds }, blockedId: userId }] }, select: { id: true } }) : null;
        if (blocked) throw new ForbiddenException({ code: "ROOM_BLOCKED_PAIR", message: "A blocked pair cannot share room speaking requests." });
        const existing = await tx.roomSpeakerRequest.findUnique({ where: { roomId_userId: { roomId, userId } }, select: { status: true } });
        if (existing?.status === "PENDING") throw new ConflictException({ code: "ROOM_REQUEST_PENDING", message: "Your speaking request is already waiting for the host." });
        if (existing?.status === "ACCEPTED") throw new ConflictException({ code: "ROOM_REQUEST_ALREADY_ACCEPTED", message: "You are already approved as a speaker." });
        const now = new Date();
        return tx.roomSpeakerRequest.upsert({
          where: { roomId_userId: { roomId, userId } },
          create: { roomId, userId },
          update: { status: "PENDING", createdAt: now },
          include: { requester: true },
        });
      }, { isolationLevel: "Serializable" });
      return this.toSpeakerRequest(request);
    } catch (error) {
      if (isSerializationError(error)) throw new ConflictException({ code: "ROOM_CHANGED", message: "The room changed while your request was being sent. Refresh and try again." });
      throw error;
    }
  }

  async cancelSpeakerRequest(userId: string, roomId: string): Promise<SpeakerRequestView> {
    await this.assertActiveUser(userId);
    const result = await this.prisma.roomSpeakerRequest.updateMany({ where: { roomId, userId, status: "PENDING", room: { status: "LIVE" } }, data: { status: "CANCELLED" } });
    if (result.count !== 1) throw new ConflictException({ code: "ROOM_REQUEST_NOT_PENDING", message: "There is no pending speaking request to cancel." });
    const request = await this.prisma.roomSpeakerRequest.findUniqueOrThrow({ where: { roomId_userId: { roomId, userId } }, include: { requester: true } });
    return this.toSpeakerRequest(request);
  }

  async resolveSpeakerRequest(hostId: string, roomId: string, requestId: string, decision: "accept" | "decline"): Promise<SpeakerRequestView> {
    await this.assertActiveUser(hostId);
    try {
      const request = await this.prisma.$transaction(async (tx) => {
        const room = await tx.liveRoom.findUnique({ where: { id: roomId }, select: { hostUserId: true, status: true, category: true } });
        if (!room) throw new NotFoundException({ code: "ROOM_NOT_FOUND", message: "The room was not found." });
        if (room.status !== "LIVE") throw new ConflictException({ code: "ROOM_ENDED", message: "This room has ended." });
        if (room.hostUserId !== hostId) throw new ForbiddenException({ code: "ROOM_HOST_REQUIRED", message: "Only the host can review speaking requests." });
        const current = await tx.roomSpeakerRequest.findFirst({ where: { id: requestId, roomId, status: "PENDING" }, include: { requester: true } });
        if (!current) throw new ConflictException({ code: "ROOM_REQUEST_NOT_PENDING", message: "This speaking request is no longer pending." });
        if (decision === "decline") {
          await tx.roomSpeakerRequest.update({ where: { id: current.id }, data: { status: "DECLINED" } });
          return { ...current, status: "DECLINED" as const, updatedAt: new Date() };
        }
        const participants = await tx.roomParticipant.findMany({ where: { roomId, leftAt: null, user: { status: "ACTIVE" } }, select: { userId: true } });
        const participantIds = participants.map((item) => item.userId).filter((id) => id !== current.userId);
        const blocked = participantIds.length ? await tx.userBlock.findFirst({ where: { OR: [{ blockerId: current.userId, blockedId: { in: participantIds } }, { blockerId: { in: participantIds }, blockedId: current.userId }] }, select: { id: true } }) : null;
        if (blocked) throw new ForbiddenException({ code: "ROOM_BLOCKED_PAIR", message: "A blocked pair cannot be promoted together." });
        const participant = await tx.roomParticipant.findUnique({ where: { roomId_userId: { roomId, userId: current.userId } }, select: { role: true, leftAt: true, user: { select: { status: true } } } });
        if (!participant || participant.leftAt || participant.role !== "LISTENER" || participant.user.status !== "ACTIVE") throw new ConflictException({ code: "ROOM_LISTENER_REQUIRED", message: "The requester is no longer an active listener." });
        const speakers = await tx.roomParticipant.count({ where: { roomId, leftAt: null, role: { in: ["HOST", "SPEAKER"] }, user: { status: "ACTIVE" } } });
        if (speakers >= roomSpeakerCapacity(room.category)) throw new ConflictException({ code: "ROOM_SPEAKER_CAPACITY", message: "The room has reached its speaker capacity." });
        const promoted = await tx.roomParticipant.updateMany({ where: { roomId, userId: current.userId, role: "LISTENER", leftAt: null, user: { status: "ACTIVE" } }, data: { role: "SPEAKER" } });
        if (promoted.count !== 1) throw new ConflictException({ code: "ROOM_LISTENER_REQUIRED", message: "The requester is no longer an active listener." });
        const accepted = await tx.roomSpeakerRequest.update({ where: { id: current.id }, data: { status: "ACCEPTED" }, include: { requester: true } });
        return accepted;
      }, { isolationLevel: "Serializable" });
      if (decision === "accept") {
        const currentRoom = await this.prisma.liveRoom.findUnique({ where: { id: roomId }, select: { category: true } });
        if (currentRoom?.category === "RADIO") await this.syncRadioSpeakerPermission(roomId, request.userId, true);
      }
      return this.toSpeakerRequest(request);
    } catch (error) {
      if (isSerializationError(error)) throw new ConflictException({ code: "ROOM_CHANGED", message: "The room changed while this request was being reviewed. Refresh and try again." });
      throw error;
    }
  }

  private async closeRoom(roomId: string): Promise<void> {
    const room = await this.prisma.liveRoom.findUnique({ where: { id: roomId }, select: { category: true } });
    const mediaService = room && isMediaRoomCategory(room.category) ? this.liveKitRoomService() : null;
    if (mediaService) {
      const [liveRoom] = await mediaService.listRooms([roomId]);
      if (liveRoom) await mediaService.deleteRoom(roomId);
    }
    const now = new Date();
    await this.prisma.$transaction([
      this.prisma.liveRoom.updateMany({ where: { id: roomId, status: "LIVE" }, data: { status: "ENDED", endedAt: now } }),
      this.prisma.roomParticipant.updateMany({ where: { roomId, leftAt: null }, data: { leftAt: now } }),
      this.prisma.roomGame.updateMany({ where: { roomId, status: "IN_PROGRESS" }, data: { status: "CANCELLED", activeRoomId: null, completedAt: now } }),
      this.prisma.roomSpeakerRequest.updateMany({ where: { roomId, status: "PENDING" }, data: { status: "CANCELLED" } }),
    ]);
  }

  private async findRoom(id: string): Promise<RoomRecord> {
    const room = await this.prisma.liveRoom.findUnique({ where: { id }, include: includeRoom });
    if (!room) throw new NotFoundException({ code: "ROOM_NOT_FOUND", message: "The room was not found." });
    return room;
  }

  private async assertActiveUser(id: string): Promise<void> {
    const user = await this.prisma.user.findFirst({ where: { id, status: "ACTIVE" }, select: { id: true } });
    if (!user) throw new ForbiddenException({ code: "ACCOUNT_UNAVAILABLE", message: "An active account is required for this room action." });
  }

  private async assertFlirtAdult(userId: string): Promise<void> {
    const account = await this.prisma.user.findUnique({ where: { id: userId }, select: { dateOfBirth: true } });
    if (!account?.dateOfBirth || calculateAge(account.dateOfBirth) < 18) throw new ForbiddenException({ code: "FLIRT_ROOM_ADULT_REQUIRED", message: "Flirt Room is available only to accounts whose date of birth shows they are 18 or older." });
  }

  private async assertFlirtConsent(userId: string, consent?: boolean): Promise<void> {
    if (consent !== true) throw new ForbiddenException({ code: "FLIRT_ROOM_CONSENT_REQUIRED", message: "Confirm the 18+ Flirt Room opt-in before continuing." });
    await this.assertFlirtAdult(userId);
  }

  private async isApprovedCreator(userId: string): Promise<boolean> {
    const application = await this.prisma.creatorApplication.findUnique({ where: { userId }, select: { status: true, user: { select: { status: true, dateOfBirth: true, qaTestAccount: true } } } });
    if (application?.status === "APPROVED" && application.user.status === "ACTIVE" && application.user.dateOfBirth && calculateAge(application.user.dateOfBirth) >= 18) return true;
    const account = application?.user ?? await this.prisma.user.findUnique({ where: { id: userId }, select: { status: true, dateOfBirth: true, qaTestAccount: true } });
    if (!account || account.status !== "ACTIVE" || !account.dateOfBirth || calculateAge(account.dateOfBirth) < 18) return false;
    const qaCredentialAllowlisted = await isQaOtpAccountAllowlisted(configuration.qaOtpCredentialsFile, userId);
    return Boolean(account && account.status === "ACTIVE" && account.dateOfBirth && calculateAge(account.dateOfBirth) >= 18 && isActiveTemporaryQaCreatorAccess({
      assignment: { userId: configuration.qaTemporaryCreatorUserId, startsAt: configuration.qaTemporaryCreatorStartsAt, expiresAt: configuration.qaTemporaryCreatorExpiresAt },
      userId,
      qaTestAccount: account.qaTestAccount,
      qaCredentialAllowlisted,
      nodeEnv: configuration.nodeEnv,
    }));
  }

  private liveKitRoomService(): RoomServiceClient | null {
    if (!configuration.livekitPublicMediaReady || configuration.rtcProvider !== "livekit-local" || !configuration.livekitUrl || !configuration.livekitApiKey || !configuration.livekitApiSecret) return null;
    const httpUrl = configuration.livekitUrl.replace(/^wss:/i, "https:").replace(/^ws:/i, "http:");
    return new RoomServiceClient(httpUrl, configuration.livekitApiKey, configuration.livekitApiSecret);
  }

  private async hasBlockBetween(userId: string, otherIds: string[]): Promise<boolean> {
    const ids = otherIds.filter((id) => id !== userId);
    if (ids.length === 0) return false;
    return !!(await this.prisma.userBlock.findFirst({ where: { OR: [{ blockerId: userId, blockedId: { in: ids } }, { blockerId: { in: ids }, blockedId: userId }] }, select: { id: true } }));
  }

  private async assertNoBlockBetween(userId: string, otherIds: string[]): Promise<void> {
    if (await this.hasBlockBetween(userId, otherIds)) throw new ForbiddenException({ code: "ROOM_BLOCKED_PAIR", message: "A room participant has blocked or been blocked by your account." });
  }

  private assertLive(room: RoomRecord): void {
    if (room.status !== "LIVE") throw new ConflictException({ code: "ROOM_ENDED", message: "This room has ended." });
  }

  private assertHost(room: RoomRecord, userId: string): void {
    if (room.hostUserId !== userId) throw new ForbiddenException({ code: "ROOM_HOST_REQUIRED", message: "Only the room host can perform this action." });
  }

  private toSummary(room: RoomRecord): LiveRoomSummary {
    const participants = room.participants.filter((p) => p.user.status === "ACTIVE");
    const speakers = participants.filter((p) => p.role === "HOST" || p.role === "SPEAKER").map((p) => this.toParticipant(p));
    const listeners = participants.filter((p) => p.role === "LISTENER").length;
    return { id: room.id, title: room.title, language: room.language, interestIds:room.interestIds??[], category: room.category, status: room.status, provider: configuration.livekitPublicMediaReady && configuration.rtcProvider === "livekit-local" ? "LIVEKIT_LOCAL" : "LOCAL_SIMULATION", host: toUserProfile(room.host), speakers, listenerCount: listeners, createdAt: room.createdAt.toISOString() };
  }

  private toDetail(room: RoomRecord): LiveRoomDetail {
    return { ...this.toSummary(room), speakerCapacity: roomSpeakerCapacity(room.category), participants: room.participants.filter((p) => p.user.status === "ACTIVE").map((p) => this.toParticipant(p)) };
  }

  private toParticipant(participant: RoomRecord["participants"][number]): ParticipantView {
    return { user: toUserProfile(participant.user), role: participant.role, joinedAt: participant.joinedAt.toISOString() };
  }

  private toSpeakerRequest(request: SpeakerRequestRecord): SpeakerRequestView {
    return { id: request.id, roomId: request.roomId, requester: toUserProfile(request.requester), status: request.status, createdAt: request.createdAt.toISOString(), updatedAt: request.updatedAt.toISOString() };
  }
}

export function roomSpeakerCapacity(category: RoomCategory): number { return category === "RADIO" ? 7 : category === "CONNECT_ROOMS" ? 3 : 6; }

function isMediaRoomCategory(category: RoomCategory): boolean {
  return category === "CELEBRITY_LIVE" || category === "RADIO" || category === "FLIRT_LOUNGE_18_PLUS";
}

function isSerializationError(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "P2034";
}
