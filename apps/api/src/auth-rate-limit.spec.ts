import { describe, expect, it } from "@jest/globals";
import { LocalOtpRateLimiter } from "./auth-rate-limit.js";

describe("LocalOtpRateLimiter", () => {
  it("limits repeated requests for a phone and permits another request after cooldown", () => {
    const limiter = new LocalOtpRateLimiter();
    expect(limiter.consume("+14155552671", "network-a", 0)).toBeNull();
    expect(limiter.consume("+14155552671", "network-a", 10_000)).toBe("phone");
    expect(limiter.consume("+14155552671", "network-a", 31_000)).toBeNull();
  });

  it("limits request volume across different phone numbers on one network", () => {
    const limiter = new LocalOtpRateLimiter();
    for (let index = 0; index < 20; index += 1) {
      expect(limiter.consume(`+1415555${String(index).padStart(4, "0")}`, "network-a", index * 31_000)).toBeNull();
    }
    expect(limiter.consume("+14155559999", "network-a", 20 * 31_000)).toBe("network");
    expect(limiter.consume("+14155559999", "network-b", 20 * 31_000)).toBeNull();
  });

  it("expires phone and network counters outside the rolling window", () => {
    const limiter = new LocalOtpRateLimiter();
    expect(limiter.consume("+14155552671", "network-a", 0)).toBeNull();
    expect(limiter.consume("+14155552671", "network-a", 15 * 60 * 1000)).toBeNull();
  });
});
