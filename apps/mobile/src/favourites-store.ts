import { useSyncExternalStore } from "react";
import type { AuthSession, UserProfile } from "@uokay/contracts";
import { addFavourite, getFavourites, removeFavourite, updateFavouriteOnlinePreference } from "./services/api";

export interface FavouritesSnapshot {
  userId: string | null;
  items: UserProfile[];
  favouriteIds: ReadonlySet<string>;
  notifyWhenOnline: boolean;
  loading: boolean;
  refreshing: boolean;
  error: boolean;
}

const EMPTY_SNAPSHOT: FavouritesSnapshot = {
  userId: null,
  items: [],
  favouriteIds: new Set(),
  notifyWhenOnline: false,
  loading: false,
  refreshing: false,
  error: false,
};

class FavouritesStore {
  private snapshot = EMPTY_SNAPSHOT;
  private listeners = new Set<() => void>();
  private activeLoad: Promise<void> | null = null;
  private activeLoadUserId: string | null = null;
  private revision = 0;
  private changingIds = new Set<string>();

  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => this.listeners.delete(listener); };
  getSnapshot = () => this.snapshot;

  async load(session: AuthSession): Promise<void> {
    if (this.snapshot.userId !== session.user.id) this.publish({ ...EMPTY_SNAPSHOT, userId: session.user.id });
    if (this.activeLoad && this.activeLoadUserId === session.user.id) return this.activeLoad;
    const revision = this.revision;
    const hasItems = this.snapshot.items.length > 0;
    this.publish({ ...this.snapshot, loading: !hasItems, refreshing: hasItems, error: false });
    this.activeLoadUserId = session.user.id;
    this.activeLoad = getFavourites(session).then((response) => {
      if (this.snapshot.userId === session.user.id && revision === this.revision) {
        this.publish({ ...this.snapshot, items: response.items, favouriteIds: new Set(response.items.map((item) => item.id)), notifyWhenOnline: response.notifyWhenOnline, loading: false, refreshing: false, error: false });
      }
    }).catch(() => {
      if (this.snapshot.userId === session.user.id && revision === this.revision) this.publish({ ...this.snapshot, loading: false, refreshing: false, error: true });
    }).finally(() => {
      if (this.activeLoadUserId === session.user.id) { this.activeLoad = null; this.activeLoadUserId = null; }
    });
    return this.activeLoad;
  }

  async add(session: AuthSession, userId: string): Promise<{ added: boolean; alreadyAdded: boolean }> {
    if (this.changingIds.has(userId)) return { added: false, alreadyAdded: this.snapshot.favouriteIds.has(userId) };
    this.changingIds.add(userId);
    try {
      const result = await addFavourite(session, userId);
      this.revision += 1;
      await this.refreshAfterMutation(session);
      if (!this.snapshot.favouriteIds.has(userId)) throw new Error("Favourite update could not be confirmed.");
      return result;
    } catch (error) {
      this.revision += 1;
      await this.load(session);
      throw error;
    } finally { this.changingIds.delete(userId); }
  }

  async remove(session: AuthSession, userId: string): Promise<{ removed: boolean; alreadyRemoved: boolean }> {
    if (this.changingIds.has(userId)) return { removed: false, alreadyRemoved: false };
    this.changingIds.add(userId);
    try {
      const result = await removeFavourite(session, userId);
      this.revision += 1;
      await this.refreshAfterMutation(session);
      if (this.snapshot.favouriteIds.has(userId)) throw new Error("Favourite removal could not be confirmed.");
      return result;
    } catch (error) {
      this.revision += 1;
      await this.load(session);
      throw error;
    } finally { this.changingIds.delete(userId); }
  }

  async setNotifyWhenOnline(session: AuthSession, enabled: boolean): Promise<boolean> {
    const result = await updateFavouriteOnlinePreference(session, enabled);
    this.revision += 1;
    this.publish({ ...this.snapshot, userId: session.user.id, notifyWhenOnline: result.enabled, error: false });
    return result.enabled;
  }

  private async refreshAfterMutation(session: AuthSession) {
    if (this.snapshot.userId !== session.user.id) this.publish({ ...EMPTY_SNAPSHOT, userId: session.user.id });
    if (this.activeLoad) await this.activeLoad;
    const revision = this.revision;
    const response = await getFavourites(session);
    if (this.snapshot.userId === session.user.id && revision === this.revision) {
      this.publish({ ...this.snapshot, items: response.items, favouriteIds: new Set(response.items.map((item) => item.id)), notifyWhenOnline: response.notifyWhenOnline, loading: false, refreshing: false, error: false });
    }
  }

  private publish(snapshot: FavouritesSnapshot) {
    this.snapshot = snapshot;
    for (const listener of this.listeners) listener();
  }
}

export const favouritesStore = new FavouritesStore();

export function useFavouritesStore(session: AuthSession | null): FavouritesSnapshot {
  const snapshot = useSyncExternalStore(favouritesStore.subscribe, favouritesStore.getSnapshot, favouritesStore.getSnapshot);
  if (!session) return EMPTY_SNAPSHOT;
  return snapshot.userId === session.user.id ? snapshot : { ...EMPTY_SNAPSHOT, userId: session.user.id };
}
