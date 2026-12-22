import { describe, expect, it } from "vitest";
import { resolveViteBase } from "./vite-base";

describe("VITE_BASE", () => {
  it("keeps the local root default", () => {
    expect(resolveViteBase(undefined)).toBe("/");
    expect(resolveViteBase(" ")).toBe("/");
  });

  it("accepts a validated absolute site path", () => {
    expect(resolveViteBase("/admin/")).toBe("/admin/");
  });

  it.each(["admin/", "/admin", "//admin/", "https://example.test/", "/../admin/", "/admin/?x=1", "/admin\\"]) (
    "rejects invalid base %s",
    (base) => expect(() => resolveViteBase(base)).toThrow("VITE_BASE must be / or an absolute slash-terminated site path."),
  );
});
