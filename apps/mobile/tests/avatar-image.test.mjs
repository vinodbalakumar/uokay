import assert from "node:assert/strict";
import test from "node:test";
import { chooseAvatarImageSource, getAvatarInitials, resolveAvatarImageSource } from "../src/avatar-image.ts";

test("avatar image resolver accepts secure remote URLs and supported JPEG data URLs", () => {
  assert.deepEqual(resolveAvatarImageSource("https://cdn.example.test/portrait.jpg"), { uri: "https://cdn.example.test/portrait.jpg" });
  assert.deepEqual(resolveAvatarImageSource("data:image/jpeg;base64,QUJDRA=="), { uri: "data:image/jpeg;base64,QUJDRA==" });
});

test("avatar image resolver rejects empty, insecure, malformed, and unsupported sources", () => {
  for (const value of [null, undefined, "", "http://example.test/photo.jpg", "javascript:alert(1)", "data:image/png;base64,AAA", "https://", "https://host.test/path with spaces"]) {
    assert.equal(resolveAvatarImageSource(value), null, String(value));
  }
});

test("avatar image fallback advances from uploaded photo to assigned photo and handles duplicate URIs", () => {
  const photo = "https://cdn.example.test/portrait.jpg";
  const fallback = "https://cdn.example.test/assigned.jpg";
  assert.deepEqual(chooseAvatarImageSource(photo, fallback), { uri: photo, role: "primary" });
  assert.deepEqual(chooseAvatarImageSource(photo, fallback, photo), { uri: fallback, role: "fallback" });
  assert.equal(chooseAvatarImageSource(photo, fallback, photo, fallback), null);

  assert.deepEqual(chooseAvatarImageSource(photo, photo), { uri: photo, role: "primary" });
  assert.deepEqual(chooseAvatarImageSource(photo, photo, photo), { uri: photo, role: "fallback" });
  assert.equal(chooseAvatarImageSource(photo, photo, photo, photo), null);
});

test("fallback uses accessible initials without showing a logo or broken image", () => {
  assert.equal(getAvatarInitials("  Maya   Rivera "), "MR");
  assert.equal(getAvatarInitials("सिया"), "स");
  assert.equal(getAvatarInitials(""), "");
  assert.equal(getAvatarInitials(null), "");
});
