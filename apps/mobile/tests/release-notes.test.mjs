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

test("release notes group version and date in one wrapping card header", () => {
  const source = fs.readFileSync(new URL("../src/ReleaseNotesScreen.tsx", import.meta.url), "utf8");
  assert.match(source, /releaseHeading[\s\S]*releaseIdentity[\s\S]*note\.appVersion[\s\S]*releaseDateLabel\(note\.releasedAt\)/);
  assert.match(source, /flexWrap: "wrap"/);
  assert.match(source, /maxWidth: 820/);
  assert.match(source, /function releaseDateLabel/);
  assert.match(source, /"Date unavailable"/);
  assert.match(source, /published release notes/);
  assert.match(source, /Release notes unavailable/);
  assert.match(source, /No published releases yet/);
  assert.match(source, /Try again/);
  assert.match(source, /note\.fixes/);
  assert.match(source, /note\.improvements/);
});
