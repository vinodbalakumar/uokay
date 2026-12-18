import { BadRequestException } from "@nestjs/common";
import { describe, expect, it } from "@jest/globals";
import { MAX_DISCOVERY_OFFSET, MAX_DISCOVERY_PAGE_SIZE, parseDiscoveryFilters, parseDiscoveryLimit, parseDiscoveryOffset } from "./discovery-query.js";

describe("discovery query parsing", () => {
  it("defaults to the supported page size and rejects oversized pages", () => {
    expect(parseDiscoveryLimit()).toBe(MAX_DISCOVERY_PAGE_SIZE);
    expect(parseDiscoveryLimit("25")).toBe(25);
    expect(() => parseDiscoveryLimit("26")).toThrow(BadRequestException);
  });

  it.each(["0", "-1", "2x", "1.5", "9007199254740992"])("rejects invalid limit %s", (raw) => {
    expect(() => parseDiscoveryLimit(raw)).toThrow(BadRequestException);
  });

  it("caps a page at 25 profiles and validates the bounded offset window", () => {
    expect(parseDiscoveryLimit("25")).toBe(MAX_DISCOVERY_PAGE_SIZE);
    expect(() => parseDiscoveryLimit("26")).toThrow(BadRequestException);
    expect(parseDiscoveryOffset()).toBe(0);
    expect(parseDiscoveryOffset(String(MAX_DISCOVERY_OFFSET))).toBe(MAX_DISCOVERY_OFFSET);
    expect(() => parseDiscoveryOffset(String(MAX_DISCOVERY_OFFSET + 1))).toThrow(BadRequestException);
  });

  it.each(["-1", "1.5", "1x", "9007199254740992"])("rejects invalid offset %s", raw => {
    expect(() => parseDiscoveryOffset(raw)).toThrow(BadRequestException);
  });

  it("accepts comma-delimited and repeated values, trims and removes duplicates", () => {
    expect(parseDiscoveryFilters({ languages: " English, Hindi ,English", topics: ["Music", "Travel"] })).toEqual({
      languages: ["English", "Hindi"],
      topics: ["Music", "Travel"],
    });
  });

  it("leaves omitted filters absent", () => {
    expect(parseDiscoveryFilters({})).toEqual({});
  });

  it.each([
    { languages: "" },
    { topics: "Music,,Travel" },
    { languages: "x".repeat(33) },
    { topics: Array.from({ length: 21 }, (_, index) => `topic${index}`).join(",") },
    { languages: "English\nHindi" },
  ])("rejects malformed filters %#", (query) => {
    expect(() => parseDiscoveryFilters(query)).toThrow(BadRequestException);
  });
});
