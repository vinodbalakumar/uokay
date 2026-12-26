export const SPIN_REWARD_BUDGET_WINDOW_MS = 24 * 60 * 60 * 1000;

export type SpinBudgetDecision = "available" | "disabled" | "reached";

/**
 * A claim is admitted only when the largest configured outcome still fits.
 * This conservative reservation avoids selecting an outcome and then failing
 * after the user has spun. The caller must hold the singleton config row lock
 * until the claim and ledger entry commit.
 */
export function spinBudgetDecision(usedCredits: number, maximumRewardCredits: number, budgetCredits: number): SpinBudgetDecision {
  if (!Number.isSafeInteger(budgetCredits) || budgetCredits <= 0) return "disabled";
  if (!Number.isSafeInteger(usedCredits) || usedCredits < 0
    || !Number.isSafeInteger(maximumRewardCredits) || maximumRewardCredits < 0) return "reached";
  return usedCredits + maximumRewardCredits <= budgetCredits ? "available" : "reached";
}
