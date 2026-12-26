import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { countrySearchNames, countryEnglishName, countryLocalizedSearchNames, searchCountryOptions } from "../src/country-search.ts";

const fixture = [
  { regionCode: "FI", name: "FI", callingCode: "+358" },
  { regionCode: "IN", name: "IN", callingCode: "+91" },
  { regionCode: "US", name: "US", callingCode: "+1" },
  { regionCode: "CA", name: "CA", callingCode: "+1" },
  { regionCode: "GB", name: "GB", callingCode: "+44" },
  { regionCode: "AE", name: "AE", callingCode: "+971" },
];
const results = query => searchCountryOptions(fixture, query);

test("full English names and aliases work when old Android exposes ISO-only labels", () => {
  for (const query of ["India", "india", " IN ", "Bharat", "+91", "91"]) {
    assert.equal(results(query)[0].regionCode, "IN", query);
    assert.equal(results(query)[0].callingCode, "+91", query);
  }
  for (const query of ["United States", "United States of America", "USA", "U.S.A.", "US"]) {
    assert.equal(results(query)[0].regionCode, "US", query);
    assert.equal(results(query)[0].callingCode, "+1", query);
  }
  assert.equal(results("in")[0].regionCode, "IN", "exact ISO beats partial matches such as Finland");
  assert.equal(results("UK")[0].regionCode, "GB");
  assert.equal(results("UAE")[0].regionCode, "AE");
  assert.deepEqual(results("+1").map(option => option.regionCode), ["US", "CA"]);
});

test("offline Hindi/Telugu names search the same supported region, even without Intl.DisplayNames", () => {
  const descriptor = Object.getOwnPropertyDescriptor(Intl, "DisplayNames");
  try {
    Object.defineProperty(Intl, "DisplayNames", { value: undefined, writable: true, configurable: true });
    assert.equal(countryLocalizedSearchNames(["IN"], ["fr-FR"]).size, 0);
    for (const query of ["भारत", "భారతదేశం", countrySearchNames.IN[1], countrySearchNames.IN[2]]) {
      assert.equal(results(query)[0]?.regionCode, "IN", query);
    }
    assert.equal(countryEnglishName("IN"), "India");
    assert.equal(countryEnglishName("US"), "United States");
  } finally {
    if (descriptor) Object.defineProperty(Intl, "DisplayNames", descriptor);
    else delete Intl.DisplayNames;
  }
  assert.equal(searchCountryOptions(fixture, "Inde", new Map([["IN", "Inde"]]))[0].regionCode, "IN");
});

test("offline index is comprehensive search metadata and never invents region or calling codes", () => {
  assert.equal(Object.keys(countrySearchNames).length, 245);
  for (const [iso, names] of Object.entries(countrySearchNames)) {
    assert.match(iso, /^[A-Z]{2}$/);
    assert.equal(names.length, 3);
    assert.ok(names.every(name => typeof name === "string" && name.length > 0));
  }
  assert.deepEqual(results("+999"), []);
  assert.deepEqual(results("ZZ"), []);
  assert.deepEqual(searchCountryOptions([{ regionCode: "US", name: "US", callingCode: "+1" }], "India"), []);
  assert.equal(results("India")[0], fixture[1], "returns original option without synthesizing code or region");
  assert.deepEqual(results(""), fixture);
});

test("picker retains authoritative libphonenumber list, flags, ISO/dial display and explicit selection", () => {
  const picker = readFileSync(new URL("../src/CountryCodePicker.tsx", import.meta.url), "utf8");
  assert.match(picker, /getCountries\(\)[\s\S]*?getCountryCallingCode\(regionCode\)/);
  assert.match(picker, /filter\(\(regionCode\) => isSupportedPhoneVerificationRegion\(regionCode\)\)/);
  assert.match(picker, /searchCountryOptions\(countryOptions, query, localizedNames\)/);
  assert.match(picker, /<NativeText[^>]*>\{selected\.flag\}<\/NativeText>/);
  assert.match(picker, /selected\?\.callingCode \?\? "Select"/);
  assert.match(picker, /<Text numberOfLines=\{1\} style=\{styles\.countryName\}>\{item\.regionCode\}<\/Text>/);
  assert.match(picker, /accessibilityLabel=\{`\$\{item\.name\}, \$\{item\.regionCode\}, \$\{item\.callingCode\}`\}/);
  assert.match(picker, /onSelect\(country\)/);
  assert.match(picker, /resolveDeviceRegionCode\(/);
});
