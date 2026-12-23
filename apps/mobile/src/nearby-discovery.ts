import type { UserProfile } from "@uokay/contracts";

export type NearbyDiscoveryFilters = { languages?: readonly string[]; topics?: readonly string[] };

export type NearbyMatchScope = "CITY" | "STATE";
export type NearbyDiscoveryStatus = "READY" | "LOCATION_SHARING_DISABLED" | "GPS_LOCATION_UNAVAILABLE" | "NO_MATCHES";

/** Mirrors the authenticated API payload while the shared contract change is integrated. */
export type NearbyDiscoveryResponse = {
  status: NearbyDiscoveryStatus;
  matches: Array<{ profile: UserProfile; matchScope: NearbyMatchScope }>;
  languageFallback: UserProfile[];
};

export const NEARBY_DISCOVERY_PATH = "/api/v1/discovery/nearby";

export function buildNearbyDiscoveryPath(filters: NearbyDiscoveryFilters = {}, limit = 25, offset = 0): string {
  const pageSize = Number.isFinite(limit) ? Math.min(25, Math.max(1, Math.floor(limit))) : 25;
  const pageOffset = Number.isFinite(offset) ? Math.min(475, Math.max(0, Math.floor(offset))) : 0;
  const parameters: string[] = [];
  for (const [name, values] of [["languages", filters.languages], ["topics", filters.topics]] as const) {
    const added = new Set<string>();
    for (const rawValue of values ?? []) {
      const value = rawValue.trim();
      if (!value || added.has(value)) continue;
      added.add(value);
      parameters.push(`${name}=${encodeURIComponent(value)}`);
    }
  }
  parameters.push(`limit=${pageSize}`, `offset=${pageOffset}`);
  return `${NEARBY_DISCOVERY_PATH}?${parameters.join("&")}`;
}
