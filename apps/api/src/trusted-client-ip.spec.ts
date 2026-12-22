import { describe, expect, it } from "@jest/globals";
import { isPublicIp, trustedClientIp } from "./trusted-client-ip.js";

describe("trusted client IP resolution", () => {
  it("ignores forwarded headers from an untrusted direct peer", () => {
    expect(trustedClientIp({ remoteAddress: "203.0.113.12", forwardedFor: "8.8.8.8" })).toBe("203.0.113.12");
  });

  it("walks a configured proxy chain from the socket inward", () => {
    expect(trustedClientIp({
      remoteAddress: "10.0.0.2",
      forwardedFor: "198.51.100.20, 10.0.0.3",
      trustedProxyCidrs: ["10.0.0.0/24"],
    })).toBe("198.51.100.20");
  });

  it("does not accept an attacker supplied left-most address beyond an untrusted hop", () => {
    expect(trustedClientIp({
      remoteAddress: "10.0.0.2",
      forwardedFor: "8.8.8.8, 203.0.113.70",
      trustedProxyCidrs: ["10.0.0.0/24"],
    })).toBe("203.0.113.70");
  });

  it("rejects malformed forwarding chains instead of guessing", () => {
    expect(trustedClientIp({
      remoteAddress: "10.0.0.2",
      forwardedFor: "8.8.8.8, garbage",
      trustedProxyCidrs: ["10.0.0.0/24"],
    })).toBeNull();
  });

  it("supports bracketed IPv6 with ports and IPv6 proxy CIDRs", () => {
    expect(trustedClientIp({
      remoteAddress: "[2001:db8::2]:443",
      forwardedFor: "[2001:4860:4860::8888]:53644",
      trustedProxyCidrs: ["2001:db8::/32"],
    })).toBe("2001:4860:4860:0:0:0:0:8888");
  });

  it("does not use a trusted proxy itself when no untrusted client boundary exists", () => {
    expect(trustedClientIp({ remoteAddress: "10.0.0.2", trustedProxyCidrs: ["10.0.0.0/24"] })).toBeNull();
    expect(trustedClientIp({ remoteAddress: "10.0.0.2", forwardedFor: "10.0.0.3", trustedProxyCidrs: ["10.0.0.0/24"] })).toBeNull();
  });

  it("ignores broad or malformed trusted CIDRs and normalizes hex-mapped IPv4", () => {
    for (const cidr of ["0.0.0.0/0", "192.168.0.1/", "192.168.0.1/0x20"]) {
      expect(trustedClientIp({ remoteAddress: "192.168.0.1", forwardedFor: "8.8.8.8", trustedProxyCidrs: [cidr] })).toBe("192.168.0.1");
    }
    expect(trustedClientIp({remoteAddress: "2001:db8::2", forwardedFor: "1.1.1.1", trustedProxyCidrs: ["::/0"]})).toBe("2001:db8:0:0:0:0:0:2");
    expect(trustedClientIp({ remoteAddress: "::ffff:c0a8:1", forwardedFor: "::ffff:808:808", trustedProxyCidrs: ["192.168.0.1/32"] })).toBe("8.8.8.8");
    expect(isPublicIp("::ffff:7f00:1")).toBe(false);
    expect(isPublicIp("::ffff:808:808")).toBe(true);
    expect(isPublicIp("::8.8.8.8")).toBe(false);
    expect(isPublicIp("2001:db8::192.0.2.1")).toBe(false);
    expect(isPublicIp("3fff::1")).toBe(false);
  });

  it("blocks private, loopback, link-local, multicast and reserved ranges from lookup", () => {
    for (const ip of ["127.0.0.1", "10.1.2.3", "172.16.2.1", "192.168.1.2", "169.254.1.1", "224.0.0.1", "::1", "fc00::1", "fe80::1", "ff02::1", "2001:db8::1"]) {
      expect(isPublicIp(ip)).toBe(false);
    }
    expect(isPublicIp("8.8.8.8")).toBe(true);
    expect(isPublicIp("2001:4860:4860::8888")).toBe(true);
    expect(isPublicIp("not-an-ip")).toBe(false);
  });
});
