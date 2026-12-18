import assert from "node:assert/strict";
import test from "node:test";
import { buildRecommendedPageQuery, buildRecommendedQuery, toggleFilterValue } from "../src/discovery-filters.ts";
import { translateMessage } from "../src/localization-catalog.ts";

test("builds an empty query when neither filter has a selection", () => {
  assert.equal(buildRecommendedQuery(), "");
  assert.equal(buildRecommendedQuery({ languages: [], topics: [] }), "");
});

test("encodes repeated language and topic parameters safely and preserves filter groups", () => {
  assert.equal(
    buildRecommendedQuery({ languages: ["English", "Hindi"], topics: ["Music & arts", "Travel"] }),
    "?languages=English&languages=Hindi&topics=Music%20%26%20arts&topics=Travel",
  );
});

test("builds bounded discovery pages without dropping saved language and topic filters", () => {
  assert.equal(
    buildRecommendedPageQuery({ languages: ["Telugu"], topics: ["Music"] }, 25, 50),
    "?languages=Telugu&topics=Music&limit=25&offset=50",
  );
  assert.equal(buildRecommendedPageQuery({}, 100, 800), "?limit=25&offset=475");
});

test("trims and deduplicates values before building the query", () => {
  assert.equal(buildRecommendedQuery({ languages: [" Hindi ", "Hindi", "  "], topics: ["Music", "Music"] }), "?languages=Hindi&topics=Music");
});

test("filter chips toggle values without mutating the current selection", () => {
  const selected = ["English"];
  assert.deepEqual(toggleFilterValue(selected, "Hindi"), ["English", "Hindi"]);
  assert.deepEqual(toggleFilterValue(selected, "English"), []);
  assert.deepEqual(selected, ["English"]);
});

test("discover filter copy is translated for Hindi and Telugu", () => {
  for (const source of ["Refine your suggestions", "Topics", "Clear filters", "Apply filters"]) {
    assert.notEqual(translateMessage(source, "hi"), source);
    assert.notEqual(translateMessage(source, "te"), source);
  }
});
