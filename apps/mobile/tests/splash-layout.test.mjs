import assert from "node:assert/strict";
import test from "node:test";
import { fitLogoWithinBounds, getSplashLogoSize, getSplashTimeRemaining, LOGO_ASPECT_RATIO, LOGO_IMAGE_HEIGHT, LOGO_IMAGE_WIDTH, MIN_SPLASH_VISIBLE_MS, scheduleSplashCompletion } from "../src/splash-layout.ts";

test("splash logo fits measured phone and tablet logical viewports", () => {
  const viewports = [
    [320, 568], [360, 780], [375, 812], [390, 844], [414, 896], [430, 932],
    [768, 1024], [834, 1194], [1024, 1366],
  ];
  for (const [width, height] of viewports) {
    const logo = getSplashLogoSize(width, height);
    assert.ok(logo.width <= width * 0.74, `${width}dp stays within the proportional width limit`);
    assert.ok(logo.width <= 400, `${width}dp stays within the max width`);
    assert.ok(logo.width <= width - 48, `${width}dp retains 24dp side clearance`);
    assert.ok(logo.height <= height * 0.4, `${width}dp stays within the height limit`);
    assert.ok(Math.abs(logo.width / logo.height - LOGO_ASPECT_RATIO) < 1e-10, `${width}dp preserves its source ratio`);
  }
});

test("logo ratio uses original transparent PNG dimensions", () => {
  assert.deepEqual([LOGO_IMAGE_WIDTH, LOGO_IMAGE_HEIGHT], [1484, 1060]);
  assert.equal(LOGO_ASPECT_RATIO, 1484 / 1060);
  const welcome = fitLogoWithinBounds(120, 44);
  assert.ok(welcome.width <= 120);
  assert.ok(welcome.height <= 44);
  assert.ok(Math.abs(welcome.width / welcome.height - LOGO_ASPECT_RATIO) < 1e-10);
});

test("splash timer does not complete at 4,999 ms and completes at 5,000 ms", () => {
  let now = 10_000;
  let dueAt = -1;
  let callback = () => undefined;
  let cancelled = false;
  let completed = false;
  const cancel = scheduleSplashCompletion(
    now,
    () => { completed = true; },
    () => now,
    (fn, delay) => { callback = fn; dueAt = now + delay; return 1; },
    () => { cancelled = true; },
  );
  assert.equal(MIN_SPLASH_VISIBLE_MS, 5_000);
  assert.equal(dueAt, 15_000);
  assert.equal(getSplashTimeRemaining(10_000, 14_999), 1);
  now = 14_999;
  if (now >= dueAt) callback();
  assert.equal(completed, false);
  now = 15_000;
  if (now >= dueAt) callback();
  assert.equal(completed, true);
  cancel();
  assert.equal(cancelled, true);
});
