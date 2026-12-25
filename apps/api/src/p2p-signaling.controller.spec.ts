import { jest } from "@jest/globals";
import type { PrismaService } from "./prisma.service.js";
import type { UserClaims } from "./current-user.decorator.js";
jest.unstable_mockModule("./user-auth.guard.js", () => ({ UserAuthGuard: class MockUserAuthGuard {} }));
jest.unstable_mockModule("./prisma.service.js", () => ({ PrismaService: class MockPrismaService {} }));
const { P2pSignalingController } = await import("./p2p-signaling.controller.js");
describe("P2P endpoint runtime readiness", () => {
  it("rejects config and signaling before reading any DB or media credentials", async () => {
    const db = { $transaction: jest.fn() };
    const controller = new P2pSignalingController(db as unknown as PrismaService);
    const viewer = { sub:"00000000-0000-4000-8000-000000000001", sid:"session", typ:"user" } satisfies UserClaims;
    const id = "00000000-0000-4000-8000-000000000002";
    await expect(controller.config(viewer,id)).rejects.toMatchObject({status:503});
    await expect(controller.read(viewer,id)).rejects.toMatchObject({status:503});
    await expect(controller.send(viewer,id,{kind:"OFFER",sdp:"private fixture"})).rejects.toMatchObject({status:503});
    expect(db.$transaction).not.toHaveBeenCalled();
  });
});
