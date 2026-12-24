import assert from "node:assert/strict";
import test from "node:test";
import { buildRecommendedPageQuery, buildRecommendedQuery, toggleFilterValue, categoryTopicNames, toggleDiscoveryCategory, validDiscoverySelection, createDiscoveryRequestGate, discoveryFilterKey } from "../src/discovery-filters.ts";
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

test("categories expand only actual active catalogue labels, never arbitrary category IDs or partial invalid groups",()=>{
 const music={id:"music",displayName:"Music",interests:[{displayName:"Live music"},{displayName:"Singing"},{displayName:"Retired",active:false},{displayName:"Singing"}]};
 const names=categoryTopicNames(music);
 assert.deepEqual(names,["Live music","Singing"]);
 assert.deepEqual(toggleDiscoveryCategory([],names),names);
 assert.deepEqual(toggleDiscoveryCategory(["Singing", "Live music", "Cricket"],names),["Cricket"]);
 assert.equal(buildRecommendedQuery({languages:["Telugu"],topics:names}),"?languages=Telugu&topics=Live%20music&topics=Singing");
 assert.deepEqual(categoryTopicNames({interests:[{displayName:"Good"},{displayName:"Invalid,topic"}]}),[]);
 assert.equal(validDiscoverySelection({topics:Array.from({length:21},(_,index)=>String(index))}),false);
 assert.equal(validDiscoverySelection({languages:["Telugu"],topics:names}),true);
 assert.equal(buildRecommendedQuery({}),"");
});
test("filter change supersedes stale first page and pagination; old account and quiet refresh cannot append",()=>{
 const gate=createDiscoveryRequestGate(), unfiltered=discoveryFilterKey("a",{}), filtered=discoveryFilterKey("a",{languages:["Telugu"]});
 const first=gate.beginFirst(unfiltered).token;
 assert.equal(gate.beginFirst(unfiltered,true),null);
 const fresh=gate.beginFirst(filtered);
 assert.equal(fresh.changed,true);
 assert.equal(gate.isCurrent(first),false);
 gate.finish(first);
 assert.equal(gate.isCurrent(fresh.token),true);
 gate.finish(fresh.token);
 const page=gate.beginMore(filtered);
 assert.ok(page);
 assert.equal(gate.beginFirst(filtered,true),null);
 const reset=gate.beginFirst(unfiltered);
 assert.equal(gate.isCurrent(page),false);
 gate.finish(page);
 assert.equal(gate.isCurrent(reset.token),true);
 const other=gate.beginFirst(discoveryFilterKey("b",{}));
 assert.equal(gate.isCurrent(reset.token),false);
 assert.equal(gate.isCurrent(other.token),true);
 assert.equal(discoveryFilterKey("a",{languages:["Telugu","Hindi"]}),discoveryFilterKey("a",{languages:["Hindi","Telugu"]}));
});
