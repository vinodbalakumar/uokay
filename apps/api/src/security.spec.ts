import { hashPassword, verifyPassword, maskPhone } from "./security.js";

describe("local credential security primitives", () => {
  it("stores a salted password hash and verifies only the matching password", async () => {
    const stored = await hashPassword("correct horse battery staple");
    expect(stored.hash).not.toContain("correct horse");
    expect(stored.salt).not.toBe("");
    await expect(verifyPassword("correct horse battery staple", stored.hash, stored.salt)).resolves.toBe(true);
    await expect(verifyPassword("incorrect", stored.hash, stored.salt)).resolves.toBe(false);
  });

  it("masks every phone digit except the final two", () => {
    expect(maskPhone("+919876543210")).toBe("+91••••••••10");
  });
});
