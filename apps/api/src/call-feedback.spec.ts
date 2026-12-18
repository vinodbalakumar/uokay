import { jest } from "@jest/globals";
import { ConflictException, ForbiddenException, NotFoundException } from "@nestjs/common";
import type { CallFeedbackTag } from "@uokay/contracts";
import { CallsService } from "./calls.service.js";
import type { PrismaService } from "./prisma.service.js";

const callerId = "d5192b92-d6d8-4f1b-a693-1fc13bb8b5a7";
const peerId = "9bcba31e-4882-4750-8fe0-75dd335c9247";
const callId = "5f68fdf2-c0c0-4897-8beb-7817126e0108";
const input: { rating: number; tags: CallFeedbackTag[]; privateComment?: string } = { rating: 5, tags: ["GREAT_CONVERSATION", "AUDIO_ISSUES"], privateComment: "Helpful conversation" };

function setup(options: { status?: string; initiatorId?: string; receiverId?: string | null; existing?: Record<string, unknown> | null; missing?: boolean } = {}) {
  const call = {
    initiatorId: options.initiatorId ?? callerId,
    receiverId: options.receiverId === undefined ? peerId : options.receiverId,
    status: options.status ?? "ENDED",
  };
  let existing = options.existing ?? null;
  const created: Record<string, unknown>[] = [];
  const calls = { callReads: 0, feedbackReads: 0 };
  const prisma = {
    callSession: {
      findUnique: jest.fn(async () => { calls.callReads++; return options.missing ? null : call; }),
    },
    callFeedback: {
      findUnique: jest.fn(async () => { calls.feedbackReads++; return existing; }),
      create: jest.fn(async (args: { data: Record<string, unknown> }) => {
        const row = {
          id: "77c3db90-6dc1-4ef9-9ead-5a6765a8eed8",
          callSessionId: callId,
          authorId: callerId,
          recipientId: peerId,
          rating: args.data.rating,
          tags: args.data.tags,
          privateComment: args.data.privateComment,
          createdAt: new Date("2026-12-16T12:00:00.000Z"),
        };
        created.push(row);
        existing = row;
        return row;
      }),
    },
  };
  return { service: new CallsService(prisma as unknown as PrismaService), prisma, calls, created };
}

describe("CallsService feedback", () => {
  it("stores only fixed tags and derives the recipient from the other call participant", async () => {
    const { service, created } = setup();

    await expect(service.submitFeedback(callerId, callId, input)).resolves.toMatchObject({
      callId,
      rating: 5,
      tags: ["AUDIO_ISSUES", "GREAT_CONVERSATION"],
      privateComment: "Helpful conversation",
      createdAt: "2026-12-16T12:00:00.000Z",
    });
    expect(created).toHaveLength(1);
    expect(created[0]).toMatchObject({ callSessionId: callId, authorId: callerId, recipientId: peerId, rating: 5 });
  });

  it("returns the original response for an identical repeat without creating another row", async () => {
    const existing = {
      id: "77c3db90-6dc1-4ef9-9ead-5a6765a8eed8", callSessionId: callId,
      authorId: callerId, recipientId: peerId, rating: 5,
      tags: ["AUDIO_ISSUES", "GREAT_CONVERSATION"], privateComment: "Helpful conversation", createdAt: new Date("2026-12-16T12:00:00.000Z"),
    };
    const { service, prisma } = setup({ existing });

    await expect(service.submitFeedback(callerId, callId, input)).resolves.toMatchObject({ id: existing.id });
    expect(prisma.callFeedback.create).not.toHaveBeenCalled();
  });

  it("rejects a changed repeat so the caller cannot replace submitted feedback", async () => {
    const existing = {
      id: "77c3db90-6dc1-4ef9-9ead-5a6765a8eed8", callSessionId: callId,
      authorId: callerId, recipientId: peerId, rating: 5, tags: [], privateComment: null, createdAt: new Date(),
    };
    const { service, prisma } = setup({ existing });

    await expect(service.submitFeedback(callerId, callId, { rating: 4 })).rejects.toBeInstanceOf(ConflictException);
    expect(prisma.callFeedback.create).not.toHaveBeenCalled();
  });

  it("treats the private note as immutable feedback after submission", async () => {
    const existing = {
      id: "77c3db90-6dc1-4ef9-9ead-5a6765a8eed8", callSessionId: callId,
      authorId: callerId, recipientId: peerId, rating: 5,
      tags: ["AUDIO_ISSUES", "GREAT_CONVERSATION"], privateComment: "Original note", createdAt: new Date(),
    };
    const { service, prisma } = setup({ existing });
    await expect(service.submitFeedback(callerId, callId, { ...input, privateComment: "Changed note" }))
      .rejects.toBeInstanceOf(ConflictException);
    expect(prisma.callFeedback.create).not.toHaveBeenCalled();
  });

  it("rejects a nonparticipant, missing call, or nonterminal call", async () => {
    const outsider = setup();
    await expect(outsider.service.submitFeedback("a3d95b79-b426-4f46-a146-73ce32719493", callId, input))
      .rejects.toBeInstanceOf(ForbiddenException);

    const active = setup({ status: "ACTIVE" });
    await expect(active.service.submitFeedback(callerId, callId, input)).rejects.toBeInstanceOf(ConflictException);

    const missing = setup({ missing: true });
    await expect(missing.service.submitFeedback(callerId, callId, input)).rejects.toBeInstanceOf(NotFoundException);
  });

  it("does not allow rating a queued request that ended without another participant", async () => {
    const { service, prisma } = setup({ status: "CANCELLED", receiverId: null });

    await expect(service.submitFeedback(callerId, callId, input)).rejects.toBeInstanceOf(ConflictException);
    expect(prisma.callFeedback.create).not.toHaveBeenCalled();
  });

  it("returns existing feedback status after restart only for a terminal participant call", async () => {
    const existing = {
      id: "77c3db90-6dc1-4ef9-9ead-5a6765a8eed8", callSessionId: callId,
      authorId: callerId, recipientId: peerId, rating: 4, tags: ["CALL_DROPPED"], privateComment: "Network dropped", createdAt: new Date("2026-12-16T12:00:00.000Z"),
    };
    const { service } = setup({ existing });

    await expect(service.getFeedback(callerId, callId)).resolves.toMatchObject({ callId, rating: 4, tags: ["CALL_DROPPED"], privateComment: "Network dropped" });
  });
});
