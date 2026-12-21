import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { ValidationPipe } from "@nestjs/common";
import { JwtModule, JwtService } from "@nestjs/jwt";
import { Test } from "@nestjs/testing";
import request from "supertest";
import { AdminAuthGuard } from "../dist/src/admin-auth.guard.js";
import { ApiExceptionFilter } from "../dist/src/http.js";
import { PrismaService } from "../dist/src/prisma.service.js";
import { AdminReleaseNotesController, ReleaseNotesController } from "../dist/src/release-notes.controller.js";

const isolated = process.env.UOKAY_RELEASE_NOTES_QA_DATABASE_URL;
const url = new URL(isolated ?? "");
if (url.protocol !== "postgresql:" || url.hostname !== "127.0.0.1" || Number(url.port) < 40000 ||
    url.username !== "uokayqa" || !url.password || !/^\/uokay_release_qa_[a-f0-9]{32}$/.test(url.pathname) ||
    process.env.DATABASE_URL !== isolated) {
  throw new Error("Refusing release notes integration outside the isolated QA cluster.");
}
const prisma = new PrismaService();
let app;
try {
  await prisma.$connect();
  assert.deepEqual(await prisma.$queryRaw`SELECT current_database() AS db`, [{ db: url.pathname.slice(1) }]);
  assert.equal(await prisma.releaseNote.count(), 0);
  assert.equal(await prisma.adminAccount.count(), 0);
  const module = await Test.createTestingModule({
    imports: [JwtModule.register({ secret: randomBytes(48).toString("base64url") })],
    controllers: [ReleaseNotesController, AdminReleaseNotesController],
    providers: [AdminAuthGuard, { provide: PrismaService, useValue: prisma }],
  }).compile();
  app = module.createNestApplication({ logger: false });
  app.setGlobalPrefix("api/v1");
  app.useGlobalPipes(new ValidationPipe({
    transform: true, whitelist: true, forbidNonWhitelisted: true,
    transformOptions: { enableImplicitConversion: true },
  }));
  app.useGlobalFilters(new ApiExceptionFilter());
  await app.listen(0, "127.0.0.1");
  const tokens = {};
  const jwt = app.get(JwtService);
  for (const role of ["ADMIN", "MODERATOR", "SUPPORT"]) {
    const account = await prisma.adminAccount.create({ data: {
      email: role.toLowerCase() + "@example.test", displayName: "Synthetic QA " + role, role,
      passwordHash: randomBytes(32).toString("hex"), passwordSalt: randomBytes(16).toString("hex"),
    } });
    tokens[role] = await jwt.signAsync({ sub: account.id, role, typ: "admin" });
  }

  const http = request(await app.getUrl());
  const api = "/api/v1";
  const payload = { platform: "IOS", appVersion: "0.0.1", buildId: "1", releasedAt: "2001-01-01T15:00:42.789-07:00", fixes: ["QA fixture"], improvements: [] };
  const create = entry => http.post(api + "/admin/release-notes").auth(tokens.ADMIN, { type: "bearer" }).send(entry);
  const publish = (id, published) => http.patch(api + "/admin/release-notes/" + id + "/publication")
    .auth(tokens.ADMIN, { type: "bearer" }).send({ published });
  const read = platform => http.get(api + "/release-notes?platform=" + platform);

  await http.post(api + "/admin/release-notes").send(payload).expect(401);
  for (const role of ["SUPPORT", "MODERATOR"]) {
    await http.post(api + "/admin/release-notes").auth(tokens[role], { type: "bearer" }).send(payload).expect(403);
    await http.get(api + "/admin/release-notes").auth(tokens[role], { type: "bearer" }).expect(403);
  }
  console.log("PASS: only an active ADMIN can read/write internal release notes");

  await read("IOS").expect(200, { data: [] });
  const qa = (await create(payload).expect(201)).body.data;
  assert.equal(qa.channel, "PRIVATE_QA");
  await publish(qa.id, true).expect(409);
  await assert.rejects(prisma.releaseNote.update({ where: { id: qa.id }, data: { publishedAt: new Date() } }));
  const draft = (await create({ ...payload, buildId: "2", channel: "PUBLIC" }).expect(201)).body.data;
  const later = (await create({ ...payload, buildId: "3", channel: "PUBLIC", releasedAt: "2100-01-01T00:00:00Z" }).expect(201)).body.data;
  const android = (await create({ ...payload, platform: "ANDROID", channel: "PUBLIC" }).expect(201)).body.data;
  await create(payload).expect(409);
  await read("IOS").expect(200, { data: [] });
  await publish(draft.id, "false").expect(400);
  await publish(draft.id, true).expect(200);
  await publish(later.id, true).expect(200);
  await publish(android.id, true).expect(200);
  await http.get(api + "/release-notes?platform=IOS&channel=PRIVATE_QA").expect(400);
  await read("IOS").expect(200, { data: [
    { platform: "IOS", appVersion: "0.0.1", buildId: "2", releasedAt: "2001-01-01T22:00:42.789Z", fixes: ["QA fixture"], improvements: [] },
  ] });
  assert.deepEqual((await read("ANDROID").expect(200)).body.data.map(row => row.platform), ["ANDROID"]);
  assert.equal((await http.get(api + "/admin/release-notes?channel=PRIVATE_QA").auth(tokens.ADMIN, { type: "bearer" }).expect(200)).body.data.length, 1);
  console.log("PASS: public API only returns due, published, requested-platform notes with exact UTC milliseconds");

  await publish(draft.id, false).expect(200);
  await read("IOS").expect(200, { data: [] });
  assert.equal(await prisma.adminAuditLog.count({ where: { action: { startsWith: "RELEASE_NOTE_" } } }), 8);
  console.log("PASS: unpublish withdraws the public record, and every change is audited");
} finally {
  if (app) await app.close();
  else await prisma.$disconnect();
}
