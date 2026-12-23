import assert from "node:assert/strict";
import test from "node:test";
import { getRandomConnectPricing, hasMinimumRandomConnectBalance } from "../src/call-pricing.ts";

test("Random Connect pricing is server-owned, mode-specific, and inactive until verified media billing exists", () => {
  assert.deepEqual(getRandomConnectPricing(), {
    scope: "RANDOM_CONNECT",
    unit: "DEMO_UCOINS_PER_MINUTE",
    ratesPerMinute: { AUDIO: 10, VIDEO: 60 },
    billingEnabled: false,
    chargeCondition: "VERIFIED_MEDIA_CONNECTED",
  });
});

test("minimum-balance calculation distinguishes the Random Connect rates and rejects invalid balances", () => {
  assert.equal(hasMinimumRandomConnectBalance("AUDIO", 10), true);
  assert.equal(hasMinimumRandomConnectBalance("AUDIO", 9), false);
  assert.equal(hasMinimumRandomConnectBalance("VIDEO", 60), true);
  assert.equal(hasMinimumRandomConnectBalance("VIDEO", 59), false);
  assert.equal(hasMinimumRandomConnectBalance("AUDIO", 0), false);
  assert.equal(hasMinimumRandomConnectBalance("VIDEO", -1), false);
  assert.equal(hasMinimumRandomConnectBalance("VIDEO", Number.NaN), false);
});
