import { ForbiddenException, ConflictException, ServiceUnavailableException } from "@nestjs/common";
import { jest } from "@jest/globals";
import { randomBytes } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { RoomServiceClient, TrackSource } from "livekit-server-sdk";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { RoomsService, roomSpeakerCapacity } from "./rooms.service.js";
import { configuration } from "./config.js";
import type { PrismaService } from "./prisma.service.js";

const hostId = "d5192b92-d6d8-4f1b-a693-1fc13bb8b5a7";
const listenerId = "9bcba31e-4882-4750-8fe0-75dd335c9247";
const roomId = "796ea74f-c2b5-4847-9943-49f9883a8a77";

function user(id: string) {
  return { id, dateOfBirth: new Date("1990-01-01T00:00:00.000Z"), nickname: "Local member", avatarUrl: null, bio: null, languages: ["en"], interests: [], lastSeenAt: new Date(), status: "ACTIVE" };
}

function room(speakerCount = 1) {
  const hostParticipant = { id: hostId, roomId, userId: hostId, role: "HOST", joinedAt: new Date(), leftAt: null, user: user(hostId) };
  const speakers = Array.from({ length: speakerCount - 1 }, (_, i) => ({ id: `speaker-${i}`, roomId, userId: `speaker-${i}`, role: "SPEAKER", joinedAt: new Date(), leftAt: null, user: user(`speaker-${i}`) }));
  const listener = { id: "listener-membership", roomId, userId: listenerId, role: "LISTENER", joinedAt: new Date(), leftAt: null, user: user(listenerId) };
  return { id: roomId, hostUserId: hostId, title: "Local room", language: "en", category: "CONNECT_ROOMS", mediaMode: null, status: "LIVE", createdAt: new Date(), endedAt: null, host: user(hostId), participants: [hostParticipant, ...speakers, listener] };
}

describe("RoomsService", () => {
  const originalRtc = { rtcProvider: configuration.rtcProvider, livekitUrl: configuration.livekitUrl, livekitApiKey: configuration.livekitApiKey, livekitApiSecret: configuration.livekitApiSecret, livekitPublicMediaReady: configuration.livekitPublicMediaReady, qaTemporaryCreatorUserId: configuration.qaTemporaryCreatorUserId, qaTemporaryCreatorStartsAt: configuration.qaTemporaryCreatorStartsAt, qaTemporaryCreatorExpiresAt: configuration.qaTemporaryCreatorExpiresAt, qaOtpCredentialsFile: configuration.qaOtpCredentialsFile };
  afterEach(() => { Object.assign(configuration, originalRtc); jest.restoreAllMocks(); });

  it("returns only authenticated host's active metadata independently of directory visibility", async () => {
    const metadata = { id: roomId, title: "తెలుగు 🎙️ — Friends! #1", language: "Telugu", category: "RADIO", status: "LIVE", interestIds:[] };
    const findFirst = jest.fn(async () => metadata);
    const prisma = { user: { findFirst: async () => ({ id: hostId }) }, liveRoom: { findFirst } };
    const service = new RoomsService(prisma as unknown as PrismaService);
    await expect(service.currentHosted(hostId)).resolves.toEqual(metadata);
    expect(findFirst).toHaveBeenCalledWith({ where: { hostUserId: hostId, status: "LIVE" }, select: { id: true, title: true, language: true, category: true, status: true, interestIds:true } });
  });

  it("edits only the caller's active radio metadata and validates language and interest catalogue",async()=>{
    const title="తెలుగు 🎙️ — Friends! #1";
    const updateMany=jest.fn(async()=>({count:1}));
    const findFirst=jest.fn(async()=>({id:roomId,category:"RADIO"}));
    const findUniqueOrThrow=jest.fn(async()=>({id:roomId,title,language:"Telugu",interestIds:["music"],category:"RADIO",status:"LIVE"}));
    const tx={$queryRaw:async()=>[{id:hostId}],liveRoom:{findFirst,updateMany,findUniqueOrThrow},languageMaster:{findFirst:async()=>({id:"te"})},interestMaster:{findMany:async()=>[{id:"music"}]}};
    const prisma={user:{findFirst:async()=>({id:hostId})},$transaction:async(callback:(t:typeof tx)=>unknown)=>callback(tx)};
    const service=new RoomsService(prisma as unknown as PrismaService);
    await expect(service.updateHostedRoom(hostId,roomId,{title,language:"Telugu",interestIds:["music"]})).resolves.toMatchObject({title,interestIds:["music"]});
    expect(findFirst).toHaveBeenCalledWith({where:{id:roomId,hostUserId:hostId,status:"LIVE"},select:{id:true,category:true}});
    expect(updateMany).toHaveBeenCalledWith({where:{id:roomId,hostUserId:hostId,status:"LIVE",category:"RADIO"},data:{title,language:"Telugu",interestIds:["music"]}});
    findFirst.mockResolvedValueOnce(null as never);
    await expect(service.updateHostedRoom(listenerId,roomId,{title,language:"Telugu",interestIds:["music"]})).rejects.toMatchObject({response:{code:"ROOM_HOST_REQUIRED"}});
    expect(updateMany).toHaveBeenCalledTimes(1);
    await expect(service.updateHostedRoom(hostId,roomId,{title,language:"Telugu",interestIds:["music","invalid"]})).rejects.toMatchObject({response:{code:"ROOM_INTEREST_INVALID"}});
    expect(updateMany).toHaveBeenCalledTimes(1);
  });

  it("filters live rooms by persisted language without changing block visibility rules", async () => {
    const found = { ...room(), category: "CONNECT_ROOMS" };
    const prisma = {
      user: { findFirst: async () => ({ id: listenerId }) },
      liveRoom: { findMany: async (args: { where: unknown }) => {
        expect(args.where).toEqual({ status: "LIVE", language: { equals: "Hindi", mode: "insensitive" } });
        return [found];
      } },
      userBlock: { findFirst: async () => null },
    };
    const service = new RoomsService(prisma as unknown as PrismaService);
    const result = await service.list(listenerId, "Hindi");
    expect(result).toHaveLength(1);
  });

  it("lists live rooms without applying a language constraint when no filter is supplied", async () => {
    const prisma = {
      user: { findFirst: async () => ({ id: listenerId }) },
      liveRoom: { findMany: async (args: { where: unknown }) => {
        expect(args.where).toEqual({ status: "LIVE" });
        return [];
      } },
    };
    const service = new RoomsService(prisma as unknown as PrismaService);
    await expect(service.list(listenerId)).resolves.toEqual([]);
  });

  it("reports the configured RTC provider in room summaries", async () => {
    const found = room();
    const prisma = {
      user: { findFirst: async () => ({ id: listenerId }) },
      liveRoom: { findMany: async () => [found] },
      userBlock: { findFirst: async () => null },
    };
    const service = new RoomsService(prisma as unknown as PrismaService);

    configuration.rtcProvider = "local";
    await expect(service.list(listenerId)).resolves.toMatchObject([{ provider: "LOCAL_SIMULATION" }]);

    Object.assign(configuration, { rtcProvider: "livekit-local", livekitPublicMediaReady: true });
    await expect(service.list(listenerId)).resolves.toMatchObject([{ provider: "LIVEKIT_LOCAL" }]);
  });

  it("filters live rooms by category", async () => {
    const found = { ...room(), category: "CONNECT_ROOMS" };
    const prisma = {
      user: { findFirst: async () => ({ id: listenerId }) },
      liveRoom: { findMany: async (args: { where: unknown }) => {
        expect(args.where).toEqual({ status: "LIVE", category: "CONNECT_ROOMS" });
        return [found];
      } },
      userBlock: { findFirst: async () => null },
    };
    const service = new RoomsService(prisma as unknown as PrismaService);

    await expect(service.list(listenerId, undefined, "CONNECT_ROOMS")).resolves.toMatchObject([{ category: "CONNECT_ROOMS" }]);
  });

  it("reports Radio listeners from connected RTC participants only", async () => {
    Object.assign(configuration, { rtcProvider: "livekit-local", livekitUrl: "wss://rtc.local", livekitApiKey: "local-key", livekitApiSecret: "local-secret", livekitPublicMediaReady: true });
    jest.spyOn(RoomServiceClient.prototype, "listRooms").mockResolvedValue([{ name: roomId } as never]);
    jest.spyOn(RoomServiceClient.prototype, "listParticipants").mockResolvedValue([
      { identity: hostId, tracks: [{ source: TrackSource.MICROPHONE }] },
      { identity: listenerId, tracks: [] },
      { identity: "actual-listener-two", tracks: [] },
    ] as never);
    const prisma = {
      user: { findFirst: async () => ({ id: listenerId }) },
      liveRoom: { findMany: async () => [{ ...room(), category: "RADIO" }] },
      userBlock: { findFirst: async () => null },
    };
    const service = new RoomsService(prisma as unknown as PrismaService);
    await expect(service.list(listenerId, undefined, "RADIO")).resolves.toMatchObject([{ category: "RADIO", listenerCount: 2, provider: "LIVEKIT_LOCAL" }]);
  });

  it("hides Radio room metadata when its host has no active microphone track", async () => {
    Object.assign(configuration, { rtcProvider: "livekit-local", livekitUrl: "wss://rtc.local", livekitApiKey: "local-key", livekitApiSecret: "local-secret", livekitPublicMediaReady: true });
    jest.spyOn(RoomServiceClient.prototype, "listRooms").mockResolvedValue([{ name: roomId } as never]);
    jest.spyOn(RoomServiceClient.prototype, "listParticipants").mockResolvedValue([{ identity: hostId, tracks: [] }] as never);
    const prisma = {
      user: { findFirst: async () => ({ id: listenerId }) },
      liveRoom: { findMany: async () => [{ ...room(), category: "RADIO" }] },
      userBlock: { findFirst: async () => null },
    };
    const service = new RoomsService(prisma as unknown as PrismaService);
    await expect(service.list(listenerId, undefined, "RADIO")).resolves.toEqual([]);
  });

  it("persists a selected category when creating a room", async () => {
    const createdRoom = { ...room(), category: "WATCH_TOGETHER" };
    const create = async (args: { data: Record<string, unknown> }) => {
      expect(args.data).toMatchObject({ hostUserId: hostId, title: "A watch room", language: "Hindi", category: "WATCH_TOGETHER" });
      return { id: roomId };
    };
    const tx = {
      $queryRaw: async () => [{ id: hostId }],
      liveRoom: { findFirst: async () => null, create, findUniqueOrThrow: async () => createdRoom },
      roomParticipant: { create: async () => ({}) },
    };
    const prisma = {
      user: { findFirst: async () => ({ id: hostId }) },
      $transaction: async <T>(callback: (transaction: typeof tx) => Promise<T>) => callback(tx),
    };
    const service = new RoomsService(prisma as unknown as PrismaService);

    await expect(service.create(hostId, { title: " A watch room ", language: " Hindi ", category: "WATCH_TOGETHER" }))
      .resolves.toMatchObject({ category: "WATCH_TOGETHER" });
  });

  it("checks the locked host's existing live room before creating another, regardless of category", async () => {
    const create = jest.fn();
    const locked = jest.fn(async (..._args: unknown[]) => [{ id: hostId }]);
    const findFirst = jest.fn(async (..._args: unknown[]) => ({ id: roomId }));
    const tx = { $queryRaw: locked, liveRoom: { findFirst, create } };
    const prisma = { user: { findFirst: async () => ({ id: hostId }) },
      $transaction: async (callback: (transaction: typeof tx) => Promise<unknown>) => callback(tx) };
    const service = new RoomsService(prisma as unknown as PrismaService);
    await expect(service.create(hostId, { title: "Second", language: "English" })).rejects.toMatchObject({ response: { code: "ROOM_ALREADY_LIVE", roomId } });
    expect(String(locked.mock.calls[0]?.[0])).toContain("FOR UPDATE");
    expect(findFirst).toHaveBeenCalledWith({where:{hostUserId:hostId,status:"LIVE"},select:{id:true}});
    expect(locked.mock.invocationCallOrder[0]).toBeLessThan(findFirst.mock.invocationCallOrder[0]!);
    expect(create).not.toHaveBeenCalled();
  });

  it("non-host cannot revoke speaking permission for another member", async () => {
    const found = {...room(),category:"RADIO"};
    const tx = jest.fn();
    const prisma={user:{findFirst:async()=>({id:hostId})},liveRoom:{findUnique:async()=>found},$transaction:tx};
    const service=new RoomsService(prisma as unknown as PrismaService);
    await expect(service.revokeSpeaker(listenerId,roomId,hostId)).rejects.toBeInstanceOf(ForbiddenException);
    expect(tx).not.toHaveBeenCalled();
  });

  it("Radio allow grants mic publishing entitlement without unmuting; revoke mutes and removes entitlement", async () => {
    Object.assign(configuration, { rtcProvider: "livekit-local", livekitUrl: "wss://rtc.local", livekitApiKey: "local-key", livekitApiSecret: "local-secret", livekitPublicMediaReady: true });
    const list = jest.spyOn(RoomServiceClient.prototype, "listParticipants").mockResolvedValue([{identity:listenerId,tracks:[{source:TrackSource.MICROPHONE,sid:"track",muted:false}]}] as never);
    const mute = jest.spyOn(RoomServiceClient.prototype,"mutePublishedTrack").mockResolvedValue({} as never);
    const permissions = jest.spyOn(RoomServiceClient.prototype,"updateParticipant").mockResolvedValue({} as never);
    const found = {...room(),category:"RADIO"};
    let role="LISTENER";
    const tx={liveRoom:{findUnique:async()=>({status:"LIVE",hostUserId:hostId,category:"RADIO"})},
      $queryRaw:async()=>[{role}], roomParticipant:{count:async()=>1,updateMany:async(args:{data:{role:string}})=>{role=args.data.role;return {count:1}}},roomSpeakerRequest:{updateMany:async()=>({count:1})}};
    const prisma={user:{findFirst:async()=>({id:hostId})},liveRoom:{findUnique:async()=>({...found,participants:found.participants.map(p=>p.userId===listenerId?{...p,role}:p)})},
      userBlock:{findFirst:async()=>null},$transaction:async(fn:(t:typeof tx)=>Promise<unknown>)=>fn(tx)};
    const service=new RoomsService(prisma as unknown as PrismaService);
    jest.spyOn(service,"get").mockResolvedValue({id:roomId} as never);
    await service.promote(hostId,roomId,listenerId);
    expect(permissions).toHaveBeenLastCalledWith(roomId,listenerId,{permission:{canPublish:true,canSubscribe:true,canPublishData:false,canPublishSources:[TrackSource.MICROPHONE]}});
    expect(mute).not.toHaveBeenCalled();
    await service.revokeSpeaker(hostId,roomId,listenerId);
    expect(mute).toHaveBeenCalledWith(roomId,listenerId,"track",true);
    expect(permissions).toHaveBeenLastCalledWith(roomId,listenerId,{permission:{canPublish:false,canSubscribe:true,canPublishData:false,canPublishSources:[]}});
    expect(list).toHaveBeenCalledTimes(2);
  });

  it("does not let an unapproved account create a celebrity live room through the general room endpoint", async () => {
    const prisma = {
      user: { findFirst: async () => ({ id: hostId }) },
      creatorApplication: { findUnique: async () => ({ status: "PENDING", user: { status: "ACTIVE", dateOfBirth: new Date("1990-01-01T00:00:00.000Z") } }) },
    };
    const service = new RoomsService(prisma as unknown as PrismaService);

    await expect(service.create(hostId, { title: "Creator broadcast", language: "Hindi", category: "CELEBRITY_LIVE" }))
      .rejects.toBeInstanceOf(ForbiddenException);
  });

  it("accepts an exact, adult QA account for temporary host eligibility but still fails closed when media is unavailable", async () => {
    const previousEnv = configuration.nodeEnv;
    configuration.nodeEnv = "development";
    configuration.qaTemporaryCreatorUserId = hostId;
    configuration.qaTemporaryCreatorStartsAt = new Date(Date.now() - 60_000).toISOString();
    configuration.qaTemporaryCreatorExpiresAt = new Date(Date.now() + 60_000).toISOString();
    const directory = await mkdtemp(join(tmpdir(), "uokay-qa-room-test-"));
    const credentialsFile = join(directory, "qa-credentials.json");
    await writeFile(credentialsFile, JSON.stringify({ accounts: [{ phoneE164: "+12025550161", userId: hostId, code: randomBytes(32).toString("base64url") }] }), { encoding: "utf8", mode: 0o600 });
    configuration.qaOtpCredentialsFile = credentialsFile;
    try {
      const prisma = {
        user: { findFirst: async () => ({ id: hostId }), findUnique: async () => ({ id: hostId, status: "ACTIVE", qaTestAccount: true, dateOfBirth: new Date("1990-01-01T00:00:00.000Z") }) },
        creatorApplication: { findUnique: async () => null },
      };
      const service = new RoomsService(prisma as unknown as PrismaService);
      await expect(service.create(hostId, { title: "QA Radio", language: "English", category: "RADIO" }))
        .rejects.toMatchObject({ response: { code: "ROOM_MEDIA_UNAVAILABLE" } });
    } finally { configuration.nodeEnv = previousEnv; await rm(directory, { recursive: true, force: true }); }
  });

  it("requires explicit Flirt Room consent and an adult account before creating a room", async () => {
    const prisma = {
      user: { findFirst: async () => ({ id: hostId }), findUnique: async () => ({ dateOfBirth: new Date("2012-01-01T00:00:00.000Z") }) },
    };
    const service = new RoomsService(prisma as unknown as PrismaService);
    await expect(service.create(hostId, { title: "Flirt room", language: "English", category: "FLIRT_LOUNGE_18_PLUS" }))
      .rejects.toMatchObject({ response: { code: "FLIRT_ROOM_CONSENT_REQUIRED" } });
    await expect(service.create(hostId, { title: "Flirt room", language: "English", category: "FLIRT_LOUNGE_18_PLUS", adultFlirtConsent: true }))
      .rejects.toMatchObject({ response: { code: "FLIRT_ROOM_ADULT_REQUIRED" } });
  });

  it("requires explicit adult opt-in when joining a Flirt Room", async () => {
    const prisma = {
      user: { findFirst: async () => ({ id: listenerId }), findUnique: async () => ({ dateOfBirth: new Date("1990-01-01T00:00:00.000Z") }) },
      liveRoom: { findUnique: async () => ({ ...room(), category: "FLIRT_LOUNGE_18_PLUS" }) },
    };
    const service = new RoomsService(prisma as unknown as PrismaService);
    await expect(service.join(listenerId, roomId)).rejects.toMatchObject({ response: { code: "FLIRT_ROOM_CONSENT_REQUIRED" } });
  });

  it("does not list Flirt Rooms to accounts whose date of birth shows they are under 18", async () => {
    const prisma = {
      user: { findFirst: async () => ({ id: listenerId }), findUnique: async () => ({ dateOfBirth: new Date("2012-01-01T00:00:00.000Z") }) },
      liveRoom: { findMany: jest.fn() },
    };
    const service = new RoomsService(prisma as unknown as PrismaService);
    await expect(service.list(listenerId, undefined, "FLIRT_LOUNGE_18_PLUS"))
      .rejects.toMatchObject({ response: { code: "FLIRT_ROOM_ADULT_REQUIRED" } });
    expect(prisma.liveRoom.findMany).not.toHaveBeenCalled();
  });

  it("issues a room-scoped microphone-only publisher token to active speakers", async () => {
    Object.assign(configuration, { rtcProvider: "livekit-local", livekitUrl: "wss://rtc.local", livekitApiKey: "local-key", livekitApiSecret: "local-secret", livekitPublicMediaReady: true });
    const current = room();
    current.participants.find((item) => item.userId === listenerId)!.role = "SPEAKER";
    const prisma = {
      user: { findFirst: async () => ({ id: listenerId }) },
      liveRoom: { findUnique: async () => current },
      userBlock: { findFirst: async () => null },
    };
    const service = new RoomsService(prisma as unknown as PrismaService);
    const result = await service.getMediaToken(listenerId, roomId);
    const payload = JSON.parse(Buffer.from(result.participantToken.split(".")[1]!, "base64url").toString()) as { sub: string; video: Record<string, unknown> };

    expect(result).toMatchObject({ serverUrl: "wss://rtc.local", canPublishAudio: true });
    expect(payload.sub).toBe(listenerId);
    expect(payload.video).toMatchObject({ room: roomId, roomJoin: true, canPublish: true, canSubscribe: true, canPublishData: false, canPublishSources: ["microphone"] });
  });

  it("issues a subscribe-only token to listeners and blocks nonmembers or ended rooms", async () => {
    Object.assign(configuration, { rtcProvider: "livekit-local", livekitUrl: "wss://rtc.local", livekitApiKey: "local-key", livekitApiSecret: "local-secret", livekitPublicMediaReady: true });
    const current = room();
    const prisma = {
      user: { findFirst: async () => ({ id: listenerId }) },
      liveRoom: { findUnique: async () => current },
      userBlock: { findFirst: async () => null },
    };
    const service = new RoomsService(prisma as unknown as PrismaService);
    const result = await service.getMediaToken(listenerId, roomId);
    const payload = JSON.parse(Buffer.from(result.participantToken.split(".")[1]!, "base64url").toString()) as { video: Record<string, unknown> };
    expect(result.canPublishAudio).toBe(false);
    expect(payload.video).toMatchObject({ canPublish: false, canSubscribe: true, canPublishData: false, canPublishSources: [] });

    await expect(service.getMediaToken("not-a-member", roomId)).rejects.toBeInstanceOf(ForbiddenException);
    current.status = "ENDED";
    await expect(service.getMediaToken(listenerId, roomId)).rejects.toBeInstanceOf(ConflictException);
  });

  it("grants an approved creator camera publishing while keeping the broadcast room-scoped", async () => {
    Object.assign(configuration, { rtcProvider: "livekit-local", livekitUrl: "wss://rtc.local", livekitApiKey: "local-key", livekitApiSecret: "local-secret", livekitPublicMediaReady: true });
    const current = { ...room(), category: "CELEBRITY_LIVE", mediaMode: "VIDEO" };
    const prisma = {
      user: { findFirst: async () => ({ id: hostId }) },
      liveRoom: { findUnique: async () => current },
      creatorApplication: { findUnique: async () => ({ status: "APPROVED", user: { status: "ACTIVE", dateOfBirth: new Date("1990-01-01T00:00:00.000Z") } }) },
      userBlock: { findFirst: async () => null },
    };
    const service = new RoomsService(prisma as unknown as PrismaService);

    const result = await service.getMediaToken(hostId, roomId);
    const payload = JSON.parse(Buffer.from(result.participantToken.split(".")[1]!, "base64url").toString()) as { video: Record<string, unknown> };

    expect(result).toMatchObject({ canPublishAudio: true, canPublishVideo: true, isCreatorHost: true });
    expect(payload.video).toMatchObject({ room: roomId, canPublish: true, canSubscribe: true, canPublishSources: ["microphone", "camera"] });
  });

  it("does not grant camera publishing to an approved creator who started audio-only", async () => {
    Object.assign(configuration, { rtcProvider: "livekit-local", livekitUrl: "wss://rtc.local", livekitApiKey: "local-key", livekitApiSecret: "local-secret", livekitPublicMediaReady: true });
    const prisma = {
      user: { findFirst: async () => ({ id: hostId }) },
      liveRoom: { findUnique: async () => ({ ...room(), category: "CELEBRITY_LIVE", mediaMode: "AUDIO" }) },
      creatorApplication: { findUnique: async () => ({ status: "APPROVED", user: { status: "ACTIVE", dateOfBirth: new Date("1990-01-01T00:00:00.000Z") } }) },
      userBlock: { findFirst: async () => null },
    };
    const service = new RoomsService(prisma as unknown as PrismaService);

    const result = await service.getMediaToken(hostId, roomId);
    const payload = JSON.parse(Buffer.from(result.participantToken.split(".")[1]!, "base64url").toString()) as { video: Record<string, unknown> };
    expect(result).toMatchObject({ canPublishAudio: true, canPublishVideo: false, isCreatorHost: true });
    expect(payload.video).toMatchObject({ canPublishSources: ["microphone"] });
  });

  it("rejects a creator host media token after creator approval is absent", async () => {
    Object.assign(configuration, { rtcProvider: "livekit-local", livekitUrl: "wss://rtc.local", livekitApiKey: "local-key", livekitApiSecret: "local-secret", livekitPublicMediaReady: true });
    const prisma = {
      user: { findFirst: async () => ({ id: hostId }) },
      liveRoom: { findUnique: async () => ({ ...room(), category: "CELEBRITY_LIVE" }) },
      creatorApplication: { findUnique: async () => ({ status: "PENDING", user: { status: "ACTIVE", dateOfBirth: new Date("1990-01-01T00:00:00.000Z") } }) },
      userBlock: { findFirst: async () => null },
    };
    const service = new RoomsService(prisma as unknown as PrismaService);

    await expect(service.getMediaToken(hostId, roomId)).rejects.toBeInstanceOf(ForbiddenException);
  });

  it("reports live creator viewers and video mode from connected LiveKit participants, not DB members", async () => {
    Object.assign(configuration, { rtcProvider: "livekit-local", livekitUrl: "wss://rtc.local", livekitApiKey: "local-key", livekitApiSecret: "local-secret", livekitPublicMediaReady: true });
    jest.spyOn(RoomServiceClient.prototype, "listRooms").mockResolvedValue([{ name: roomId } as never]);
    jest.spyOn(RoomServiceClient.prototype, "listParticipants").mockResolvedValue([
      { identity: hostId, tracks: [{ source: TrackSource.CAMERA }] },
      { identity: listenerId, tracks: [] },
      { identity: "second-viewer", tracks: [] },
    ] as never);
    const service = new RoomsService({} as PrismaService);

    await expect(service.getCreatorLiveMediaSnapshot(roomId, hostId)).resolves.toEqual({ viewerCount: 2, mediaMode: "VIDEO" });
  });

  it("keeps a fresh creator session open briefly while the host media track starts", () => {
    const service = new RoomsService({} as PrismaService);
    expect(service.isCreatorLiveStarting(new Date(Date.now() - 30_000))).toBe(true);
    expect(service.isCreatorLiveStarting(new Date(Date.now() - 100_000))).toBe(false);
  });

  it("requires the local LiveKit provider and denies blocked participants", async () => {
    Object.assign(configuration, { rtcProvider: "local", livekitUrl: "wss://rtc.local", livekitApiKey: "local-key", livekitApiSecret: "local-secret" });
    const prisma = {
      user: { findFirst: async () => ({ id: listenerId }) },
      liveRoom: { findUnique: async () => room() },
      userBlock: { findFirst: async () => ({ id: "blocked-pair" }) },
    };
    const service = new RoomsService(prisma as unknown as PrismaService);
    await expect(service.getMediaToken(listenerId, roomId)).rejects.toBeInstanceOf(ServiceUnavailableException);

    Object.assign(configuration, { rtcProvider: "livekit-local", livekitPublicMediaReady: true });
    await expect(service.getMediaToken(listenerId, roomId)).rejects.toBeInstanceOf(ForbiddenException);
  });

  it("refuses joins when a room participant has blocked the caller", async () => {
    const prisma = {
      user: { findFirst: async () => ({ id: listenerId }) },
      liveRoom: { findUnique: async () => room() },
      userBlock: { findFirst: async () => ({ id: "block" }) },
    };
    const service = new RoomsService(prisma as unknown as PrismaService);
    await expect(service.join(listenerId, roomId)).rejects.toBeInstanceOf(ForbiddenException);
  });

  it("enforces the Connect total three active speaker limit, including the host", async () => {
    const tx = {
      liveRoom: { findUnique: async () => ({ hostUserId: hostId, status: "LIVE", category: "CONNECT_ROOMS" }) },
      roomParticipant: { count: async () => 3, updateMany: async () => ({ count: 1 }) },
    };
    const prisma = {
      user: { findFirst: async () => ({ id: hostId }) },
      liveRoom: { findUnique: async () => room(3) },
      userBlock: { findFirst: async () => null },
      $transaction: async (callback: (transaction: typeof tx) => Promise<unknown>) => callback(tx),
    };
    const service = new RoomsService(prisma as unknown as PrismaService);
    await expect(service.promote(hostId, roomId, listenerId)).rejects.toBeInstanceOf(ConflictException);
  });

  it("RADIO capacity permits six guest speakers including the next approved guest, while Connect has three total and other rooms stay at six", async()=>{
    expect(roomSpeakerCapacity("RADIO")).toBe(7);
    expect(roomSpeakerCapacity("CONNECT_ROOMS")).toBe(3);
    for(const category of ["CELEBRITY_LIVE","FLIRT_LOUNGE_18_PLUS"] as const) expect(roomSpeakerCapacity(category)).toBe(6);
    const sentinel=new Error("simulated write boundary");
    let count=6;
    const updateMany=jest.fn(async()=>{throw sentinel;});
    const tx={liveRoom:{findUnique:async()=>({hostUserId:hostId,status:"LIVE",category:"RADIO"})},roomParticipant:{count:async()=>count,updateMany}};
    const transaction=jest.fn(async(callback:(t:typeof tx)=>Promise<unknown>,_options:unknown)=>callback(tx));
    const prisma={user:{findFirst:async()=>({id:hostId})},liveRoom:{findUnique:async()=>({...room(6),category:"RADIO"})},userBlock:{findFirst:async()=>null},$transaction:transaction};
    const service=new RoomsService(prisma as unknown as PrismaService);
    await expect(service.promote(hostId,roomId,listenerId)).rejects.toBe(sentinel);
    expect(updateMany).toHaveBeenCalledTimes(1);
    expect(transaction).toHaveBeenLastCalledWith(expect.any(Function),{isolationLevel:"Serializable"});
    count=7;
    await expect(service.promote(hostId,roomId,listenerId)).rejects.toMatchObject({response:{code:"ROOM_SPEAKER_CAPACITY"}});
    expect(updateMany).toHaveBeenCalledTimes(1);
  });

  it("RADIO waitlist approval uses the same seven-total capacity inside a serializable transaction",async()=>{
    let count=6;const now=new Date();const sentinel=new Error("simulated write boundary");
    const updateMany=jest.fn(async()=>{throw sentinel;});
    const tx={liveRoom:{findUnique:async()=>({hostUserId:hostId,status:"LIVE",category:"RADIO"})},roomSpeakerRequest:{findFirst:async()=>({id:"request-id",roomId,userId:listenerId,status:"PENDING",createdAt:now,updatedAt:now,requester:user(listenerId)})},roomParticipant:{findMany:async()=>[{userId:hostId},{userId:listenerId}],findUnique:async()=>({role:"LISTENER",leftAt:null,user:{status:"ACTIVE"}}),count:async()=>count,updateMany},userBlock:{findFirst:async()=>null}};
    const transaction=jest.fn(async(callback:(t:typeof tx)=>Promise<unknown>,_options:unknown)=>callback(tx));
    const service=new RoomsService({user:{findFirst:async()=>({id:hostId})},$transaction:transaction} as unknown as PrismaService);
    await expect(service.resolveSpeakerRequest(hostId,roomId,"request-id","accept")).rejects.toBe(sentinel);
    expect(updateMany).toHaveBeenCalledTimes(1);
    expect(transaction).toHaveBeenLastCalledWith(expect.any(Function),{isolationLevel:"Serializable"});
    count=7;
    await expect(service.resolveSpeakerRequest(hostId,roomId,"request-id","accept")).rejects.toMatchObject({response:{code:"ROOM_SPEAKER_CAPACITY"}});
    expect(updateMany).toHaveBeenCalledTimes(1);
  });

  it("Connect capacity permits the second guest, rejects the third and uses serialized checks on direct and queued promotions",async()=>{
    let count=2;const now=new Date();const sentinel=new Error("simulated write boundary");
    const updateMany=jest.fn(async()=>{throw sentinel});
    const tx={liveRoom:{findUnique:async()=>({hostUserId:hostId,status:"LIVE",category:"CONNECT_ROOMS"})},roomSpeakerRequest:{findFirst:async()=>({id:"request-id",roomId,userId:listenerId,status:"PENDING",createdAt:now,updatedAt:now,requester:user(listenerId)})},roomParticipant:{findMany:async()=>[{userId:hostId},{userId:listenerId}],findUnique:async()=>({role:"LISTENER",leftAt:null,user:{status:"ACTIVE"}}),count:async()=>count,updateMany},userBlock:{findFirst:async()=>null}};
    const transaction=jest.fn(async(callback:(t:typeof tx)=>Promise<unknown>,_options:unknown)=>callback(tx));
    const service=new RoomsService({user:{findFirst:async()=>({id:hostId})},liveRoom:{findUnique:async()=>room(2)},userBlock:{findFirst:async()=>null},$transaction:transaction} as unknown as PrismaService);
    await expect(service.promote(hostId,roomId,listenerId)).rejects.toBe(sentinel);
    await expect(service.resolveSpeakerRequest(hostId,roomId,"request-id","accept")).rejects.toBe(sentinel);
    expect(updateMany).toHaveBeenCalledTimes(2);
    expect(transaction).toHaveBeenLastCalledWith(expect.any(Function),{isolationLevel:"Serializable"});
    count=3;
    await expect(service.promote(hostId,roomId,listenerId)).rejects.toMatchObject({response:{code:"ROOM_SPEAKER_CAPACITY"}});
    await expect(service.resolveSpeakerRequest(hostId,roomId,"request-id","accept")).rejects.toMatchObject({response:{code:"ROOM_SPEAKER_CAPACITY"}});
    expect(updateMany).toHaveBeenCalledTimes(2);
  });

  it("rejects speaker promotion by a non-host", async () => {
    const prisma = {
      user: { findFirst: async () => ({ id: listenerId }) },
      liveRoom: { findUnique: async () => room() },
    };
    const service = new RoomsService(prisma as unknown as PrismaService);
    await expect(service.promote(listenerId, roomId, hostId)).rejects.toBeInstanceOf(ForbiddenException);
  });

  it("enforces the three-speaker Connect limit when accepting a queued request", async () => {
    const now = new Date();
    const tx = {
      liveRoom: { findUnique: async () => ({ hostUserId: hostId, status: "LIVE", category: "CONNECT_ROOMS" }) },
      roomSpeakerRequest: { findFirst: async () => ({ id: "request-id", roomId, userId: listenerId, status: "PENDING", createdAt: now, updatedAt: now, requester: user(listenerId) }) },
      roomParticipant: {
        findMany: async () => [{ userId: hostId }, { userId: listenerId }],
        findUnique: async () => ({ role: "LISTENER", leftAt: null, user: { status: "ACTIVE" } }),
        count: async () => 3,
        updateMany: async () => ({ count: 1 }),
      },
      userBlock: { findFirst: async () => null },
    };
    const prisma = {
      user: { findFirst: async () => ({ id: hostId }) },
      $transaction: async <T>(callback: (transaction: typeof tx) => Promise<T>) => callback(tx),
    };
    const service = new RoomsService(prisma as unknown as PrismaService);
    await expect(service.resolveSpeakerRequest(hostId, roomId, "request-id", "accept")).rejects.toBeInstanceOf(ConflictException);
  });
});
