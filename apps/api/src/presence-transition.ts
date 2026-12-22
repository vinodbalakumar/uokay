export interface PresenceSnapshot {
  presencePreference: "ONLINE" | "OFFLINE" | "DO_NOT_DISTURB" | "AWAY";
  lastSeenAt: Date | null;
  offlineSinceAt: Date | null;
}

const PRESENCE_TTL_MS = 5 * 60 * 1000;

/** Stable id for one server-observed offline interval, or null while online. */
export function offlineTransitionKey(snapshot: PresenceSnapshot, now = new Date()): string | null {
  const lastSeen = snapshot.lastSeenAt?.getTime() ?? Number.NEGATIVE_INFINITY;
  const disconnectedAt = snapshot.offlineSinceAt?.getTime();
  const explicitOffline = Number.isFinite(disconnectedAt) && disconnectedAt! >= lastSeen;
  const staleHeartbeat = !Number.isFinite(lastSeen) || lastSeen <= now.getTime() - PRESENCE_TTL_MS;
  const hiddenByPreference = snapshot.presencePreference === "OFFLINE";
  if (!explicitOffline && !staleHeartbeat && !hiddenByPreference) return null;
  const sourceTimestamp = Number.isFinite(disconnectedAt) && disconnectedAt! >= lastSeen
    ? disconnectedAt!
    : Number.isFinite(lastSeen) ? lastSeen : 0;
  return `${snapshot.presencePreference}:${sourceTimestamp}`;
}
