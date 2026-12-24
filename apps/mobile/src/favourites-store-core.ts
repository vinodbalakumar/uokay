import type { AuthSession, UserProfile, FavouritesResponse } from "@uokay/contracts";
type FavouritesApi = {
  getFavourites: (session: AuthSession) => Promise<FavouritesResponse>;
  addFavourite: (session: AuthSession, userId: string) => Promise<{ added: boolean; alreadyAdded: boolean }>;
  removeFavourite: (session: AuthSession, userId: string) => Promise<{ removed: boolean; alreadyRemoved: boolean }>;
  updateFavouriteOnlinePreference: (session: AuthSession, enabled: boolean) => Promise<{ enabled: boolean }>;
};

export interface FavouritesSnapshot {
  userId: string | null;
  items: UserProfile[];
  favouriteIds: ReadonlySet<string>;
  notifyWhenOnline: boolean;
  loading: boolean;
  refreshing: boolean;
  error: boolean;
  loadedAt: number | null;
}

export const EMPTY_SNAPSHOT: FavouritesSnapshot = {
  userId: null,
  items: [],
  favouriteIds: new Set(),
  notifyWhenOnline: false,
  loading: false,
  refreshing: false,
  error: false,
  loadedAt: null,
};

export class FavouritesStore {
  private readonly api: FavouritesApi;
  constructor(api: FavouritesApi) { this.api = api; }
  private snapshot = EMPTY_SNAPSHOT;
  private listeners = new Set<() => void>();
  private activeLoad: Promise<void> | null = null;
  private activeLoadUserId: string | null = null;
  private revision = 0;
  private sessionEpoch = 0;
  private changingIds = new Set<string>();

  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => this.listeners.delete(listener); };
  getSnapshot = () => this.snapshot;

  setActiveUser(userId: string | null) {
    if (this.snapshot.userId === userId) return;
    ++this.sessionEpoch;
    ++this.revision;
    this.activeLoad = null;
    this.activeLoadUserId = null;
    this.changingIds = new Set();
    this.publish({ ...EMPTY_SNAPSHOT, userId });
  }

  private isCurrent(session: AuthSession, epoch: number) {
    return this.snapshot.userId === session.user.id && this.sessionEpoch === epoch;
  }

  async load(session: AuthSession): Promise<void> {
    if (this.snapshot.userId !== session.user.id) return;
    const epoch = this.sessionEpoch;
    if (this.activeLoad && this.activeLoadUserId === session.user.id) return this.activeLoad;
    const revision = this.revision;
    const hasLoaded = this.snapshot.loadedAt !== null;
    this.publish({ ...this.snapshot, loading: !hasLoaded, refreshing: hasLoaded });
    this.activeLoadUserId = session.user.id;
    this.activeLoad = this.api.getFavourites(session).then((response) => {
      if (this.isCurrent(session, epoch) && revision === this.revision) {
        this.publish({ ...this.snapshot, items: response.items, favouriteIds: new Set(response.items.map((item) => item.id)), notifyWhenOnline: response.notifyWhenOnline, loadedAt: Date.now(), loading: false, refreshing: false, error: false });
      }
    }).catch(() => {
      if (this.isCurrent(session, epoch) && revision === this.revision) this.publish({ ...this.snapshot, loading: false, refreshing: false, error: true });
    }).finally(() => {
      if (this.isCurrent(session, epoch) && this.activeLoadUserId === session.user.id) { this.activeLoad = null; this.activeLoadUserId = null; }
    });
    return this.activeLoad;
  }

  async add(session: AuthSession, userId: string): Promise<{ added: boolean; alreadyAdded: boolean }> {
    const epoch = this.sessionEpoch;
    if (!this.isCurrent(session, epoch)) throw new Error("Favourite session changed.");
    if (this.changingIds.has(userId)) return { added: false, alreadyAdded: this.snapshot.favouriteIds.has(userId) };
    this.changingIds.add(userId);
    try {
      const result = await this.api.addFavourite(session, userId);
      if (!this.isCurrent(session, epoch)) throw new Error("Favourite session changed.");
      this.revision += 1;
      await this.refreshAfterMutation(session, epoch);
      if (!this.isCurrent(session, epoch)) throw new Error("Favourite session changed.");
      if (!this.snapshot.favouriteIds.has(userId)) throw new Error("Favourite update could not be confirmed.");
      return result;
    } catch (error) {
      if (this.isCurrent(session, epoch)) {
        this.revision += 1;
        await this.load(session);
      }
      throw error;
    } finally { if (this.isCurrent(session, epoch)) this.changingIds.delete(userId); }
  }

  async remove(session: AuthSession, userId: string): Promise<{ removed: boolean; alreadyRemoved: boolean }> {
    const epoch = this.sessionEpoch;
    if (!this.isCurrent(session, epoch)) throw new Error("Favourite session changed.");
    if (this.changingIds.has(userId)) return { removed: false, alreadyRemoved: false };
    this.changingIds.add(userId);
    try {
      const result = await this.api.removeFavourite(session, userId);
      if (!this.isCurrent(session, epoch)) throw new Error("Favourite session changed.");
      this.revision += 1;
      await this.refreshAfterMutation(session, epoch);
      if (!this.isCurrent(session, epoch)) throw new Error("Favourite session changed.");
      if (this.snapshot.favouriteIds.has(userId)) throw new Error("Favourite removal could not be confirmed.");
      return result;
    } catch (error) {
      if (this.isCurrent(session, epoch)) {
        this.revision += 1;
        await this.load(session);
      }
      throw error;
    } finally { if (this.isCurrent(session, epoch)) this.changingIds.delete(userId); }
  }

  async setNotifyWhenOnline(session: AuthSession, enabled: boolean): Promise<boolean> {
    const epoch = this.sessionEpoch;
    if (!this.isCurrent(session, epoch)) throw new Error("Favourite session changed.");
    const result = await this.api.updateFavouriteOnlinePreference(session, enabled);
    if (!this.isCurrent(session, epoch)) throw new Error("Favourite session changed.");
    this.revision += 1;
    this.publish({ ...this.snapshot, userId: session.user.id, notifyWhenOnline: result.enabled, error: false });
    return result.enabled;
  }

  private async refreshAfterMutation(session: AuthSession, epoch: number) {
    if (!this.isCurrent(session, epoch)) return;
    if (this.activeLoad) await this.activeLoad;
    if (!this.isCurrent(session, epoch)) return;
    const revision = this.revision;
    const response = await this.api.getFavourites(session);
    if (this.isCurrent(session, epoch) && revision === this.revision) {
      this.publish({ ...this.snapshot, items: response.items, favouriteIds: new Set(response.items.map((item) => item.id)), notifyWhenOnline: response.notifyWhenOnline, loadedAt: Date.now(), loading: false, refreshing: false, error: false });
    }
  }

  private publish(snapshot: FavouritesSnapshot) {
    this.snapshot = snapshot;
    for (const listener of this.listeners) listener();
  }
}

