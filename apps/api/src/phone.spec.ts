import { BadRequestException } from "@nestjs/common";
import { describe, expect, it } from "@jest/globals";
import { isSupportedPhoneVerificationRegion, normalizePhone } from "./phone.js";

describe("normalizePhone", () => {
  it("normalizes national US and Indian numbers", () => {
    expect(normalizePhone("+1", "2025550123")).toBe("+12025550123");
    expect(normalizePhone("+91", "9876543210")).toBe("+919876543210");
  });

  it("rejects Canada and other non-US NANP destinations even though they use +1", () => {
    expect(() => normalizePhone("+1", "+14165550123")).toThrow(BadRequestException);
    expect(() => normalizePhone("+1", "+17875550123")).toThrow(BadRequestException);
  });

  it("rejects invalid numbers and calling-code mismatches", () => {
    expect(() => normalizePhone("+1", "+442079460018")).toThrow(BadRequestException);
    expect(() => normalizePhone("+91", "123")).toThrow(BadRequestException);
    expect(isSupportedPhoneVerificationRegion("US")).toBe(true);
    expect(isSupportedPhoneVerificationRegion("IN")).toBe(true);
    expect(isSupportedPhoneVerificationRegion("CA")).toBe(false);
    expect(isSupportedPhoneVerificationRegion("PR")).toBe(false);
    expect(isSupportedPhoneVerificationRegion("GB")).toBe(false);
  });
});
