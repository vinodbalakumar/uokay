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
    billingEnabled: false,
    chargeCondition: "VERIFIED_MEDIA_CONNECTED",
  };
}

/** One-minute threshold calculation only; billing and debits are not implemented here. */
export function hasMinimumRandomConnectBalance(mode: "AUDIO" | "VIDEO", balance: number): boolean {
  if (!Number.isSafeInteger(balance) || balance < 0) return false;
  return balance >= RANDOM_CONNECT_RATES_PER_MINUTE[mode];
}

