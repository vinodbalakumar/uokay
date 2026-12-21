import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { DEFAULT_AVATAR_KEYS, parseAvatarIllustration, resolveFallbackAvatarKey, temporaryAvatarKey } from "../src/default-avatars.ts";

test("keeps all shipped catalog keys and the first fifteen eligible gendered options", () => {
  for (const [category, count] of [["FEMALE", 28], ["MALE", 27], ["NEUTRAL", 6]]) {
    assert.equal(DEFAULT_AVATAR_KEYS[category].length, count);
    assert.equal(new Set(DEFAULT_AVATAR_KEYS[category]).size, count);
  }
  for (const category of ["FEMALE", "MALE"]) {
    assert.deepEqual(
      DEFAULT_AVATAR_KEYS[category].slice(0, 15).map((key) => parseAvatarIllustration(key)?.index),
      Array.from({ length: 15 }, (_, index) => index + 1)
    );
  }
});

test("every persisted catalog key has a nonempty bundled JPEG and raster reference", async () => {
  const assets = await readFile(new URL("../src/avatar-assets.ts", import.meta.url), "utf8");
  for (const [category, keys] of Object.entries(DEFAULT_AVATAR_KEYS)) {
    const folder = category.toLowerCase();
    for (const [offset, key] of keys.entries()) {
      const number = String(offset + 1).padStart(2, "0");
      const asset = "../avatars/" + folder + "/" + folder + "_" + number + ".jpg";
      assert.equal(parseAvatarIllustration(key)?.assetKey, key);
      assert.ok(assets.includes('require("' + asset + '")'), key);
      const jpg = await readFile(new URL(asset, import.meta.url));
      assert.ok(jpg.length > 2 && jpg[0] === 0xff && jpg[1] === 0xd8, key);
    }
  }
});

test("asset keys resolve to stable gender category and variation", () => {
  assert.deepEqual(parseAvatarIllustration("uokay-avatar:female-10"), {
    category: "FEMALE",
    index: 10,
    assetKey: "uokay-avatar:female-10",
  });
  assert.deepEqual(parseAvatarIllustration("UOKAY-AVATAR:MALE-02"), {
    category: "MALE",
    index: 2,
    assetKey: "uokay-avatar:male-02",
  });
  assert.equal(parseAvatarIllustration("uokay-avatar:female-25")?.index, 25);
  assert.equal(parseAvatarIllustration("uokay-avatar:female-26")?.index, 26);
  assert.equal(parseAvatarIllustration("uokay-avatar:female-29"), null);
  assert.equal(parseAvatarIllustration("https://example.invalid/avatar.png"), null);
});

test("missing gender uses a neutral temporary illustration without inferring identity", () => {
  assert.equal(temporaryAvatarKey("FEMALE"), DEFAULT_AVATAR_KEYS.FEMALE[0]);
  assert.equal(temporaryAvatarKey("MALE"), DEFAULT_AVATAR_KEYS.MALE[0]);
  assert.equal(temporaryAvatarKey("OTHER"), DEFAULT_AVATAR_KEYS.NEUTRAL[0]);
  assert.equal(temporaryAvatarKey(null), DEFAULT_AVATAR_KEYS.NEUTRAL[0]);
});

test("failed bundled images advance within their own collection and stop after that collection is exhausted", () => {
  const firstFemale = DEFAULT_AVATAR_KEYS.FEMALE[0];
  const secondFemale = DEFAULT_AVATAR_KEYS.FEMALE[1];
  assert.equal(resolveFallbackAvatarKey(firstFemale, []), firstFemale);
  assert.equal(resolveFallbackAvatarKey(firstFemale, [firstFemale]), secondFemale);
  assert.equal(resolveFallbackAvatarKey(firstFemale, DEFAULT_AVATAR_KEYS.FEMALE), null);
  assert.equal(resolveFallbackAvatarKey(firstFemale, [firstFemale, DEFAULT_AVATAR_KEYS.MALE[0]]), secondFemale);
  assert.equal(resolveFallbackAvatarKey("unknown", []), null);
});
