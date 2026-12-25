import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const app = JSON.parse(readFileSync(new URL("../app.json", import.meta.url), "utf8")).expo;
const asset = path => readFileSync(new URL("../" + path.replace(/^\.\//, ""), import.meta.url));

test("normal iOS and Android launcher artwork comes from one shared approved icon", () => {
  assert.equal(app.icon, "./assets/icon.png");
  assert.equal(app.android.adaptiveIcon.foregroundImage, app.icon);
  assert.deepEqual(asset(app.android.adaptiveIcon.foregroundImage), asset(app.icon));
  assert.equal(app.android.adaptiveIcon.backgroundColor, "#F5D5E2");
  assert.equal(app.android.adaptiveIcon.backgroundImage, "./assets/android-icon-background.png");
  const bytes = asset(app.icon);
  assert.equal(bytes.toString("ascii", 12, 16), "IHDR");
  assert.equal(bytes.readUInt32BE(16), 1024);
  assert.equal(bytes.readUInt32BE(20), 1024);
});

test("Android monochrome remains a separate OS-themed mask, not the normal launcher icon", () => {
  const mono = app.android.adaptiveIcon.monochromeImage;
  assert.equal(mono, "./assets/android-icon-monochrome.png");
  assert.notEqual(mono, app.icon);
  assert.notDeepEqual(asset(mono), asset(app.icon));
});