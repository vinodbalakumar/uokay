import assert from "node:assert/strict";
import test from "node:test";
import { getWheelTargetRotation, nextWheelRotation } from "../src/spin-wheel-target.ts";

const rewards = [
  { id: "small", credits: 5, weightBasisPoints: 7500 },
  { id: "large", credits: 25, weightBasisPoints: 2500 },
];
test("targets equal visible segment centers independently of server odds", () => {
  assert.equal(getWheelTargetRotation(rewards, "small", 5), 270);
  assert.equal(getWheelTargetRotation(rewards, "large", 25), 90);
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
test("every segment stops on fixed 12 o'clock pointer and new spins always advance", () => {
  const options = Array.from({ length: 8 }, (_, sortOrder) => ({ id: String(sortOrder), credits: sortOrder * 5, weightBasisPoints: sortOrder + 1, sortOrder }));
  let current = 0;
  for (const option of options) {
    const target = getWheelTargetRotation(options.slice().reverse(), option.id, option.credits);
    assert.notEqual(target, null);
    const next = nextWheelRotation(current, target);
    assert.ok(next - current >= 1800 && next - current < 2160);
    assert.equal((next + (option.sortOrder + 0.5) * 45) % 360, 0);
    current = next;
  }
});
