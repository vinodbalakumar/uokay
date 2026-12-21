import { jest } from "@jest/globals";
import { plainToInstance } from "class-transformer";
import { validate } from "class-validator";

jest.unstable_mockModule("@nestjs/jwt", () => ({ JwtService: class {} }));
const { AdminReleaseNotesController, ReleaseNotesController } = await import("./release-notes.controller.js");
const { CreateReleaseNoteDto, PublicReleaseNotesQueryDto, ReleaseNotePublicationDto } = await import("./release-notes.dto.js");

const admin = { sub: "admin-fixture", role: "ADMIN", typ: "admin" } as const;
const sample = {
  platform: "IOS", appVersion: "0.2.0", buildId: "42", releasedAt: "2026-12-20T22:08:31.123-07:00",
  fixes: ["Fixed a sample bug."], improvements: ["Sample improvement."],
} as const;

it("selects only the requested platform's due and published PUBLIC rows", async () => {
  const findMany = jest.fn(async () => []);
  expect(await new ReleaseNotesController({ releaseNote: { findMany } } as never).list({ platform: "ANDROID" })).toEqual({ data: [] });
  expect(findMany).toHaveBeenCalledWith({
    where: {
      platform: "ANDROID", channel: "PUBLIC", releasedAt: { lte: expect.any(Date) }, publishedAt: { lte: expect.any(Date) },
    },
    orderBy: [{ releasedAt: "desc" }, { id: "desc" }],
    take: 20,
    select: { platform: true, appVersion: true, buildId: true, releasedAt: true, fixes: true, improvements: true },
  });
});

it("rejects QA query overrides, wrong platforms and limits above 50", async () => {
  const options = { enableImplicitConversion: true };
  expect(await validate(plainToInstance(PublicReleaseNotesQueryDto, { platform: "ANDROID", limit: "1" }, options))).toEqual([]);
  const bad = plainToInstance(PublicReleaseNotesQueryDto, { platform: "WEB", limit: "51", channel: "PRIVATE_QA" }, options);
  const errors = await validate(bad, { whitelist: true, forbidNonWhitelisted: true });
  expect(errors.map(error => error.property).sort()).toEqual(["channel", "limit", "platform"]);
});

it("requires an explicit timestamp offset and real JSON boolean", async () => {
  const options = { enableImplicitConversion: true };
  expect(await validate(plainToInstance(CreateReleaseNoteDto, sample, options))).toEqual([]);
  const dateOnly = plainToInstance(CreateReleaseNoteDto, { ...sample, releasedAt: "2026-12-20" }, options);
  expect((await validate(dateOnly)).map(error => error.property)).toContain("releasedAt");
  expect(await validate(plainToInstance(ReleaseNotePublicationDto, { published: false }, options))).toEqual([]);
  expect((await validate(plainToInstance(ReleaseNotePublicationDto, { published: "false" }, options))).map(error => error.property)).toContain("published");
});

it("denies moderator/support and performs no writes", async () => {
  const commit = jest.fn();
  const controller = new AdminReleaseNotesController({ $transaction: commit } as never);
  for (const role of ["MODERATOR", "SUPPORT"] as const) {
    await expect(controller.create({ ...admin, role }, { ...sample, fixes: [...sample.fixes], improvements: [...sample.improvements] })).rejects.toMatchObject({ response: { code: "ADMIN_ROLE_FORBIDDEN" } });
    await expect(controller.publication({ ...admin, role }, "id", { published: true })).rejects.toMatchObject({ response: { code: "ADMIN_ROLE_FORBIDDEN" } });
  }
  expect(commit).not.toHaveBeenCalled();
});

it("creates private QA by default with exact release time and same-transaction audit", async () => {
  const create = jest.fn(async () => ({ ...sample, id: "note-fixture", channel: "PRIVATE_QA", releasedAt: new Date(sample.releasedAt), publishedAt: null }));
  const audit = jest.fn();
  const tx = { releaseNote: { create }, adminAuditLog: { create: audit } };
  const controller = new AdminReleaseNotesController({ $transaction: (cb: (tx: unknown) => unknown) => cb(tx) } as never);
  const result = await controller.create(admin, { ...sample, fixes: [...sample.fixes], improvements: [...sample.improvements] });
  expect(JSON.parse(JSON.stringify(result)).data.releasedAt).toBe("2026-12-21T05:08:31.123Z");
  expect(create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ channel: "PRIVATE_QA" }) }));
  expect(audit).toHaveBeenCalledWith({ data: expect.objectContaining({ action: "RELEASE_NOTE_CREATED", targetId: "note-fixture" }) });
});

it("refuses publication for PRIVATE_QA even when explicitly requested by an admin", async () => {
  const change = jest.fn();
  const tx = { releaseNote: { findUnique: async () => ({ channel: "PRIVATE_QA", publishedAt: null }), updateMany: change } };
  const controller = new AdminReleaseNotesController({ $transaction: (cb: (tx: unknown) => unknown) => cb(tx) } as never);
  await expect(controller.publication(admin, "id", { published: true })).rejects.toMatchObject({ response: { code: "RELEASE_NOTE_PRIVATE" } });
  expect(change).not.toHaveBeenCalled();
});

it("publishes and unpublishes explicit public notes, auditing each real transition", async () => {
  let publishedAt: Date | null = null;
  const change = jest.fn(async ({ where, data }: { where: { publishedAt: Date | null }; data: { publishedAt: Date | null } }) => {
    expect(where.publishedAt).toBe(publishedAt);
    publishedAt = data.publishedAt;
    return { count: 1 };
  });
  const audit = jest.fn();
  const tx = { releaseNote: { findUnique: async () => ({ channel: "PUBLIC", publishedAt }), updateMany: change }, adminAuditLog: { create: audit } };
  const controller = new AdminReleaseNotesController({ $transaction: (cb: (tx: unknown) => unknown) => cb(tx) } as never);
  expect((await controller.publication(admin, "id", { published: true })).data.publishedAt).toEqual(expect.any(Date));
  await controller.publication(admin, "id", { published: true });
  expect((await controller.publication(admin, "id", { published: false })).data.publishedAt).toBeNull();
  expect(change).toHaveBeenCalledTimes(2);
  expect(audit).toHaveBeenNthCalledWith(1, { data: expect.objectContaining({ action: "RELEASE_NOTE_PUBLISHED" }) });
  expect(audit).toHaveBeenNthCalledWith(2, { data: expect.objectContaining({ action: "RELEASE_NOTE_UNPUBLISHED" }) });
});
