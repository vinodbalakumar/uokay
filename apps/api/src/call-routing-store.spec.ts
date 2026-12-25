import { readCallRouting, writeCallRouting } from "./call-routing-store.js";
import type { PrismaService } from "./prisma.service.js";
import type { PublicSupportService } from "./public-support.service.js";
import type { AdminPasswordService } from "./admin-password.service.js";
import type { Prisma } from "@prisma/client";
import type { AdminClaims } from "./admin-auth.guard.js";
import { jest } from "@jest/globals";
jest.unstable_mockModule("./admin-auth.guard.js", () => ({ AdminAuthGuard: class MockAdminAuthGuard {} }));
jest.unstable_mockModule("./admin-auth.service.js", () => ({ AdminAuthService: class MockAdminAuthService {} }));
jest.unstable_mockModule("./prisma.service.js", () => ({ PrismaService: class MockPrismaService {} }));
const { AdminController } = await import("./admin.controller.js");
const admin: AdminClaims = { sub:"00000000-0000-4000-8000-000000000001", typ:"admin", role:"ADMIN" };
function fixture(route: string) {
  let current = route;
  const audit = jest.fn(async () => ({}));
  const query = jest.fn(async () => [{route:current}]);
  const write = jest.fn(async (_strings: TemplateStringsArray, newRoute: string) => { current = newRoute; return 1; });
  const db = { $queryRaw:query, $executeRaw:write, adminAuditLog:{create:audit} };
  const controller = new AdminController({
    ...db, $transaction: async (callback:(tx:typeof db)=>Promise<unknown>) => callback(db),
  } as unknown as PrismaService, {} as PublicSupportService, {} as AdminPasswordService);
  return { db, controller, query, write, audit, current:()=>current };
}
describe("persisted call routing API", () => {
  it("audits attempted P2P activation but does not update preference while unready", async () => {
    const f = fixture("LIVEKIT");
    await expect(f.controller.selectCallRouting(admin,{route:"P2P"})).rejects.toMatchObject({status:409});
    expect(f.write).not.toHaveBeenCalled();
    expect(f.audit).toHaveBeenCalledTimes(1);
    expect(f.current()).toBe("LIVEKIT");
    expect((await f.controller.callRouting(admin)).data).toMatchObject({selectedRoute:"LIVEKIT",p2pReady:false,groupRoute:"LIVEKIT"});
  });
  it("permits audited rollback from persisted P2P even while unready", async () => {
    const f = fixture("P2P");
    expect((await f.controller.selectCallRouting(admin,{route:"LIVEKIT"})).data.changed).toBe(true);
    expect(f.current()).toBe("LIVEKIT");
    expect(f.write).toHaveBeenCalledTimes(1);
    expect(f.audit).toHaveBeenCalledTimes(1);
  });
  it("rejects non-admin and malformed inputs without read or mutation", async () => {
    const f = fixture("LIVEKIT");
    await expect(f.controller.selectCallRouting({...admin,role:"SUPPORT"},{route:"P2P"})).rejects.toMatchObject({status:403});
    await expect(f.controller.selectCallRouting(admin,{route:"invalid"})).rejects.toMatchObject({status:400});
    expect(f.query).not.toHaveBeenCalled(); expect(f.write).not.toHaveBeenCalled(); expect(f.audit).not.toHaveBeenCalled();
  });
  it("fails closed on corrupt policy or missing row", async () => {
    const db={ $queryRaw:async()=>[{route:"INVALID"}], $executeRaw:async()=>0 } as unknown as Prisma.TransactionClient;
    await expect(readCallRouting(db)).rejects.toThrow("unavailable");
    await expect(writeCallRouting(db,"LIVEKIT")).rejects.toThrow("unavailable");
  });
});

describe("QA call recording readiness API", () => {
  it("reports hard-disabled status, without touching database or provider", async () => {
    const f = fixture("LIVEKIT");
    expect((await f.controller.callRecording(admin)).data).toMatchObject({
      enabled: false, ready: false, canEnable: false, playbackAvailable: false,
      mediaScope: "AUDIO_ONLY", scope: "EXPLICIT_QA_PAIR_ONLY",
    });
    await expect(f.controller.callRecording({...admin, role:"SUPPORT"})).rejects.toMatchObject({ status: 403 });
    await expect(f.controller.callRecording({...admin, role:"MODERATOR"})).rejects.toMatchObject({ status: 403 });
    expect(f.query).not.toHaveBeenCalled();
    expect(f.write).not.toHaveBeenCalled();
    expect(f.audit).not.toHaveBeenCalled();
  });
});
