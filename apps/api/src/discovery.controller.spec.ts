import { BadRequestException } from "@nestjs/common";
import { describe, expect, it, jest } from "@jest/globals";

jest.unstable_mockModule("./user-auth.guard.js", () => ({
  UserAuthGuard: class MockUserAuthGuard {},
}));
const { DiscoveryController } = await import("./discovery.controller.js");

const user = { sub: "viewer" } as never;

describe("DiscoveryController availability fallback", () => {
  it("returns the typed nearby payload in the standard data envelope", async () => {
    const nearby = jest.fn(async (...args: [string, number, number, Record<string, unknown>]) => {
      void args;
      return { status: "READY", matches: [], languageFallback: [] } as const;
    });
    const controller = new DiscoveryController({ nearby } as never);

    await expect(controller.nearby(user, "12", "Telugu", "Music", "3")).resolves.toEqual({
      data: { status: "READY", matches: [], languageFallback: [] },
    });
    expect(nearby).toHaveBeenCalledWith("viewer", 12, 3, { languages: ["Telugu"], topics: ["Music"] });
  });

  it("serves offline profiles only when primary recommendations are empty", async () => {
    const recommended = jest.fn(async () => []);
    const offlineFallback = jest.fn(async () => [{ id: "offline", online: false }]);
    const controller = new DiscoveryController({ recommended, offlineFallback } as never);

    await expect(controller.recommended(user, undefined, "Telugu", "Music", "offline"))
      .resolves.toEqual({ data: [{ id: "offline", online: false }] });
    expect(recommended).toHaveBeenCalledTimes(1);
    expect(offlineFallback).toHaveBeenCalledTimes(1);
  });

  it("does not return offline profiles while primary recommendations are available", async () => {
    const recommended = jest.fn(async () => [{ id: "online" }]);
    const offlineFallback = jest.fn(async () => [{ id: "offline" }]);
    const controller = new DiscoveryController({ recommended, offlineFallback } as never);

    await expect(controller.recommended(user, undefined, undefined, undefined, "offline")).resolves.toEqual({ data: [] });
    expect(offlineFallback).not.toHaveBeenCalled();
  });

  it("rejects unsupported availability values", async () => {
    const controller = new DiscoveryController({ recommended: jest.fn(), offlineFallback: jest.fn() } as never);
    await expect(controller.recommended(user, undefined, undefined, undefined, "online")).rejects.toBeInstanceOf(BadRequestException);
  });

  it("uses a single online-first discovery result by default", async () => {
    const discoverable = jest.fn(async (...args: [string, number, Record<string, unknown>, number]) => { void args; return [{ id: "available" }, { id: "offline", presence: "OFFLINE" }]; });
    const controller = new DiscoveryController({ discoverable } as never);
    await expect(controller.recommended(user)).resolves.toEqual({ data: [{ id: "available" }, { id: "offline", presence: "OFFLINE" }] });
    expect(discoverable).toHaveBeenCalledWith("viewer", 25, {}, 0);
  });

  it("passes bounded page size and offset to online-first discovery", async () => {
    const discoverable = jest.fn(async (...args: [string, number, Record<string, unknown>, number]) => { void args; return [{ id: "page-item" }]; });
    const controller = new DiscoveryController({ discoverable } as never);
    await expect(controller.recommended(user, "15", undefined, undefined, undefined, "30"))
      .resolves.toEqual({ data: [{ id: "page-item" }] });
    expect(discoverable).toHaveBeenCalledWith("viewer", 15, {}, 30);
  });

  it("rejects an offset beyond the bounded discovery window", async () => {
    const controller = new DiscoveryController({ discoverable: jest.fn() } as never);
    await expect(controller.recommended(user, "25", undefined, undefined, undefined, "476"))
      .rejects.toBeInstanceOf(BadRequestException);
  });
});
