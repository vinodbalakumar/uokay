import type { UserProfile } from "@uokay/contracts";
import type { FavouritesSnapshot } from "./favourites-store-core";
export const HOME_FAVOURITES_PREVIEW_LIMIT = 8;
export const HOME_FAVOURITES_MAX_AGE_MS = 60_000;
export type HomeFavouritesView = { kind: "loading" | "error" | "empty" | "ready"; items: UserProfile[] };

export function homeFavouritesView(snapshot: FavouritesSnapshot, userId: string, now: number): HomeFavouritesView {
  // Never show another session's rows, or show a failed/stale response as live.
  if (!userId || snapshot.userId !== userId) return { kind: "loading", items: [] };
  if (snapshot.error) return { kind: "error", items: [] };
  if (snapshot.loadedAt === null || snapshot.loading) return { kind: "loading", items: [] };
  if (now - snapshot.loadedAt > HOME_FAVOURITES_MAX_AGE_MS || now < snapshot.loadedAt)
    return { kind: snapshot.refreshing ? "loading" : "error", items: [] };
  const seen = new Set<string>();
  const items = snapshot.items.filter(profile => {
    if (profile.id === userId || seen.has(profile.id) || !snapshot.favouriteIds.has(profile.id)) return false;
    seen.add(profile.id); return true;
  }).slice(0, HOME_FAVOURITES_PREVIEW_LIMIT);
  return { kind: items.length ? "ready" : "empty", items };
}
