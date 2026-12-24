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

/** Existing API accepts exact profile display names; category names/IDs are
 * not topics. Expand active master-data categories to those exact strings. */
export const DISCOVERY_FILTER_LIMIT = 20;
export function validDiscoveryFilterValue(value:string) {
  return value.trim().length>0 && value.trim().length<=32 && !/[\u0000-\u001f\u007f,]/.test(value);
}
export function categoryTopicNames(category:{interests:readonly {displayName:string;active?:boolean}[]}):string[] {
  const names=category.interests.filter(item=>item.active!==false).map(item=>item.displayName.trim());
  return names.every(validDiscoveryFilterValue)?[...new Set(names)]:[];
}
export function toggleDiscoveryCategory(values:readonly string[],names:readonly string[]):string[] {
  if (!names.length) return [...values];
  return names.every(name=>values.includes(name))
    ? values.filter(value=>!names.includes(value))
    : [...new Set([...values,...names])];
}
export function validDiscoverySelection(filters:RecommendedFilters) {
  return [filters.languages??[],filters.topics??[]].every(values=>values.length<=DISCOVERY_FILTER_LIMIT && values.every(validDiscoveryFilterValue));
}
export function discoveryFilterKey(userId:string,filters:RecommendedFilters) {
  return JSON.stringify([userId,[...new Set(filters.languages??[])].sort(),[...new Set(filters.topics??[])].sort()]);
}
type DiscoveryRequestToken={id:number;key:string;kind:"first"|"more"};
/** Supersede in-flight requests and pagination when the active selection changes.
 * An older response can never replace or append to a newer filter selection. */
export function createDiscoveryRequestGate() {
  let scope:string|null=null, first:DiscoveryRequestToken|null=null, more:DiscoveryRequestToken|null=null, sequence=0;
  return {
    beginFirst(key:string,quiet=false) {
      const changed=scope!==key;
      if(!changed && (first || (quiet && more))) return null;
      scope=key; more=null;
      first={id:++sequence,key,kind:"first"};
      return {token:first,changed};
    },
    beginMore(key:string) {
      if(scope!==key || first || more) return null;
      more={id:++sequence,key,kind:"more"};
      return more;
    },
    isCurrent(token:DiscoveryRequestToken) {
      return scope===token.key && (token.kind==="first"?first:more)?.id===token.id;
    },
    finish(token:DiscoveryRequestToken) {
      if(token.kind==="first" && first?.id===token.id) first=null;
      if(token.kind==="more" && more?.id===token.id) more=null;
    },
  };
}
