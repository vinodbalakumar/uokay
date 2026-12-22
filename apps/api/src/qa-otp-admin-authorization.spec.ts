import { canIssueQaOtpCodes, getQaOtpAdminTarget, isQaOtpAdminTargetSuffix, QA_OTP_ADMIN_TARGETS, QA_OTP_ADMIN_TARGET_SUFFIXES } from "./qa-otp-admin-authorization.js";
import { jest } from "@jest/globals";
import { GUARDS_METADATA, HEADERS_METADATA } from "@nestjs/common/constants";
import { UnauthorizedException } from "@nestjs/common";

jest.unstable_mockModule("@nestjs/jwt", () => ({ JwtService: class {} }));
const { AdminAuthGuard } = await import("./admin-auth.guard.js");
const { QaOtpAdminController } = await import("./qa-otp-admin.controller.js");

describe("QA OTP portal authorization", () => {
  it("fails closed without the configured owner, in non-development, and for ordinary roles", () => {
    expect(canIssueQaOtpCodes("owner", "ADMIN", null, "development")).toBe(false);
    expect(canIssueQaOtpCodes("owner", "ADMIN", "owner", "production")).toBe(false);
    expect(canIssueQaOtpCodes("moderator", "MODERATOR", "moderator", "development")).toBe(false);
    expect(canIssueQaOtpCodes("support", "SUPPORT", "support", "development")).toBe(false);
  });

  it("allows only the exact configured active development owner", () => {
    expect(canIssueQaOtpCodes("owner", "ADMIN", "owner", "development")).toBe(true);
    expect(canIssueQaOtpCodes("other", "ADMIN", "owner", "development")).toBe(false);
  });

  it("maps only the ten exact approved E.164 targets and rejects suffix collisions", () => {
    expect(QA_OTP_ADMIN_TARGETS).toEqual(Array.from({ length: 10 }, (_, i) => ({
      suffix: String(1680 + i), phoneE164: `+167869716${80 + i}`,
    })));
    expect(QA_OTP_ADMIN_TARGET_SUFFIXES).toEqual(Array.from({ length: 10 }, (_, i) => String(1680 + i)));
    for (const suffix of QA_OTP_ADMIN_TARGET_SUFFIXES) expect(isQaOtpAdminTargetSuffix(suffix)).toBe(true);
    expect(isQaOtpAdminTargetSuffix("1679")).toBe(false);
    expect(isQaOtpAdminTargetSuffix("+14155551680")).toBe(false);
    expect(getQaOtpAdminTarget("1680")?.phoneE164).toBe("+16786971680");
    expect(getQaOtpAdminTarget("1689")?.phoneE164).toBe("+16786971689");
  });

  it("keeps the portal endpoints behind the existing bearer admin guard and marks responses non-cacheable", () => {
    const prototype = QaOtpAdminController.prototype;
    expect(Reflect.getMetadata(GUARDS_METADATA, QaOtpAdminController)).toContain(AdminAuthGuard);
    for (const method of [prototype.targets, prototype.issue]) {
      expect(Reflect.getMetadata(HEADERS_METADATA, method)).toEqual(expect.arrayContaining([
        { name: "Cache-Control", value: "no-store, no-cache, max-age=0, must-revalidate" },
        { name: "Pragma", value: "no-cache" },
        { name: "Expires", value: "0" },
      ]));
    }
  });

  it("rejects a request without a bearer token using the existing admin guard", async () => {
    const guard = new AdminAuthGuard({} as never, {} as never);
    const context = { switchToHttp: () => ({ getRequest: () => ({ headers: {} }) }) } as never;
    await expect(guard.canActivate(context)).rejects.toBeInstanceOf(UnauthorizedException);
  });
});
