import { useSyncExternalStore } from "react";
import type { AuthSession } from "@uokay/contracts";
import { addFavourite, getFavourites, removeFavourite, updateFavouriteOnlinePreference } from "./services/api";

import { EMPTY_SNAPSHOT, FavouritesStore, type FavouritesSnapshot } from "./favourites-store-core";
export type { FavouritesSnapshot } from "./favourites-store-core";

export const favouritesStore = new FavouritesStore({ getFavourites, addFavourite, removeFavourite, updateFavouriteOnlinePreference });

export function useFavouritesStore(session: AuthSession | null): FavouritesSnapshot {
  const snapshot = useSyncExternalStore(favouritesStore.subscribe, favouritesStore.getSnapshot, favouritesStore.getSnapshot);
  if (!session) return EMPTY_SNAPSHOT;
  return snapshot.userId === session.user.id ? snapshot : { ...EMPTY_SNAPSHOT, userId: session.user.id };
}
