import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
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

test("profile edit photo control uses shared uploaded-photo and preset fallback rendering", async () => {
  const app = await readFile(new URL("../App.tsx", import.meta.url), "utf8");
  assert.match(app, /function ProfilePhotoButton[\s\S]*?<ProfileAvatar imageUri=\{uri\} fallbackImageUri=\{fallbackImageUri\}/);
  assert.match(app, /<ProfilePhotoButton uri=\{avatarUrl\} fallbackImageUri=\{session\?\.user\.defaultAvatar\?\.assetKey\}/);
});

test("a decoded avatar remains mounted when only fallback metadata changes", async () => {
  const component = await readFile(new URL("../src/ProfileAvatar.tsx", import.meta.url), "utf8");
  const unchangedUrl = "https://cdn.example.test/avatar.jpg";
  assert.deepEqual(
    chooseAvatarImageSource(unchangedUrl, "uokay-avatar:male-01"),
    chooseAvatarImageSource(unchangedUrl, "uokay-avatar:male-02")
  );
  assert.match(component, /<RemoteAvatarImage\s+key=\{\x60\$\{resolvedImage\.role\}:\$\{resolvedImage\.uri\}\x60\}/);
  assert.match(component, /function RemoteAvatarImage[\s\S]*?onLoad=\{\(\) => \{ if \(mounted.current\) setLoaded\(true\); \}\}[\s\S]*?opacity: loaded \? 1 : 0/);
  assert.doesNotMatch(component, /loadedRemoteUri|setLoadedRemoteUri/);
});

test("loaded remote and bundled photos remove the underlying artwork; stale remote events are scoped", async () => {
  const source = await readFile(new URL("../src/ProfileAvatar.tsx", import.meta.url), "utf8");
  const remote = source.slice(source.indexOf("function RemoteAvatarImage"), source.indexOf("function BundledAvatarImage"));
  const bundled = source.slice(source.indexOf("function BundledAvatarImage"), source.indexOf("const styles"));
  assert.match(remote, /\{!loaded \? children : null\}/);
  assert.match(remote, /opacity: loaded \? 1 : 0/);
  assert.match(remote, /mounted.current = false/);
  assert.match(remote, /onError=\{\(\) => \{ if \(mounted.current\)/);
  assert.match(bundled, /\{!loaded \|\| failed \? children : null\}/);
  assert.match(bundled, /\{!failed \? <Image/);
  assert.match(bundled, /opacity: loaded \? 1 : 0/);
  assert.match(bundled, /setLoaded\(false\); setFailed\(true\)/);
  assert.match(source, /<BundledAvatarImage key=\{illustrationKey\}/);
});
