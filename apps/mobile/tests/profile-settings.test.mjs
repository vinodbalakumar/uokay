import test from "node:test";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { formatPrivateDetectedLocation, refreshSavedLocation, hasRequiredSelection, resolveInterestSelection, resolveLanguageSelection, toggleSelectedId } from "../src/profile-settings.ts";

test("language selection resolves legacy profile labels and catalogue identifiers", () => {
  const catalogue = [
    { id: "lang-en", code: "en", englishName: "English", nativeName: "English", aliases: ["Angrezi"] },
    { id: "lang-hi", code: "hi", englishName: "Hindi", nativeName: "हिन्दी", aliases: ["Hindustani"] },
  ];
  assert.deepEqual(resolveLanguageSelection(["en", "हिन्दी", "Angrezi"], catalogue), ["lang-en", "lang-hi"]);
});

test("interest selection resolves stable codes and labels", () => {
  const catalogue = [
    { id: "interest-music", code: "music", displayName: "Music" },
    { id: "interest-travel", code: "travel", displayName: "Travel" },
  ];
  assert.deepEqual(resolveInterestSelection(["MUSIC", "interest-travel"], catalogue), ["interest-music", "interest-travel"]);
});

test("selection toggles are immutable and minimum validation is explicit", () => {
  const selected = ["a", "b"];
  assert.deepEqual(toggleSelectedId(selected, "c"), ["a", "b", "c"]);
  assert.deepEqual(toggleSelectedId(selected, "a"), ["b"]);
  assert.deepEqual(selected, ["a", "b"]);
  assert.equal(hasRequiredSelection([], 1), false);
  assert.equal(hasRequiredSelection(["a", "b"], 3), false);
  assert.equal(hasRequiredSelection(["a", "b", "c"], 3), true);
});


test("owner's detected city and country are independent of public sharing and redacted public label", () => {
  const privateProfile = { autoLocationEnabled: true, locationSource: "IP_GEOLOCATION", locationCity: "City", locationCountry: "Country", locationState: "State", showLocation: false, locationName: null };
  assert.equal(formatPrivateDetectedLocation(privateProfile), "City, State, Country");
  assert.equal(formatPrivateDetectedLocation({ ...privateProfile, autoLocationEnabled: false }), null);
  assert.equal(formatPrivateDetectedLocation({ ...privateProfile, locationSource: "MANUAL" }), null);
  assert.equal(formatPrivateDetectedLocation({ ...privateProfile, locationCity: null }), "State, Country");
  assert.equal(formatPrivateDetectedLocation({ ...privateProfile, locationSource: "DEVICE_REGION" }), "Estimated country (device region): Country");
});

test("explicit location save uses only server-confirmed consent and keeps sharing independent", async () => {
  const off = { autoLocationEnabled: false, showLocation: false, manualLocationName: "Manual city" };
  let requests = 0;
  const shouldNotRun = async () => { requests += 1; return off; };
  assert.deepEqual(await refreshSavedLocation(off, shouldNotRun), { profile: off, result: "disabled" });
  assert.equal(requests, 0);
  const on = { ...off, autoLocationEnabled: true };
  const detected = { ...on, locationSource: "IP_GEOLOCATION", locationCity: "City", locationCountry: "Country" };
  assert.deepEqual(await refreshSavedLocation(on, async () => { requests += 1; return detected; }), { profile: detected, result: "refreshed" });
  assert.equal(requests, 1);
  assert.equal(detected.showLocation, false);
  assert.deepEqual(await refreshSavedLocation(on, async () => { throw new Error("lookup unavailable"); }), { profile: on, result: "unavailable" });
});

test("onboarding offers separate optional location detection and sharing, neither silently enabled", () => {
  const onboarding = readFileSync(new URL("../src/OnboardingFlow.tsx", import.meta.url), "utf8");
  const settings = readFileSync(new URL("../src/ProfileSettingsScreens.tsx", import.meta.url), "utf8");
  assert.match(onboarding, /useState\(initialProfile\.autoLocationEnabled === true\)/);
  assert.match(onboarding, /useState\(initialProfile\.showLocation === true\)/);
  assert.match(onboarding, /title="Detect approximate location"/);
  assert.match(onboarding, /title="Show location on my profile"/);
  assert.match(onboarding, /autoLocationEnabled, showLocation,/);
  assert.match(settings, /view === "location" \? <View testID="profile-location-controls" style=\{styles\.card\}>/);
  assert.match(settings, /manualLocationName: manualLocationName\.trim\(\) \|\| null/);
  assert.match(settings, /onSaved\(updated, true\)/);
});
