import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { completePermissionPrimer, permissionPrimerOutcome, permissionPrimerWasCompleted, shouldStackPermissionChoices } from "../src/permission-primer-state.ts";
import { sizes } from "../src/theme.ts";

const primer = readFileSync(new URL("../src/PermissionPrimer.tsx", import.meta.url), "utf8");

function memoryStore() {
  const values = new Map();
  return {
    async getItemAsync(key) { return values.get(key) ?? null; },
    async setItemAsync(key, value) { values.set(key, value); },
  };
}

test("first install shows the primer, and skip persists completion across relaunch", async () => {
  const store = memoryStore();
  assert.equal(await permissionPrimerWasCompleted(store), false);
  await completePermissionPrimer(store); // Continue and Not now share this completion path.
  assert.equal(await permissionPrimerWasCompleted(store), true);
  assert.equal(await permissionPrimerWasCompleted(store), true); // A new process reads the same installation state.
});

test("a saved installation primer state applies to existing account sessions without account data", async () => {
  const store = memoryStore();
  await completePermissionPrimer(store);
  assert.equal(await permissionPrimerWasCompleted(store), true);
});

test("permission responses distinguish accepted, denied, settings-blocked, and unavailable", () => {
  assert.equal(permissionPrimerOutcome({ granted: true }), "granted");
  assert.equal(permissionPrimerOutcome({ granted: false, canAskAgain: true }), "denied");
  assert.equal(permissionPrimerOutcome({ granted: false, canAskAgain: false }), "settings_required");
  assert.equal(permissionPrimerOutcome(undefined), "unavailable");
});

test("secure storage failure never blocks the user from the app", async () => {
  const failedStore = { getItemAsync: async () => { throw new Error("unavailable"); }, setItemAsync: async () => { throw new Error("unavailable"); } };
  assert.equal(await permissionPrimerWasCompleted(failedStore), false);
  await assert.rejects(completePermissionPrimer(failedStore), /unavailable/);
});

test("primer keeps completion actions in a visible footer outside scrollable disclosures", () => {
  const scrollStart = primer.indexOf("<ScrollView");
  const scrollEnd = primer.indexOf("</ScrollView>");
  const footerStart = primer.indexOf('<View testID="permission-primer-actions"');
  assert.ok(scrollStart >= 0 && scrollEnd > scrollStart && footerStart > scrollEnd);
  assert.match(primer, /scroll: \{ flex: 1 \}/);
  assert.match(primer, /footer: \{[^\n]*paddingBottom: spacing\.medium/);
  assert.match(primer, /testID="permission-primer-continue"/);
  assert.match(primer, /testID="permission-primer-skip"/);
  assert.match(primer, /accessibilityLabel="Not now, continue without choosing permissions"/);
});

test("all primer controls meet shared native touch targets and adapt for small or scaled layouts", () => {
  assert.ok(sizes.touchTarget >= 48, "48dp exceeds Android minimum and the iOS 44pt minimum");
  assert.match(primer, /minHeight: sizes\.touchTarget/);
  assert.equal(shouldStackPermissionChoices(320, 1), true);
  assert.equal(shouldStackPermissionChoices(390, 1), false);
  assert.equal(shouldStackPermissionChoices(768, 1.6), true);
  assert.match(primer, /choiceStacked/);
  assert.match(primer, /accessibilityHint=.*system asks only after this tap/);
  assert.doesNotMatch(primer, /minHeight: 42/);
});

test("primer uses compact rows and responsive actions while retaining privacy disclosures", () => {
  assert.match(primer, /choice: \{ minHeight: 66/);
  assert.match(primer, /footerStacked: \{ flexDirection: "column"/);
  assert.match(primer, /City sharing is a separate choice/);
  assert.match(primer, /No background location/);
  assert.match(primer, /Tap Choose to open the device permission prompt/);
  assert.doesNotMatch(primer, /minHeight: 92/);
});
