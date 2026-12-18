import type { DiscoveryPreference, OnboardingGender } from "./services/api";

export const ONBOARDING_V2_STEP_COUNT = 6;
export const FALLBACK_MINIMUM_INTERESTS = 3;

export interface CatalogueChoice {
  id: string;
  code?: string;
  englishName?: string;
  nativeName?: string;
  displayName?: string;
  aliases?: readonly string[];
}

/** Resolve legacy display-name arrays and current IDs to the catalogue IDs. */
export function resolveCatalogSelection(values: readonly string[], choices: readonly CatalogueChoice[]): string[] {
  const selected = new Set(values.map((value) => value.trim().toLocaleLowerCase()).filter(Boolean));
  return choices.filter((choice) => [choice.id, choice.code, choice.englishName, choice.nativeName, choice.displayName, ...(choice.aliases ?? [])]
    .some((value) => value !== undefined && selected.has(value.trim().toLocaleLowerCase())))
    .map((choice) => choice.id);
}

export function defaultDiscoveryPreference(gender: OnboardingGender): DiscoveryPreference | null {
  if (gender === "MALE") return "WOMEN";
  if (gender === "FEMALE") return "MEN";
  return null;
}

export function isCatalogSelectionComplete(selectedIds: readonly string[], minimum = 1): boolean {
  return selectedIds.length >= minimum;
}

export function onboardingProgressPercent(step: number, stepCount = ONBOARDING_V2_STEP_COUNT): number {
  if (!Number.isFinite(step) || !Number.isFinite(stepCount) || stepCount <= 0) return 0;
  return Math.max(0, Math.min(100, Math.round((step / stepCount) * 100)));
}
