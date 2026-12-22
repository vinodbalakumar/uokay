import assert from "node:assert/strict";
import test from "node:test";
import { getWheelTargetRotation } from "../src/spin-wheel-target.ts";

const rewards = [
  { id: "small", credits: 5, weightBasisPoints: 7500 },
  { id: "large", credits: 25, weightBasisPoints: 2500 },
];

test("targets the center of the backend-selected weighted reward segment", () => {
  assert.equal(getWheelTargetRotation(rewards, "small", 5), 225);
  assert.equal(getWheelTargetRotation(rewards, "large", 25), 45);
});

test("does not invent a target for an unknown or invalid server outcome", () => {
  assert.equal(getWheelTargetRotation(rewards, "unknown", 5), null);
  assert.equal(getWheelTargetRotation([], null, 0), null);
});

test("uses reward id when configured rewards have equal coin values", () => {
  assert.equal(getWheelTargetRotation([
    { id: "first", credits: 10, weightBasisPoints: 5000 },
    { id: "second", credits: 10, weightBasisPoints: 5000 },
  ], "second", 10), 90);
});

