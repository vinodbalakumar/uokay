import type { AuthSession, UserProfile, FavouritesResponse } from "@uokay/contracts";
export type PeerPresenceSource = "discovery" | "favourites" | "history";
type PeerPresenceFields = Pick<UserProfile, "presence" | "online" | "audioCallsEnabled" | "videoCallsEnabled" | "callAvailability" | "offlineSinceAt" | "busyCallEstimate">;
export type PeerPresence = { source: PeerPresenceSource; startedAt: number; order: number; fields: PeerPresenceFields };
type PeerPresenceTicket = { userId: string; epoch: number; order: number; startedAt: number; source: PeerPresenceSource };
export const PEER_PRESENCE_MAX_AGE_MS = 45_000;
const UNKNOWN_FIELDS: PeerPresenceFields = { presence: "UNKNOWN", online: false, audioCallsEnabled: false, videoCallsEnabled: false, callAvailability: null, offlineSinceAt: null, busyCallEstimate: null };
const trustedStates = new Set(["AVAILABLE", "BUSY", "DO_NOT_DISTURB", "AWAY", "OFFLINE", "UNKNOWN"]);

function freshPeerObservation(observation: PeerPresence | undefined, now: number): observation is PeerPresence {
  return Boolean(observation && now >= observation.startedAt && now - observation.startedAt <= PEER_PRESENCE_MAX_AGE_MS);
}
export function peerPresenceAt(snapshot: FavouritesSnapshot, peerId: string, now = Date.now()): number | null {
  const observation = snapshot.peerPresence.get(peerId);
  return freshPeerObservation(observation, now) ? observation.startedAt : null;
}
export function withCanonicalPeerPresence(profile: UserProfile, snapshot: FavouritesSnapshot, now = Date.now(), authorized = true): UserProfile {
  const observation = snapshot.peerPresence.get(profile.id);
  const fields = authorized && freshPeerObservation(observation, now) ? observation.fields : UNKNOWN_FIELDS;
  return { ...profile, ...fields };
}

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
  peerPresence: ReadonlyMap<string, PeerPresence>;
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
  peerPresence: new Map(),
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
  private presenceOrder = 0;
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

  beginPresence(session: AuthSession, source: PeerPresenceSource): PeerPresenceTicket {
    return { userId: session.user.id, epoch: this.sessionEpoch, order: ++this.presenceOrder, startedAt: Date.now(), source };
  }

  private ticketCurrent(ticket: PeerPresenceTicket): boolean {
    return this.snapshot.userId === ticket.userId && this.sessionEpoch === ticket.epoch;
  }

  private updatedPresence(ticket: PeerPresenceTicket, profiles: readonly UserProfile[]): ReadonlyMap<string, PeerPresence> {
    const map = new Map(this.snapshot.peerPresence);
    if (Date.now() - ticket.startedAt > PEER_PRESENCE_MAX_AGE_MS) return map;
    for (const profile of profiles) {
      if (!profile.id || profile.id === ticket.userId) continue;
      const old = map.get(profile.id);
      if (old && old.order > ticket.order) continue;
      const presence = trustedStates.has(profile.presence) ? profile.presence : "UNKNOWN";
      // Older history endpoints intentionally report UNKNOWN if active call relations were
      // omitted. Preserve a still-fresh definitive observation from another authorized API.
      if (ticket.source === "history" && presence === "UNKNOWN" && freshPeerObservation(old, Date.now()) && old.source !== "history" && old.fields.presence !== "UNKNOWN") continue;
      const fields: PeerPresenceFields = presence === "UNKNOWN"
        ? UNKNOWN_FIELDS
        : {
          presence: presence === "AVAILABLE" && profile.online !== true ? "OFFLINE" : presence,
          online: profile.online === true && ["AVAILABLE", "BUSY", "DO_NOT_DISTURB"].includes(presence),
          audioCallsEnabled: profile.audioCallsEnabled === true,
          videoCallsEnabled: profile.videoCallsEnabled === true,
          callAvailability: profile.callAvailability ?? null,
          offlineSinceAt: profile.offlineSinceAt ?? null,
          busyCallEstimate: profile.busyCallEstimate ?? null,
        };
      map.set(profile.id, { source: ticket.source, startedAt: ticket.startedAt, order: ticket.order, fields });
    }
    return map;
  }
  recordPresence(ticket: PeerPresenceTicket, profiles: readonly UserProfile[]) {
    if (!this.ticketCurrent(ticket)) return;
    this.publish({ ...this.snapshot, peerPresence: this.updatedPresence(ticket, profiles) });
  }
  failPresence(ticket: PeerPresenceTicket) {
    if (!this.ticketCurrent(ticket)) return;
    // Invalidate only observations owned by this failed source. Never erase a later
    // successful observation from another endpoint or manufacture Offline.
    const map = new Map(this.snapshot.peerPresence);
    for (const [id, observation] of map) if (observation.source === ticket.source && observation.order <= ticket.order)
      map.set(id, { source: ticket.source, order: ticket.order, startedAt: ticket.startedAt, fields: UNKNOWN_FIELDS });
    this.publish({ ...this.snapshot, peerPresence: map });
  }
  expirePresence(now = Date.now()) {
    const current = this.snapshot.peerPresence;
    const map = new Map([...current].filter(([, observation]) => freshPeerObservation(observation, now)));
    if (map.size !== current.size) this.publish({ ...this.snapshot, peerPresence: map });
  }

  async load(session: AuthSession): Promise<void> {
    if (this.snapshot.userId !== session.user.id) return;
    const epoch = this.sessionEpoch;
    if (this.activeLoad && this.activeLoadUserId === session.user.id) return this.activeLoad;
    const revision = this.revision;
    const ticket = this.beginPresence(session, "favourites");
    const hasLoaded = this.snapshot.loadedAt !== null;
    this.publish({ ...this.snapshot, loading: !hasLoaded, refreshing: hasLoaded });
    this.activeLoadUserId = session.user.id;
    this.activeLoad = this.api.getFavourites(session).then((response) => {
      if (this.isCurrent(session, epoch) && revision === this.revision) {
        this.publish({ ...this.snapshot, items: response.items, favouriteIds: new Set(response.items.map((item) => item.id)), notifyWhenOnline: response.notifyWhenOnline, loadedAt: Date.now(), loading: false, refreshing: false, error: false, peerPresence: this.updatedPresence(ticket, response.items) });
      }
    }).catch(() => {
      if (this.isCurrent(session, epoch) && revision === this.revision) { this.failPresence(ticket); this.publish({ ...this.snapshot, loading: false, refreshing: false, error: true }); }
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
    this.publish({ ...this.snapshot, userId: session.user.id, notifyWhenOnline: result.enabled });
    return result.enabled;
  }

  private async refreshAfterMutation(session: AuthSession, epoch: number) {
    if (!this.isCurrent(session, epoch)) return;
    if (this.activeLoad) await this.activeLoad;
    if (!this.isCurrent(session, epoch)) return;
    const revision = this.revision;
    const ticket = this.beginPresence(session, "favourites");
    const response = await this.api.getFavourites(session);
    if (this.isCurrent(session, epoch) && revision === this.revision) {
      this.publish({ ...this.snapshot, items: response.items, favouriteIds: new Set(response.items.map((item) => item.id)), notifyWhenOnline: response.notifyWhenOnline, loadedAt: Date.now(), loading: false, refreshing: false, error: false, peerPresence: this.updatedPresence(ticket, response.items) });
    }
  }

  private publish(snapshot: FavouritesSnapshot) {
    this.snapshot = snapshot;
    for (const listener of this.listeners) listener();
  }
}
