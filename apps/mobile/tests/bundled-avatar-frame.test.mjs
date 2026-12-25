import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

test("bundled raster avatars fill both circle and portrait frames instead of inheriting asset dimensions", async () => {
  const component = await readFile(new URL("../src/ProfileAvatar.tsx", import.meta.url), "utf8");
  assert.match(component, /width: frameWidth, height: frameHeight, borderRadius: frameRadius/);
  assert.match(component, /resizeMode="cover"\s+source=\{localFallback\}\s+style=\{\[styles\.bundledImage,/);
  const fill = component.match(/bundledImage: \{ \.\.\.StyleSheet\.absoluteFill, width: "(\d+)%", height: "(\d+)%" \}/);
  assert.ok(fill, "explicit dimensions must override React Native's bundled image source dimensions");
  for (const [width, height] of [[52, 52], [118, 136]]) {
    const flattened = Object.assign({ width: 512, height: 512 }, { width: width * Number(fill[1]) / 100, height: height * Number(fill[2]) / 100 });
    assert.deepEqual(flattened, { width, height });
  }
});
