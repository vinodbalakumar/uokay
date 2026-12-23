import assert from "node:assert/strict";
import test from "node:test";
import { getRandomConnectPricing } from "../src/call-pricing.ts";

test("Random Connect pricing is initiator-scoped and explicitly disabled without verified media lifecycle", () => {
  assert.deepEqual(getRandomConnectPricing(), {
    scope: "RANDOM_CONNECT",
    unit: "DEMO_UCOINS_PER_MINUTE",
    ratesPerMinute: { AUDIO: 10, VIDEO: 60 },
    payer: "INITIATOR",
    billingEnabled: false,
    chargeCondition: "VERIFIED_MEDIA_CONNECTED",
    disabledReason: "MEDIA_CONNECTED_LIFECYCLE_UNVERIFIED",
  });
  assert.equal("balance" in getRandomConnectPricing(), false);
});
