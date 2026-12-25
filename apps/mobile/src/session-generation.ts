export function createSessionGeneration() {
  let current = 0;
  return {
    capture: () => current,
    isCurrent: (generation: number) => generation === current,
    end: () => { current += 1; return current; },
  };
}

export function createSingleFlight<T>() {
  let pending: Promise<T> | null = null;
  return {
    run(operation: () => Promise<T>): Promise<T> {
      if (pending) return pending;
      const current = Promise.resolve().then(operation);
      pending = current;
      void current.then(
        () => { if (pending === current) pending = null; },
        () => { if (pending === current) pending = null; },
      );
      return current;
    },
    clear() { pending = null; },
  };
}

export async function handleRefreshFailure(
  gate: ReturnType<typeof createSessionGeneration>,
  generation: number,
  error: { statusCode: number; code: string },
  actions: { onSessionReplaced: () => Promise<void> | void; onUnauthorized: () => Promise<void> | void },
) {
  if (!gate.isCurrent(generation)) return;
  if (error.code === "SESSION_REPLACED") await actions.onSessionReplaced();
  // Deliver the revocation message before ending the generation. That keeps
  // the old-device notice visible while stale failures cannot clear a newer
  // account session.
  if (gate.isCurrent(generation) && error.statusCode === 401) await actions.onUnauthorized();
}

// Access tokens remain related only within the current local session.
// A delayed response from an old account must never refresh into a new one.
export function createAccessTokenFamily() {
  const known = new Set<string>();
  let current: string | null = null;
  return {
    remember(token: string) { known.add(token); current = token; },
    has(token: string | undefined) { return Boolean(token && known.has(token)); },
    latest(token: string | undefined) { return token && known.has(token) ? current ?? token : token; },
    clear() { known.clear(); current = null; },
  };
}