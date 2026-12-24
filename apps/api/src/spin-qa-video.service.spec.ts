import { afterEach, beforeEach, describe, expect, it, jest } from "@jest/globals";
import { QA_SPIN_VIDEO_BYTES, QA_SPIN_VIDEO_CONTENT_TYPE, QA_SPIN_VIDEO_SHA256 } from "@uokay/contracts";
import { SpinQaVideoService, parseQaSpinVideoRange } from "./spin-qa-video.service.js";
import type { PrismaService } from "./prisma.service.js";

const oldEnv = { node: process.env.NODE_ENV, qa: process.env.QA_SPIN_SIMULATION_ENABLED };
const approvedUser = { phoneE164: "+16786971680", qaTestAccount: true, status: "ACTIVE", acceptedTermsAt: new Date(), acceptedPrivacyAt: new Date() };

describe("private QA Spin video", () => {
  const findUser = jest.fn(async () => approvedUser);
  const findGrant = jest.fn(async (_query: unknown): Promise<{id:string}|null> => null);
  const service = new SpinQaVideoService({ user: { findUnique: findUser }, spinAdGrant: { findFirst: findGrant } } as unknown as PrismaService);

  beforeEach(() => {
    process.env.NODE_ENV = "development";
    process.env.QA_SPIN_SIMULATION_ENABLED = "true";
    findUser.mockClear();
    findGrant.mockClear();
    findGrant.mockResolvedValue(null);
    findUser.mockResolvedValue(approvedUser);
  });
  afterEach(() => {
    if (oldEnv.node === undefined) delete process.env.NODE_ENV; else process.env.NODE_ENV = oldEnv.node;
    if (oldEnv.qa === undefined) delete process.env.QA_SPIN_SIMULATION_ENABLED; else process.env.QA_SPIN_SIMULATION_ENABLED = oldEnv.qa;
  });

  it("fails closed when the existing development QA gate is off", async () => {
    process.env.QA_SPIN_SIMULATION_ENABLED = "false";
    await expect(service.metadata("user-id")).rejects.toMatchObject({ status: 404 });
    expect(findUser).not.toHaveBeenCalled();
  });

  it("fails closed for users outside the explicitly enrolled QA allowlist", async () => {
    findUser.mockResolvedValue({ ...approvedUser, phoneE164: "+16786970000" });
    await expect(service.metadata("user-id")).rejects.toMatchObject({ status: 404 });
  });

  it("fails closed when no single absolute private file is configured", async () => {
    const original = process.env.SPIN_QA_VIDEO_PATH;
    delete process.env.SPIN_QA_VIDEO_PATH;
    await expect(service.metadata("user-id")).rejects.toMatchObject({ status: 404 });
    process.env.SPIN_QA_VIDEO_PATH = original;
  });

  it("denies missing, malformed, expired or cross-owner full-download attempts before reading media", async () => {
    const attemptId = "11111111-1111-4111-8111-111111111111";
    await expect(service.download("user-id", undefined)).rejects.toMatchObject({ status: 404 });
    await expect(service.download("user-id", "../../private")).rejects.toMatchObject({ status: 404 });
    expect(findGrant).not.toHaveBeenCalled();
    await expect(service.download("user-id", attemptId)).rejects.toMatchObject({ status: 404 });
    expect(findGrant).toHaveBeenCalledWith({ where: { id: attemptId, userId: "user-id", idempotencyKey: { startsWith: "qa-video:" },
      adUnit: null, verifiedAt: null, providerEventId: null, expiresAt: { gt: expect.any(Date) } }, select: { id: true } });
    expect(findUser).not.toHaveBeenCalled();
  });

  it("keeps QA allowlist enforcement and disabled gate on the attempt-bound download", async () => {
    const attemptId = "11111111-1111-4111-8111-111111111111";
    process.env.QA_SPIN_SIMULATION_ENABLED = "false";
    await expect(service.download("user-id", attemptId)).rejects.toMatchObject({ status: 404 });
    expect(findGrant).not.toHaveBeenCalled();
    process.env.QA_SPIN_SIMULATION_ENABLED = "true";
    findGrant.mockResolvedValue({ id: attemptId });
    findUser.mockResolvedValue({ ...approvedUser, qaTestAccount: false });
    await expect(service.download("user-id", attemptId)).rejects.toMatchObject({ status: 404 });
    expect(findUser).toHaveBeenCalledTimes(1);
  });

  it("parses single byte ranges and rejects malformed, multipart, and out-of-file ranges", () => {
    expect(parseQaSpinVideoRange(undefined, 100)).toEqual({ start: 0, end: 99 });
    expect(parseQaSpinVideoRange("bytes=4-8", 100)).toEqual({ start: 4, end: 8 });
    expect(parseQaSpinVideoRange("bytes=98-", 100)).toEqual({ start: 98, end: 99 });
    expect(parseQaSpinVideoRange("bytes=-7", 100)).toEqual({ start: 93, end: 99 });
    expect(parseQaSpinVideoRange("bytes=1-2,4-5", 100)).toBeNull();
    expect(parseQaSpinVideoRange("bytes=100-", 100)).toBeNull();
    expect(parseQaSpinVideoRange("bytes=-0", 100)).toBeNull();
  });

  const localVideoTest = process.env.SPIN_QA_VIDEO_PATH ? it : it.skip;
  localVideoTest("serves only the configured file when its exact SHA-256 and byte count match", async () => {
    const metadata = await service.metadata("user-id");
    expect(metadata).toEqual({ sha256: QA_SPIN_VIDEO_SHA256, bytes: QA_SPIN_VIDEO_BYTES, contentType: QA_SPIN_VIDEO_CONTENT_TYPE });
    const range = await service.readRange("user-id", "bytes=0-31");
    expect(range).toMatchObject({ range: { start: 0, end: 31 }, isPartial: true });
    expect(range?.bytes.byteLength).toBe(32);
    expect(range?.etag).toBe(`"${QA_SPIN_VIDEO_SHA256}"`);
  });
});
