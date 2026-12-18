import assert from "node:assert/strict";
import test from "node:test";
import { resolveApiOrigin, resolveApiOrigins } from "../src/api-origin.ts";

test("an explicit API URL takes precedence and removes trailing slashes", () => {
  assert.equal(resolveApiOrigin({ configuredUrl: "https://api.example.test///", packagerHostUri: "192.168.1.4:8081", development: true, platform: "ios" }), "https://api.example.test");
});

test("native development ignores a loopback API override and uses the reachable Expo host", () => {
  assert.equal(resolveApiOrigin({ configuredUrl: "http://localhost:8080", packagerHostUri: "192.168.1.4:8081", development: true, platform: "ios" }), "http://192.168.1.4:8080");
  assert.equal(resolveApiOrigin({ configuredUrl: "http://127.0.0.1:8080", packagerHostUri: "localhost:8081", development: true, platform: "android" }), "http://10.0.2.2:8080");
});

test("development devices use the Expo packager host for the local API", () => {
  assert.equal(resolveApiOrigin({ packagerHostUri: "192.168.0.200:8081", development: true, platform: "ios", port: 8080 }), "http://192.168.0.200:8080");
});

test("Android emulator localhost is translated to the host gateway", () => {
  assert.equal(resolveApiOrigin({ packagerHostUri: "localhost:8081", development: true, platform: "android" }), "http://10.0.2.2:8080");
});

test("Android development tries the emulator host gateway after the Expo LAN host", () => {
  assert.deepEqual(resolveApiOrigins({ packagerHostUri: "192.168.0.200:8081", development: true, platform: "android", port: 8080 }), [
    "http://192.168.0.200:8080",
    "http://10.0.2.2:8080",
  ]);
});

test("an explicit non-loopback API URL remains authoritative on Android", () => {
  assert.deepEqual(resolveApiOrigins({ configuredUrl: "https://api.example.test", packagerHostUri: "192.168.0.200:8081", development: true, platform: "android" }), ["https://api.example.test"]);
});

test("missing dev host and missing production configuration never silently target localhost", () => {
  assert.equal(resolveApiOrigin({ development: true, platform: "ios" }), null);
  assert.equal(resolveApiOrigin({ development: false, platform: "ios" }), null);
});

test("invalid API ports are rejected", () => {
  assert.equal(resolveApiOrigin({ packagerHostUri: "192.168.0.200:8081", development: true, platform: "ios", port: 0 }), null);
});
