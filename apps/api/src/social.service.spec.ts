import { SocialService } from "./social.service.js";
import type { PrismaService } from "./prisma.service.js";

describe("SocialService blocked conversation guard", () => {
  const userId = "d5192b92-d6d8-4f1b-a693-1fc13bb8b5a7";
  const otherId = "9bcba31e-4882-4750-8fe0-75dd335c9247";
  const conversationId = "796ea74f-c2b5-4847-9943-49f9883a8a77";

  function makeService() {
    let messageWriteCalled = false;
    let notificationWriteCalled = false;
    const prisma = {
      conversation: { findUnique: async () => ({ id: conversationId, participantAId: userId, participantBId: otherId }) },
      user: { findMany: async () => [{ id: userId, status: "ACTIVE" }, { id: otherId, status: "ACTIVE" }] },
      userBlock: { findFirst: async () => ({ id: "block-id" }) },
      friendRequest: { count: async () => 1 },
      chatMessage: {
        updateMany: async () => { messageWriteCalled = true; },
        findMany: async () => [],
        count: async () => 0,
        create: async () => { messageWriteCalled = true; return {}; },
      },
      notification: { create: async () => { notificationWriteCalled = true; return {}; } },
    };
    return { service: new SocialService(prisma as unknown as PrismaService), wasMessageWriteCalled: () => messageWriteCalled, wasNotificationWriteCalled: () => notificationWriteCalled };
  }

  it("denies reading messages for a blocked pair", async () => {
    const { service, wasMessageWriteCalled } = makeService();
    await expect(service.messages(userId, conversationId, 1, 30)).rejects.toThrow("Social features are unavailable for this account pair.");
    expect(wasMessageWriteCalled()).toBe(false);
  });

  it("denies sending messages for a blocked pair without storing message content", async () => {
    const { service, wasMessageWriteCalled } = makeService();
    await expect(service.sendMessage(userId, conversationId, "private test message")).rejects.toThrow("Social features are unavailable for this account pair.");
    expect(wasMessageWriteCalled()).toBe(false);
  });

  it("does not create a direct-message notification when a blocked pair is denied", async () => {
    const { service, wasNotificationWriteCalled } = makeService();
    await expect(service.sendMessage(userId, conversationId, "blocked message")).rejects.toThrow("Social features are unavailable for this account pair.");
    expect(wasNotificationWriteCalled()).toBe(false);
  });

  it("creates a generic notification for only the conversation recipient in the message transaction", async () => {
    const createdAt = new Date("2026-12-12T12:00:00.000Z");
    const messageWrites: unknown[] = [];
    const notificationWrites: unknown[] = [];
    const conversationWrites: unknown[] = [];
    const tx = {
      chatMessage: { create: async ({ data }: { data: unknown }) => { messageWrites.push(data); return { id: "message-id", conversationId, senderId: userId, body: "secret text", createdAt }; } },
      conversation: { update: async ({ data }: { data: unknown }) => { conversationWrites.push(data); return {}; } },
      notification: { create: async ({ data }: { data: unknown }) => { notificationWrites.push(data); return {}; } },
    };
    const prisma = {
      conversation: { findUnique: async () => ({ id: conversationId, participantAId: userId, participantBId: otherId }) },
      user: { findMany: async () => [{ id: userId, status: "ACTIVE" }, { id: otherId, status: "ACTIVE" }] },
      userBlock: { findFirst: async () => null },
      friendRequest: { count: async () => 1 },
      $transaction: async <T>(callback: (transaction: typeof tx) => Promise<T>) => callback(tx),
    };
    const service = new SocialService(prisma as unknown as PrismaService);

    const result = await service.sendMessage(userId, conversationId, "secret text");

    expect(result.id).toBe("message-id");
    expect(messageWrites).toEqual([{ conversationId, senderId: userId, body: "secret text" }]);
    expect(conversationWrites).toHaveLength(1);
    expect(notificationWrites).toEqual([{
      userId: otherId,
      kind: "DIRECT_MESSAGE",
      title: "New direct message",
      body: "A friend sent you a direct message.",
    }]);
    expect(JSON.stringify(notificationWrites)).not.toContain("secret text");
  });

  it("returns pending friend requests while hiding pairs that are blocked or unavailable", async () => {
    const sender = {
      id: otherId,
      phoneE164: "+919876543210",
      countryCode: "+91",
      dateOfBirth: new Date("1990-01-01T00:00:00.000Z"),
      nickname: "Local friend",
      avatarUrl: null,
      bio: null,
      languages: [],
      interests: [],
      status: "ACTIVE",
      isDevelopmentSeed: false,
      acceptedTermsAt: new Date("2026-01-01T00:00:00.000Z"),
      acceptedTermsVersion: "1.0",
      lastSeenAt: new Date(),
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    const row = { id: "friend-request-id", senderId: otherId, receiverId: userId, createdAt: new Date(), sender };
    const prisma = {
      friendRequest: {
        findMany: async ({ where }: { where: { receiverId?: string; senderId?: string } }) => {
          if (where.receiverId === userId) return [row];
          return [];
        },
      },
      userBlock: { count: async () => 0 },
      user: { count: async () => 2 },
    };
    const service = new SocialService(prisma as unknown as PrismaService);
    const result = await service.friends(userId);
    expect(result.incoming).toHaveLength(1);
    expect(result.incoming[0]?.user.id).toBe(otherId);
    expect(result.friends).toHaveLength(0);
  });
});

describe("directional follows preserve friendship records",()=>{
  const first="00000000-0000-4000-8000-000000000001", second="00000000-0000-4000-8000-000000000002";
  function fixture(blocked=false) {
    const rows=new Set<string>();
    const db={user:{findMany:async()=>[{id:first,status:"ACTIVE"},{id:second,status:"ACTIVE"}]},userBlock:{findFirst:async()=>blocked?{id:"blocked"}:null},creatorFollow:{
      findUnique:async({where}:any)=>rows.has(where.followerId_creatorId.followerId+where.followerId_creatorId.creatorId)?{followerId:first}:null,
      upsert:async({create}:any)=>{rows.add(create.followerId+create.creatorId);},
      deleteMany:async({where}:any)=>{rows.delete(where.followerId+where.creatorId);}
    }};
    return {service:new SocialService(db as any),rows};
  }
  it("idempotently follows/unfollows with directional readback",async()=>{
    const {service,rows}=fixture();
    await service.followMember(first,second);await service.followMember(first,second);
    expect(rows.size).toBe(1);expect((await service.followStatus(first,second)).isFollowing).toBe(true);
    expect((await service.followStatus(second,first)).isFollowing).toBe(false);
    await service.unfollowMember(first,second);expect(rows.size).toBe(0);
  });
  it("rejects blocked or self follow without writes",async()=>{
    const {service,rows}=fixture(true);await expect(service.followMember(first,second)).rejects.toThrow();
    await expect(service.followMember(first,first)).rejects.toThrow();expect(rows.size).toBe(0);
  });
});
