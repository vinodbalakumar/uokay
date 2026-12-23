import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { getCountriesForTimeZone, resolveDeviceRegionCode } from "../src/device-region.ts";

const supportedRegions = new Set(["US", "CA", "IN", "GB", "DE", "FR", "AU", "JP", "KR", "RO", "SN"]);
const isSupportedRegion = regionCode => supportedRegions.has(regionCode);
const callingCodes = { US: "+1", CA: "+1", IN: "+91", GB: "+44", DE: "+49", FR: "+33", AU: "+61", JP: "+81", KR: "+82", RO: "+40", SN: "+221" };
const getCallingCode = regionCode => {
  if (!callingCodes[regionCode]) throw new Error("Unsupported test region");
  return callingCodes[regionCode];
};
const inferRegion = (timeZone, localeRegionCode) => resolveDeviceRegionCode(timeZone, localeRegionCode, isSupportedRegion, getCallingCode);

test("a unique device timezone takes precedence over the locale region", () => {
  assert.equal(inferRegion("Asia/Kolkata", "US"), "IN");
  assert.equal(inferRegion("Europe/Bucharest", "IN"), "RO");
  assert.equal(inferRegion("Australia/Sydney", "US"), "AU");
  assert.equal(inferRegion("Asia/Seoul", "US"), "KR");
});

test("IANA aliases resolve consistently with their target zone", () => {
  assert.deepEqual(getCountriesForTimeZone("Asia/Calcutta"), ["IN"]);
  assert.equal(inferRegion("Asia/Calcutta", "US"), "IN");
  assert.deepEqual(getCountriesForTimeZone("US/Arizona"), ["US", "CA"]);
});

test("shared zones fall back to a supported locale, or require explicit selection", () => {
  assert.deepEqual(getCountriesForTimeZone("America/Phoenix"), ["US", "CA"]);
  assert.equal(inferRegion("America/Phoenix", "US"), "US");
  assert.equal(inferRegion("America/Phoenix", "CA"), "US");
  assert.equal(inferRegion("America/Phoenix", null), "US");
  assert.deepEqual(getCountriesForTimeZone("Africa/Abidjan"), ["CI", "BF", "GH", "GM", "GN", "IS", "ML", "MR", "SH", "SL", "SN", "TG"]);
  assert.equal(inferRegion("Africa/Abidjan", "SN"), "SN");
  assert.equal(inferRegion("Africa/Abidjan", null), undefined);
});

test("UTC, offset-only, unknown, and unsupported regions do not invent a country", () => {
  assert.equal(inferRegion("Etc/UTC", null), undefined);
  assert.equal(inferRegion("GMT+1", "IN"), "IN");
  assert.equal(inferRegion("Not/A-Timezone", "US"), "US");
  assert.equal(inferRegion("Not/A-Timezone", null), undefined);
  assert.equal(inferRegion("constructor", null), undefined);
  assert.equal(inferRegion("toString", null), undefined);
  assert.equal(inferRegion("Asia/Kolkata", "ZZ"), "IN");
  assert.equal(inferRegion("Not/A-Timezone", "ZZ"), undefined);
});

test("the user's explicit country selection remains in controlled app state", () => {
  const picker = readFileSync(new URL("../src/CountryCodePicker.tsx", import.meta.url), "utf8");
  const app = readFileSync(new URL("../App.tsx", import.meta.url), "utf8");
  assert.match(picker, /onSelect\(country\)/);
  assert.match(app, /onSelectCountry=\{country => setRegionCode\(country\.regionCode\)\}/);
  assert.match(picker, /selected\?\.callingCode \?\? "Select"/);
});
