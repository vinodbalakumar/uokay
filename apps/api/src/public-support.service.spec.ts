import { HttpException } from "@nestjs/common";
import { jest } from "@jest/globals";
import { PublicSupportService } from "./public-support.service.js";
import { PrismaService } from "./prisma.service.js";

describe("PublicSupportService", () => {
  const contactCount = jest.fn(async (_args: unknown) => { void _args; return 0; });
  const deletionCount = jest.fn(async (_args: unknown) => { void _args; return 0; });
  const contactCreate = jest.fn(async (_args: { data: Record<string, unknown> }) => { void _args; return { id: "contact-id", createdAt: new Date("2026-12-13T12:00:00.000Z") }; });
  const deletionCreate = jest.fn(async (_args: { data: Record<string, unknown> }) => { void _args; return { id: "deletion-id", createdAt: new Date("2026-12-13T12:00:00.000Z") }; });
  const tx = {
    contactInquiry: { count: contactCount, create: contactCreate },
    accountDeletionRequest: { count: deletionCount, create: deletionCreate },
  };
  const prisma = { $transaction: jest.fn(async (work: (transaction: typeof tx) => unknown) => work(tx)) };
  const service = new PublicSupportService(prisma as unknown as PrismaService);

  beforeEach(() => {
    jest.clearAllMocks();
    contactCount.mockResolvedValue(0);
    deletionCount.mockResolvedValue(0);
  });

  it("normalizes contact email and stores only a hashed network address", async () => {
    await service.createContact({ name: "Taylor", email: "  TAYLOR@EXAMPLE.COM ", subject: "Support", message: "Please help me with this." }, "192.0.2.7");
    const data = contactCreate.mock.calls[0]?.[0]?.data as Record<string, unknown>;
    expect(data.email).toBe("taylor@example.com");
    expect(data.ipHash).toMatch(/^[a-f0-9]{64}$/);
    expect(data.ipHash).not.toBe("192.0.2.7");
  });

  it("rate-limits the combined public intake before storing a new request", async () => {
    contactCount.mockResolvedValue(4);
    deletionCount.mockResolvedValue(1);
    await expect(service.createContact({ name: "Taylor", email: "taylor@example.com", subject: "Support", message: "Please help me with this." }, "192.0.2.7"))
      .rejects.toBeInstanceOf(HttpException);
    expect(contactCreate).not.toHaveBeenCalled();
  });

  it("stores deletion intent without executing account deletion", async () => {
    const result = await service.createDeletionRequest({ name: "Taylor", email: "TAYLOR@EXAMPLE.COM", accountPhoneE164: "+14155550100", message: "Please close my account." }, "192.0.2.8");
    const data = deletionCreate.mock.calls[0]?.[0]?.data as Record<string, unknown>;
    expect(result.received).toBe(true);
    expect(data.email).toBe("taylor@example.com");
    expect(data.status).toBeUndefined();
    expect(data.accountPhoneE164).toBe("+14155550100");
  });
});
