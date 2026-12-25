import { describe, expect, it, jest } from "@jest/globals";
import { BadRequestException, ConflictException, HttpException } from "@nestjs/common";
import { configuration } from "./config.js";
import { AdminPasswordService } from "./admin-password.service.js";
import { hashPassword, verifyPassword } from "./security.js";
import type { PrismaService } from "./prisma.service.js";

async function fixture() {
  const stored = await hashPassword("synthetic-old-admin-password");
  const account = { id: "synthetic-admin-1", passwordHash: stored.hash, passwordSalt: stored.salt };
  let updateAllowed = true;
  const tx = {
    adminAccount: {
      updateMany: jest.fn(async (args: unknown) => {
        if (!updateAllowed) return { count: 0 };
        account.passwordHash = "synthetic-placeholder-hash";
        account.passwordSalt = "synthetic-placeholder-salt";
        updateAllowed = false;
        return { count: 1 };
      }),
    },
    adminAuditLog: { create: jest.fn(async (_args: unknown) => undefined) },
  };
  const prisma = {
    adminAccount: { findFirst: jest.fn(async (_args: unknown) => ({ ...account, ...stored })) },
    $transaction: jest.fn(async (work: (client: typeof tx) => Promise<unknown>) => work(tx)),
  };
  return { service: new AdminPasswordService(prisma as unknown as PrismaService), prisma, tx, account, setUpdateAllowed: (value: boolean) => { updateAllowed = value; } };
}

describe("administrator self-service password change", () => {
  it("verifies current credentials, atomically compare-updates only the actor, and audits no secret", async () => {
    const { service, prisma, tx } = await fixture();
    const result = await service.changePassword("synthetic-admin-1", "synthetic-old-admin-password", "synthetic-new-admin-password-long", "synthetic-new-admin-password-long");

    expect(result).toEqual({ changed: true, reauthenticate: true });
    expect(prisma.adminAccount.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { id: "synthetic-admin-1", isActive: true } }));
    const update = tx.adminAccount.updateMany.mock.calls[0]?.[0] as { where: Record<string, unknown>; data: Record<string, unknown> };
    expect(update.where).toMatchObject({ id: "synthetic-admin-1", isActive: true });
    expect(update.where.passwordHash).toBeDefined();
    expect(update.data.passwordHash).not.toBe("synthetic-new-admin-password-long");
    const audit = tx.adminAuditLog.create.mock.calls[0]?.[0] as { data: Record<string, unknown> };
    expect(audit.data).toMatchObject({ adminId: "synthetic-admin-1", action: "ADMIN_PASSWORD_CHANGED", targetType: "AdminAccount", targetId: "synthetic-admin-1", metadata: { method: "self_service" } });
    expect(JSON.stringify(audit)).not.toContain("synthetic-old-admin-password");
    expect(JSON.stringify(audit)).not.toContain("synthetic-new-admin-password-long");
  });

  it("rejects mismatched, too-short, and unchanged passwords before writing", async () => {
    const { service, prisma } = await fixture();
    await expect(service.changePassword("synthetic-admin-1", "synthetic-old-admin-password", "short", "short"))
      .rejects.toBeInstanceOf(BadRequestException);
    await expect(service.changePassword("synthetic-admin-1", "synthetic-old-admin-password", "synthetic-new-password-long", "different-confirmation-value"))
      .rejects.toBeInstanceOf(BadRequestException);
    await expect(service.changePassword("synthetic-admin-1", "synthetic-old-admin-password", "synthetic-old-admin-password", "synthetic-old-admin-password"))
      .rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it("rate-limits repeated incorrect current-password attempts", async () => {
    const { service, tx } = await fixture();
    for (let index = 0; index < 5; index += 1) {
      await expect(service.changePassword("synthetic-admin-1", "wrong synthetic current password", "synthetic-new-admin-password-long", "synthetic-new-admin-password-long"))
        .rejects.toBeInstanceOf(BadRequestException);
    }
    await expect(service.changePassword("synthetic-admin-1", "wrong synthetic current password", "synthetic-new-admin-password-long", "synthetic-new-admin-password-long"))
      .rejects.toMatchObject({ status: 429 });
    expect(tx.adminAccount.updateMany).not.toHaveBeenCalled();
  });

  it("applies the per-admin attempt limit before async password verification under concurrent requests", async () => {
    const { service } = await fixture();
    const results = await Promise.allSettled(Array.from({ length: 10 }, () =>
      service.changePassword("synthetic-admin-1", "wrong synthetic current password", "synthetic-new-admin-password-long", "synthetic-new-admin-password-long")));
    expect(results.filter((result) => result.status === "rejected" && result.reason instanceof HttpException && result.reason.getStatus() === 429)).toHaveLength(5);
    expect(results.filter((result) => result.status === "rejected" && (result.reason as { response?: { code?: string } }).response?.code === "ADMIN_CURRENT_PASSWORD_INVALID")).toHaveLength(5);
  });

  it("rejects a stale compare-and-update race without writing an audit event", async () => {
    const { service, tx, setUpdateAllowed } = await fixture();
    setUpdateAllowed(false);
    await expect(service.changePassword("synthetic-admin-1", "synthetic-old-admin-password", "synthetic-new-admin-password-long", "synthetic-new-admin-password-long"))
      .rejects.toBeInstanceOf(ConflictException);
    expect(tx.adminAuditLog.create).not.toHaveBeenCalled();
  });

  it("uses the existing password verifier for the newly stored password hash", async () => {
    const stored = await hashPassword("synthetic-password-for-verifier");
    await expect(verifyPassword("synthetic-password-for-verifier", stored.hash, stored.salt)).resolves.toBe(true);
  });
});

describe("Owner-gated administrator creation",()=>{
  const body={email:"team@example.test",displayName:"Synthetic Support",role:"SUPPORT" as const,currentPassword:"owner-current-passphrase-test",newPassword:"new-admin-passphrase-test",confirmPassword:"new-admin-passphrase-test"};
  it("fails closed if no designated owner is configured",async()=>{
    const old=configuration.adminEmail;
    try{
      configuration.adminEmail=undefined;
      const tx=jest.fn();
      const svc=new AdminPasswordService({$transaction:tx} as unknown as PrismaService);
      await expect(svc.createAdminAccount("actor",body)).rejects.toMatchObject({status:403});
      expect(tx).not.toHaveBeenCalled();
    }finally{configuration.adminEmail=old;}
  });
  it("requires matching active owner identity and hashes a distinct password with transactional audit",async()=>{
    const old=configuration.adminEmail;
    try{
      configuration.adminEmail="owner@example.test";
      const secret=await hashPassword(body.currentPassword);
      const tx={adminAccount:{findFirst:jest.fn(async()=>({id:"owner"})),create:jest.fn(async(_args:unknown)=>({id:"new",email:body.email,displayName:body.displayName,role:body.role}))},adminAuditLog:{create:jest.fn(async(_args:unknown)=>undefined)}};
      const findFirst=jest.fn(async(_args:unknown)=>({id:"owner",passwordHash:secret.hash,passwordSalt:secret.salt}));
      const svc=new AdminPasswordService({adminAccount:{findFirst},$transaction:async(work:(t:typeof tx)=>Promise<unknown>)=>work(tx)} as unknown as PrismaService);
      await expect(svc.createAdminAccount("owner",body)).resolves.toEqual({id:"new",email:body.email,displayName:body.displayName,role:body.role});
      expect(findFirst).toHaveBeenCalledWith(expect.objectContaining({where:{id:"owner",email:configuration.adminEmail,role:"ADMIN",isActive:true}}));
      const created=tx.adminAccount.create.mock.calls[0]?.[0] as {data:{passwordHash:string;passwordSalt:string}};
      expect(await verifyPassword(body.newPassword,created.data.passwordHash,created.data.passwordSalt)).toBe(true);
      expect(JSON.stringify(tx.adminAuditLog.create.mock.calls)).not.toContain(body.currentPassword);
      expect(JSON.stringify(tx.adminAuditLog.create.mock.calls)).not.toContain(body.newPassword);
    }finally{configuration.adminEmail=old;}
  });
});
