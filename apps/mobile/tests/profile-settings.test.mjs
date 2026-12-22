import test from "node:test";
import assert from "node:assert/strict";
import { formatPrivateDetectedLocation, hasRequiredSelection, resolveInterestSelection, resolveLanguageSelection, toggleSelectedId } from "../src/profile-settings.ts";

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
  const privateProfile = { autoLocationEnabled: true, locationSource: "IP_GEOLOCATION", locationCity: "City", locationCountry: "Country", locationState: "Do not show state", showLocation: false, locationName: null };
  assert.equal(formatPrivateDetectedLocation(privateProfile), "City, Country");
  assert.equal(formatPrivateDetectedLocation({ ...privateProfile, autoLocationEnabled: false }), null);
  assert.equal(formatPrivateDetectedLocation({ ...privateProfile, locationSource: "MANUAL" }), null);
  assert.equal(formatPrivateDetectedLocation({ ...privateProfile, locationCity: null }), "Country");
});
