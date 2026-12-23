import type { RandomConnectPricing } from "@uokay/contracts";

/** Random Connect's server-owned preview rates. Direct calls and rooms have no rate here. */
export const RANDOM_CONNECT_RATES_PER_MINUTE = Object.freeze({
  AUDIO: 10,
  VIDEO: 60,
});

export function getRandomConnectPricing(): RandomConnectPricing {
  return {
    scope: "RANDOM_CONNECT",
    unit: "DEMO_UCOINS_PER_MINUTE",
    ratesPerMinute: { ...RANDOM_CONNECT_RATES_PER_MINUTE },
    payer: "INITIATOR",
    billingEnabled: false,
    chargeCondition: "VERIFIED_MEDIA_CONNECTED",
    disabledReason: "MEDIA_CONNECTED_LIFECYCLE_UNVERIFIED",
  };
}

