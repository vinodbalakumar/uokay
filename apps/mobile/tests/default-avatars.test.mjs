import assert from "node:assert/strict";
import test from "node:test";
import { DEFAULT_AVATAR_KEYS, parseAvatarIllustration, resolveFallbackAvatarKey, temporaryAvatarKey } from "../src/default-avatars.ts";

test("catalog lists each supplied premium female and male portrait exactly once plus a neutral option", () => {
  assert.equal(DEFAULT_AVATAR_KEYS.FEMALE.length, 25);
  assert.equal(new Set(DEFAULT_AVATAR_KEYS.FEMALE).size, 25);
  assert.equal(DEFAULT_AVATAR_KEYS.MALE.length, 25);
  assert.equal(new Set(DEFAULT_AVATAR_KEYS.MALE).size, 25);
  assert.equal(DEFAULT_AVATAR_KEYS.NEUTRAL.length, 5);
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
  assert.equal(parseAvatarIllustration("uokay-avatar:female-26"), null);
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
