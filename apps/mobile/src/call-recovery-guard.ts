/** Never replace current call state with a stale recovery response. */
export function canApplyCallRecovery(input: {
  request: number;
  latestRequest: number;
  requestedUserId: string;
  activeUserId?: string;
  sameSnapshot: boolean;
  currentCallId?: string;
  locallyEndingId: string | null;
  terminalKeys: ReadonlySet<string>;
  previousEnded: boolean;
}): boolean {
  if (input.request !== input.latestRequest || input.requestedUserId !== input.activeUserId || !input.sameSnapshot) return false;
  if (input.currentCallId) {
    return input.locallyEndingId !== input.currentCallId && !input.terminalKeys.has(input.requestedUserId + ":" + input.currentCallId);
  }
  return !input.previousEnded;
}
