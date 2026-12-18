import test from "node:test";
import assert from "node:assert/strict";
import { drawPromptIndex, promptCategories } from "../src/conversation-game.ts";

test("draws every prompt once before starting a fresh round", () => {
  const seen = [];
  for (let i = 0; i < 5; i++) {
    const draw = drawPromptIndex(seen, 5, () => 0);
    assert.equal(seen.includes(draw.index), false);
    seen.splice(0, seen.length, ...draw.usedIndices);
  }
  const nextRound = drawPromptIndex(seen, 5, () => 0.8);
  assert.deepEqual(nextRound.usedIndices, [4]);
});

test("handles an invalid or empty prior deck safely", () => {
  assert.deepEqual(drawPromptIndex([-1, 9, 1, 1], 3, () => 0), { index: 0, usedIndices: [1, 0] });
  assert.throws(() => drawPromptIndex([], 0), RangeError);
});

test("ships multiple complete prompt categories", () => {
  assert.equal(promptCategories.length, 4);
  assert.ok(promptCategories.every(({ prompts }) => prompts.length >= 5));
  assert.equal(new Set(promptCategories.flatMap(({ prompts }) => prompts)).size, promptCategories.reduce((total, item) => total + item.prompts.length, 0));
});
