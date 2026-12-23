import test from "node:test";
import assert from "node:assert/strict";
import { normalizeDeviceLocation, normalizedIsoCountry, canReplaceDetectedLocation, detectedLocationLabel, automaticLocationSource } from "../src/location-detection.ts";

test("GPS place labels normalize ISO countries, retain state, and are descriptive", () => {
  const result = normalizeDeviceLocation({ source: "DEVICE_GPS", city: " Phoenix ", state: "Arizona", countryCode: "us" });
  assert.deepEqual(result, { locationCity: "Phoenix", locationState: "Arizona", locationCountry: "United States", locationCountryCode: "US", locationSource: "DEVICE_GPS", locationIsApproximate: true });
  assert.equal(detectedLocationLabel(result), "Approx. Phoenix, Arizona, United States");
});
test("timezone/locale-only result is never invented city/state, and preserves actual ISO requirement", () => {
  const country = normalizeDeviceLocation({ source: "DEVICE_REGION", countryCode: "IN" });
  assert.deepEqual(country, { locationCity: null, locationState: null, locationCountry: "India", locationCountryCode: "IN", locationSource: "DEVICE_REGION", locationIsApproximate: true });
  assert.equal(detectedLocationLabel(country), "Estimated country: India");
  assert.equal(normalizedIsoCountry("ZZ"), null);
  assert.equal(normalizedIsoCountry("EU"), null);
  assert.equal(normalizedIsoCountry("USA"), null);
  assert.equal(normalizeDeviceLocation({ source: "DEVICE_REGION", city: "Fake city", countryCode: "US" }), null);
  assert.equal(normalizeDeviceLocation({ source: "DEVICE_GPS", countryCode: "ZZ" }), null);
});
test("raw coordinates and unrecognized request fields are rejected; no address data retained", () => {
  assert.equal(normalizeDeviceLocation({ source: "DEVICE_GPS", countryCode: "US", latitude: 1, longitude: 2 }), null);
  assert.equal(normalizeDeviceLocation({ source: "DEVICE_GPS", countryCode: "US", city: "37.5, -122.4" }), null);
  assert.equal(normalizeDeviceLocation({ source: "DEVICE_GPS", countryCode: "US", state: "https://tracking.invalid" }), null);
  assert.equal(normalizeDeviceLocation({ source: "IP_GEOLOCATION", countryCode: "US" }), null);
});
test("ordered resolution prevents weaker estimates replacing stored GPS/IP data", () => {
  const gpsCity = normalizeDeviceLocation({ source: "DEVICE_GPS", city: "Phoenix", state: "Arizona", countryCode: "US" });
  const gpsCountry = normalizeDeviceLocation({ source: "DEVICE_GPS", countryCode: "US" });
  const region = normalizeDeviceLocation({ source: "DEVICE_REGION", countryCode: "IN" });
  const ipCity = { ...gpsCity, locationSource: "IP_GEOLOCATION" };
  const ipCountry = { ...gpsCountry, locationSource: "IP_GEOLOCATION" };
  assert.equal(canReplaceDetectedLocation(gpsCity, ipCity), false);
  assert.equal(canReplaceDetectedLocation(ipCity, gpsCity), true);
  assert.equal(canReplaceDetectedLocation(ipCity, gpsCountry), false);
  assert.equal(canReplaceDetectedLocation(gpsCountry, ipCity), true);
  assert.equal(canReplaceDetectedLocation(ipCountry, region), false);
  assert.equal(canReplaceDetectedLocation(ipCity, region), false);
  assert.equal(canReplaceDetectedLocation(region, gpsCity), true);
  const legacy = { ...ipCity, locationSource: "MANUAL", locationIsApproximate: true };
  assert.equal(automaticLocationSource(legacy), "IP_GEOLOCATION");
  assert.equal(canReplaceDetectedLocation(legacy, region), false);
});

