import type { InterestCatalogueEntry, LanguageCatalogueEntry } from "./services/api";

function normalized(value: string): string {
  return value.trim().toLocaleLowerCase();
}

export function resolveLanguageSelection(profileValues: readonly string[], catalogue: readonly LanguageCatalogueEntry[]): string[] {
  const values = new Set(profileValues.map(normalized));
  return catalogue.filter((entry) => [entry.id, entry.code, entry.englishName, entry.nativeName, ...(entry.aliases ?? [])].some((name) => values.has(normalized(name)))).map((entry) => entry.id);
}

export function resolveInterestSelection(profileValues: readonly string[], catalogue: readonly InterestCatalogueEntry[]): string[] {
  const values = new Set(profileValues.map(normalized));
  return catalogue.filter((entry) => [entry.id, entry.code, entry.displayName].some((name) => values.has(normalized(name)))).map((entry) => entry.id);
}

export function toggleSelectedId(selected: readonly string[], id: string): string[] {
  return selected.includes(id) ? selected.filter((selectedId) => selectedId !== id) : [...selected, id];
}

export function hasRequiredSelection(selected: readonly string[], minimum = 1): boolean {
  return selected.length >= minimum;
}
