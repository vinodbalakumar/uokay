export interface SpinClaimRecoveryStore {
  getItemAsync(key: string): Promise<string | null>;
  setItemAsync(key: string, value: string): Promise<void>;
  deleteItemAsync(key: string): Promise<void>;
}

export class SpinClaimStorageError extends Error {
  readonly code = "SPIN_CLAIM_STORAGE_ERROR";
  readonly operation: "read" | "write" | "delete";

  constructor(operation: "read" | "write" | "delete", cause: unknown) {
    super(`Could not ${operation} the pending spin claim key.`, { cause });
    this.name = "SpinClaimStorageError";
    this.operation = operation;
  }
}

export function spinClaimStorageKey(userId: string): string {
  // Expo SecureStore keys are limited to letters, numbers, periods, hyphens, and underscores.
  return `spin-claim-recovery-${userId}`;
}

export function readPendingSpinClaimKey(store: SpinClaimRecoveryStore, userId: string): Promise<string | null> {
  return store.getItemAsync(spinClaimStorageKey(userId));
}

export async function executeRecoverableSpinClaim<T>(
  store: SpinClaimRecoveryStore,
  userId: string,
  currentKey: string | null,
  createKey: () => string,
  claim: (idempotencyKey: string) => Promise<T>,
): Promise<{ idempotencyKey: string; result: T }> {
  const storageKey = spinClaimStorageKey(userId);
  let storedKey: string | null;
  try { storedKey = await store.getItemAsync(storageKey); }
  catch (error) { throw new SpinClaimStorageError("read", error); }
  const idempotencyKey = currentKey ?? storedKey ?? createKey();
  if (storedKey !== idempotencyKey) {
    try { await store.setItemAsync(storageKey, idempotencyKey); }
    catch (error) { throw new SpinClaimStorageError("write", error); }
  }
  const result = await claim(idempotencyKey);
  // The server response confirms this key's one-time result. Retire it before
  // returning the receipt so status refreshes cannot replay a completed claim.
  try { await store.deleteItemAsync(storageKey); }
  catch (error) { throw new SpinClaimStorageError("delete", error); }
  return { idempotencyKey, result };
}

export function clearPendingSpinClaim(store: SpinClaimRecoveryStore, userId: string): Promise<void> {
  return store.deleteItemAsync(spinClaimStorageKey(userId));
}
