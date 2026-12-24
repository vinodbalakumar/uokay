import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const flow = readFileSync(new URL("../../../.maestro/flows/performance-navigation-smoke.yaml", import.meta.url), "utf8");
const runner = readFileSync(new URL("../../../tools/mobile-ux-qa/run-android-navigation.ps1", import.meta.url), "utf8");
const guide = readFileSync(new URL("../../../docs/mobile-performance-ux-qa.md", import.meta.url), "utf8");

test("performance smoke preserves the signed-in session and exercises real navigation destinations", () => {
  assert.doesNotMatch(flow, /^\s*-\s*(?:launchApp|setPermissions):/m);
  for (const id of ["tab-home", "home-screen", "tab-discover", "connect-people-heading", "tab-friends", "uokay-community-screen", "nearby-filters-toggle", "nearby-filters-panel", "tab-history", "history-tab-recents", "history-tab-favourites"]) {
    assert.ok(flow.includes(id), `${id} is covered by the user-path flow`);
  }
  assert.doesNotMatch(flow, /clearState:\s*true|pm clear|logout|sign out|claim spin|Join Audio Call|Join Video Call/i);
});

test("Android measurement runner is opt-in, device-specific, and only samples app/process performance", () => {
  assert.match(runner, /\[Parameter\(Mandatory = \$true\)\]\[switch\]\$DeviceReleasedForQA/);
  assert.match(runner, /\[Parameter\(Mandatory = \$true\)\].*\$AndroidSerial/s);
  assert.match(runner, /dumpsys meminfo \$PackageName/);
  assert.match(runner, /dumpsys gfxinfo \$PackageName framestats/);
  assert.match(runner, /versionCode/);
  assert.match(runner, /Maestro --device/);
  assert.match(runner, /Could not validate permission-safe flow/);
  assert.doesNotMatch(runner, /pm clear|force-stop|install-multiple|uninstall|clearState\s*:\s*true/);
});

test("performance documentation separates provisional targets from measured results and device-only checks", () => {
  assert.match(guide, /provisional acceptance targets/i);
  assert.match(guide, /do not measure rendering, memory, startup, touch geometry, or native transitions/i);
  assert.match(guide, /Animation Hitches/);
  assert.match(guide, /do not prove minimum hit-box size/i);
  assert.match(guide, /permission primer/i);
  assert.match(guide, /artifact SHA/i);
});
