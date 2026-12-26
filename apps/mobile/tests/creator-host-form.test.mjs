import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { creatorHostDraftReady, validateCreatorHostDraft } from "../src/creator-host-form.ts";

const validDraft = {
  displayName: "Sana Host",
  introduction: "I host relaxed conversations about music and daily life.",
  plannedRoomTitle: "Evening music chat",
  plannedRoomPurpose: "A welcoming room to talk about music and unwind.",
  languageId: "en",
  languageIds: ["en", "hi"],
  interestIds: ["music"],
  availableInterestIds: ["music", "travel"],
};

test("a complete supported host draft enables application", () => {
  assert.deepEqual(validateCreatorHostDraft(validDraft), {});
  assert.equal(creatorHostDraftReady(validDraft), true);
});

test("required fields and supported selectors each report their own validation error", () => {
  const errors = validateCreatorHostDraft({
    ...validDraft,
    displayName: " ",
    introduction: "too short",
    plannedRoomTitle: "no",
    plannedRoomPurpose: "short",
    languageId: "unknown",
    interestIds: [],
  });
  assert.deepEqual(Object.keys(errors).sort(), ["displayName", "introduction", "interestIds", "languageId", "plannedRoomPurpose", "plannedRoomTitle"].sort());
  assert.equal(creatorHostDraftReady({ ...validDraft, interestIds: [] }), false);
});

test("interest selection rejects unavailable, duplicate and over-limit choices", () => {
  assert.ok(validateCreatorHostDraft({ ...validDraft, interestIds: ["music", "missing"] }).interestIds);
  assert.ok(validateCreatorHostDraft({ ...validDraft, interestIds: ["music", "music"] }).interestIds);
  assert.ok(validateCreatorHostDraft({ ...validDraft, interestIds: ["music", "travel", "a", "b", "c", "d"], availableInterestIds: ["music", "travel", "a", "b", "c", "d"] }).interestIds);
});

test("the application button remains gated by status, catalogue and validated draft", () => {
  const source = readFileSync(new URL("../src/CreatorApplication.tsx", import.meta.url), "utf8");
  assert.match(source, /const planReady=statusKnown&&languages!==null&&topics!==null&&creatorHostDraftReady\(hostDraft\)/);
  assert.match(source, /disabled=\{loading \|\| busy \|\| !planReady \|\| !plannedLanguage\}/);
  assert.match(source, /cause\.code==="HOST_NAME_TAKEN"/);
  assert.match(source, /accessibilityState=\{\{checked:entry\.id===languageId\}\}/);
});
