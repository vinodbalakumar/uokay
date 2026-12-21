import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { releaseNotesPath } from "../src/release-notes.ts";

test("uses public API queries scoped to a single platform", () => {
  for (const platform of ["IOS", "ANDROID"]) {
    const url = new URL(releaseNotesPath(platform), "https://example.test");
    assert.equal(url.pathname, "/api/v1/release-notes");
    assert.equal(url.searchParams.get("platform"), platform);
    assert.equal(url.searchParams.get("limit"), "20");
    assert.equal(url.searchParams.has("channel"), false);
  }
});

test("Settings reader uses the API without a bundled release catalog", () => {
  const source = fs.readFileSync(new URL("../src/ReleaseNotesScreen.tsx", import.meta.url), "utf8");
  assert.match(source, /fetchReleaseNotes\(platform, controller.signal\)/);
  assert.doesNotMatch(source, /PRIVATE_QA_NOTES|RELEASE_NOTES/);
});
