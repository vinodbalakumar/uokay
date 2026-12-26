export interface PendingRoomRequestSnapshot {
  id: string;
  status: string;
}

/** Count only genuinely new pending request IDs after an initial server snapshot. */
export function newPendingRoomRequestCount(previous: ReadonlySet<string> | null, current: readonly PendingRoomRequestSnapshot[]): number {
  if (previous === null) return 0;
  let added = 0;
  for (const request of current) {
    if (request.status === "PENDING" && !previous.has(request.id)) added += 1;
  }
  return added;
}
