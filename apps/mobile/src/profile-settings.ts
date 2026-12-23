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

/** Authenticated-owner-only locality; public locationName intentionally hides sharing-off data. */
export function formatPrivateDetectedLocation(profile: { autoLocationEnabled: boolean; locationSource: "IP_GEOLOCATION" | "DEVICE_GPS" | "DEVICE_REGION" | "MANUAL" | null; locationCity: string | null; locationState?: string | null; locationCountry: string | null }): string | null {
  if (!profile.autoLocationEnabled || !profile.locationSource || profile.locationSource === "MANUAL") return null;
  const parts = (profile.locationSource === "DEVICE_REGION" ? [profile.locationCountry] : [profile.locationCity, profile.locationState, profile.locationCountry])
    .map(part => part?.trim()).filter((part): part is string => Boolean(part));
  const label = [...new Map(parts.map(part => [part.toLocaleLowerCase(), part])).values()].join(", ");
  return label ? profile.locationSource === "DEVICE_REGION" ? "Estimated country (device region): " + label : label : null;
}

/** Resolve a best-effort lookup after the server confirms the opt-in was saved. */
export async function refreshSavedLocation<T extends { autoLocationEnabled: boolean }>(
  saved: T,
  refresh: () => Promise<T>,
): Promise<{ profile: T; result: "disabled" | "refreshed" | "unavailable" }> {
  if (!saved.autoLocationEnabled) return { profile: saved, result: "disabled" };
  try {
    return { profile: await refresh(), result: "refreshed" };
  } catch {
    // Consent and manual settings were already saved; a lookup outage does not
    // turn the successful write into a failed save or alter public sharing.
    return { profile: saved, result: "unavailable" };
  }
}
