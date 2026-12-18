import { BadRequestException } from "@nestjs/common";
import { describe, expect, it } from "@jest/globals";
import { normalizePhone } from "./phone.js";

describe("normalizePhone", () => {
  it("normalizes national US and Indian numbers", () => {
    expect(normalizePhone("+1", "2025550123")).toBe("+12025550123");
    expect(normalizePhone("+91", "9876543210")).toBe("+919876543210");
  });

  it("accepts an E.164 phone number without prepending the selected calling code again", () => {
    expect(normalizePhone("+44", "+442079460018")).toBe("+442079460018");
  });

  it("rejects invalid numbers and calling-code mismatches", () => {
    expect(() => normalizePhone("+1", "+442079460018")).toThrow(BadRequestException);
    expect(() => normalizePhone("+91", "123")).toThrow(BadRequestException);
  });
});
