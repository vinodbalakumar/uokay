/** Pure exact-binding predicate. It never uses stale heartbeat as Online and
 * never replaces the foreground rules; caller/peer/block/busy checked under locks. */
export type WaitingBinding = {
  enabled: boolean; providerReady: boolean; deliveryProven: boolean; now: number;
  expectedMode: "AUDIO" | "VIDEO"; receiverId: string; sessionId: string; installationId: string;
  lease: { userId: string; sessionId: string; installationId: string; waitingLeaseId: string | null; waitingMode: string | null; waitingTokenHash: string | null; issuedAt: number; expiresAt: number; revokedAt: number | null };
  registration: { userId: string; sessionId: string; installationId: string; tokenHash: string; updatedAt: number; authorized: boolean; sessionRevoked: boolean; sessionExpiresAt: number | null };
  receiver: { waitingLeaseId: string | null; waitingMode: string | null; waitingExpiresAt: number | null; activeAdult: boolean; manualOnline: boolean; modeAllowed: boolean };
};
export function validWaitingBinding(x: WaitingBinding): boolean {
  const { lease: l, registration: r, receiver: u, now } = x;
  return x.enabled && x.providerReady && x.deliveryProven && Number.isFinite(now) &&
    u.activeAdult && u.manualOnline && u.modeAllowed && r.authorized && !r.sessionRevoked &&
    (r.sessionExpiresAt === null || (Number.isFinite(r.sessionExpiresAt) && r.sessionExpiresAt > now)) &&
    l.revokedAt === null && Number.isFinite(l.issuedAt) && Number.isFinite(l.expiresAt) &&
    l.issuedAt <= now && l.expiresAt > now && l.expiresAt - l.issuedAt <= 30 * 60_000 &&
    l.userId === x.receiverId && r.userId === x.receiverId && r.sessionId === x.sessionId && l.sessionId === x.sessionId &&
    r.installationId === x.installationId && l.installationId === x.installationId &&
    !!l.waitingLeaseId && l.waitingLeaseId === u.waitingLeaseId && l.waitingMode === x.expectedMode && u.waitingMode === x.expectedMode &&
    u.waitingExpiresAt !== null && Number.isFinite(u.waitingExpiresAt) && u.waitingExpiresAt <= l.expiresAt &&
    !!l.waitingTokenHash && l.waitingTokenHash === r.tokenHash && Number.isFinite(r.updatedAt) && r.updatedAt <= l.issuedAt;
}

export function waitingRoomOriginFor(call: { receiverId: string | null; receiverWaitingLeaseId?: string | null; status: string }, viewerId: string): { waitingRoomOrigin?: true } {
  return call.receiverId === viewerId && !!call.receiverWaitingLeaseId && (call.status === "RINGING" || call.status === "ACTIVE") ? { waitingRoomOrigin: true } : {};
}