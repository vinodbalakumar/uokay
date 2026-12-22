import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { describe, it } from "node:test";

const packageJson = JSON.parse(await readFile(new URL("../package.json", import.meta.url), "utf8"));
const appJson = JSON.parse(await readFile(new URL("../app.json", import.meta.url), "utf8"));

describe("mobile-only consumer boundary", () => {
  it("does not include React Native Web or browser application scripts", () => {
    assert.equal(packageJson.dependencies["react-native-web"], undefined);
    assert.equal(packageJson.dependencies["react-dom"], undefined);
    assert.equal(packageJson.scripts.web, undefined);
    assert.equal(packageJson.scripts.build, undefined);
    assert.equal(appJson.expo.web, undefined);
  });

  it("does not ship web-specific consumer components", async () => {
    const files = await readdir(new URL("../src", import.meta.url));
    assert.equal(files.some((file) => (file.endsWith(".web.tsx") || file.endsWith(".web.ts")) && file !== "installation-identity-platform.web.ts"), false);
  });
});
