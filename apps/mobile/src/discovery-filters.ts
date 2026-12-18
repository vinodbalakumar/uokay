export interface RecommendedFilters {
  languages?: readonly string[];
  topics?: readonly string[];
}

export function buildRecommendedQuery(filters: RecommendedFilters = {}): string {
  const parameters: string[] = [];
  appendValues(parameters, "languages", filters.languages);
  appendValues(parameters, "topics", filters.topics);
  return parameters.length ? `?${parameters.join("&")}` : "";
}

export function buildRecommendedPageQuery(filters: RecommendedFilters = {}, limit = 25, offset = 0): string {
  const pageSize = Number.isFinite(limit) ? Math.min(25, Math.max(1, Math.floor(limit))) : 25;
  const pageOffset = Number.isFinite(offset) ? Math.min(475, Math.max(0, Math.floor(offset))) : 0;
  const filtersQuery = buildRecommendedQuery(filters);
  return `${filtersQuery ? `${filtersQuery}&` : "?"}limit=${pageSize}&offset=${pageOffset}`;
}

function appendValues(parameters: string[], name: "languages" | "topics", values?: readonly string[]): void {
  const added = new Set<string>();
  for (const rawValue of values ?? []) {
    const value = rawValue.trim();
    if (!value || added.has(value)) continue;
    added.add(value);
    parameters.push(`${name}=${encodeURIComponent(value)}`);
  }
}

export function toggleFilterValue(values: readonly string[], selected: string): string[] {
  return values.includes(selected) ? values.filter((value) => value !== selected) : [...values, selected];
}
