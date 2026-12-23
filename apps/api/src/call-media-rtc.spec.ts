import { jest } from "@jest/globals";
import { RoomServiceClient, Room } from "livekit-server-sdk";
import { CallsService } from "./calls.service.js";
import { SafetyService } from "./safety.service.js";
import { configuration } from "./config.js";
import { closeLiveKitCallRooms, terminateCallsAndCollectMedia } from "./call-media-rtc.js";
import type { PrismaService } from "./prisma.service.js";
import type { Prisma } from "@prisma/client";

const originalRtc = { rtcProvider: configuration.rtcProvider, livekitCallRoomsExplicitOnly: configuration.livekitCallRoomsExplicitOnly, livekitUrl: configuration.livekitUrl, livekitApiKey: configuration.livekitApiKey, livekitApiSecret: configuration.livekitApiSecret };
const initiatorId = "synthetic-caller";
const receiverId = "synthetic-callee";
const room = { id: "synthetic-call", provider: "LIVEKIT_LOCAL", initiatorId, receiverId };

describe("call media grants and cleanup", () => {
  beforeEach(() => Object.assign(configuration, { rtcProvider: "livekit-local", livekitCallRoomsExplicitOnly: true, livekitUrl: "wss://rtc.example.test", livekitApiKey: "synthetic-key", livekitApiSecret: "synthetic-not-a-real-secret-for-test" }));
  afterEach(() => { Object.assign(configuration, originalRtc); jest.restoreAllMocks(); });

  const active = (mode: "AUDIO" | "VIDEO") => ({ ...room, mode, status: "ACTIVE", lastActivityAt: new Date() });
  function serviceFor(row: unknown) {
    return new CallsService({ callSession: { findUnique: jest.fn<() => Promise<unknown>>().mockResolvedValue(row) } } as unknown as PrismaService);
  }
  function tokenClaims(jwt: string): { sub: string; exp: number; nbf: number; video: { room: string; roomJoin: boolean; canPublish: boolean; canSubscribe: boolean; canPublishSources: string[]; canPublishData: boolean } } {
    return JSON.parse(Buffer.from(jwt.split(".")[1]!, "base64url").toString());
  }

  it.each([["AUDIO", ["microphone"]], ["VIDEO", ["microphone", "camera"]]] as const)("bounds %s publish grants and lifetime", async (mode, sources) => {
    const create = jest.spyOn(RoomServiceClient.prototype, "createRoom").mockResolvedValue(new Room({ name: room.id }));
    const result = await serviceFor(active(mode)).getMediaToken(initiatorId, room.id);
    expect(create).toHaveBeenCalledWith({ name: room.id, maxParticipants: 2 });
    const claims = tokenClaims(result.participantToken);
    expect(claims.sub).toBe(initiatorId);
    expect(claims.video).toMatchObject({ room: room.id, roomJoin: true, canPublish: true, canSubscribe: true, canPublishSources: sources, canPublishData: false });
    expect(claims.exp - claims.nbf).toBe(120);
  });

  it("rejects unrelated users, simulated, terminal and stale calls", async () => {
    await expect(serviceFor(active("VIDEO")).getMediaToken("outsider", room.id)).rejects.toThrow();
    await expect(serviceFor({ ...active("VIDEO"), provider: "LOCAL_SIMULATION" }).getMediaToken(initiatorId, room.id)).rejects.toThrow();
    await expect(serviceFor({ ...active("VIDEO"), status: "ENDED" }).getMediaToken(initiatorId, room.id)).rejects.toThrow();
    await expect(serviceFor({ ...active("VIDEO"), lastActivityAt: new Date(Date.now() - 6 * 60_000) }).getMediaToken(initiatorId, room.id)).rejects.toThrow();
  });

  it("rechecks status after opening media room; closes if the call ended meanwhile", async () => {
    jest.spyOn(RoomServiceClient.prototype, "createRoom").mockResolvedValue(new Room({ name: room.id }));
    const remove = jest.spyOn(RoomServiceClient.prototype, "removeParticipant").mockResolvedValue(undefined);
    const deleteRoom = jest.spyOn(RoomServiceClient.prototype, "deleteRoom").mockResolvedValue(undefined);
    const findUnique = jest.fn<() => Promise<unknown>>().mockResolvedValueOnce(active("VIDEO")).mockResolvedValueOnce({ status: "ENDED", lastActivityAt: new Date() });
    const service = new CallsService({ callSession: { findUnique } } as unknown as PrismaService);
    await expect(service.getMediaToken(initiatorId, room.id)).rejects.toThrow();
    expect(remove).toHaveBeenCalledTimes(2);
    expect(deleteRoom).toHaveBeenCalledWith(room.id);
  });

  it("fails closed unless the operator explicitly enables verified call-room provisioning", async () => {
    configuration.livekitCallRoomsExplicitOnly = false;
    const create = jest.spyOn(RoomServiceClient.prototype, "createRoom");
    await expect(serviceFor(active("AUDIO")).getMediaToken(receiverId, room.id)).rejects.toThrow("Live audio and video are not configured");
    expect(create).not.toHaveBeenCalled();
  });

  it("does not issue a token when media room provisioning fails", async () => {
    jest.spyOn(RoomServiceClient.prototype, "createRoom").mockRejectedValue(new Error("synthetic unavailable server"));
    await expect(serviceFor(active("AUDIO")).getMediaToken(receiverId, room.id)).rejects.toThrow("The call media service is unavailable.");
  });

  it("collects exactly changed RTC rows in the terminal update and removes participants and room", async () => {
    const updateManyAndReturn = jest.fn<() => Promise<unknown[]>>().mockResolvedValue([room, { ...room, id: "simulation", provider: "LOCAL_SIMULATION" }]);
    const tx = { callSession: { updateManyAndReturn } } as unknown as Prisma.TransactionClient;
    const changed = await terminateCallsAndCollectMedia(tx, { status: "ACTIVE" }, { status: "ENDED" });
    expect(changed).toEqual([room]);
    expect(updateManyAndReturn).toHaveBeenCalledWith({ where: { status: "ACTIVE" }, data: { status: "ENDED", initiatorProviderPresent: false, receiverProviderPresent: false }, select: { id: true, provider: true, initiatorId: true, receiverId: true } });
    const remove = jest.spyOn(RoomServiceClient.prototype, "removeParticipant").mockResolvedValue(undefined);
    const deleteRoom = jest.spyOn(RoomServiceClient.prototype, "deleteRoom").mockResolvedValue(undefined);
    await closeLiveKitCallRooms([...changed, room]);
    expect(remove).toHaveBeenCalledTimes(2);
    expect(remove).toHaveBeenCalledWith(room.id, initiatorId, { revokeTokenTs: expect.any(BigInt) });
    expect(remove).toHaveBeenCalledWith(room.id, receiverId, { revokeTokenTs: expect.any(BigInt) });
    expect(deleteRoom).toHaveBeenCalledTimes(1);
    expect(deleteRoom).toHaveBeenCalledWith(room.id);
  });

  it("does not contact LiveKit when simulation provider is selected", async () => {
    configuration.rtcProvider = "local";
    const updateMany = jest.fn<() => Promise<{ count: number }>>().mockResolvedValue({ count: 1 });
    const tx = { callSession: { updateMany } } as unknown as Prisma.TransactionClient;
    expect(await terminateCallsAndCollectMedia(tx, {}, { status: "ENDED" })).toEqual([]);
    expect(updateMany).toHaveBeenCalled();
    const remove = jest.spyOn(RoomServiceClient.prototype, "removeParticipant");
    const deleteRoom = jest.spyOn(RoomServiceClient.prototype, "deleteRoom");
    await closeLiveKitCallRooms([room]);
    expect(remove).not.toHaveBeenCalled();
    expect(deleteRoom).not.toHaveBeenCalled();
  });

  it("cleans up a blocked call only after the DB transaction returns", async () => {
    let committed = false;
    const tx = { $queryRaw: jest.fn(async () => []), userBlock: { upsert: async () => ({}) }, userFavourite: { deleteMany: async () => ({ count: 1 }) }, callSession: { updateManyAndReturn: async () => [room] }, roomParticipant: { findMany: async () => [] } };
    const svc = new SafetyService({
      user: { findFirst: async () => ({ id: receiverId }) },
      $transaction: async (operation: (transaction: typeof tx) => Promise<unknown>) => { const result = await operation(tx); committed = true; return result; },
    } as unknown as PrismaService);
    const remove = jest.spyOn(RoomServiceClient.prototype, "removeParticipant").mockImplementation(async () => { expect(committed).toBe(true); });
    const deleteRoom = jest.spyOn(RoomServiceClient.prototype, "deleteRoom").mockImplementation(async () => { expect(committed).toBe(true); });
    await expect(svc.block(initiatorId, receiverId)).resolves.toEqual({ blocked: true });
    expect(remove).toHaveBeenCalledTimes(2);
    expect(deleteRoom).toHaveBeenCalledWith(room.id);
  });
});
