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

/** A server 409 with a known pre-award rejection proves this key did not credit anything.
 * Transport/storage/unknown errors remain ambiguous and must retain the key. */
export class SpinClaimRejectedError extends Error {
  readonly statusCode = 409;
  readonly code: string;
  constructor(code: string, cause: unknown) {
    super("Spin entitlement is no longer available.", { cause });
    this.name = "SpinClaimRejectedError";
    this.code = code;
  }
}

export function definitiveSpinRejection(error: unknown, codes: readonly string[]): string | null {
  if (!error || typeof error !== "object") return null;
  const { code, statusCode } = error as { code?: unknown; statusCode?: unknown };
  return statusCode === 409 && typeof code === "string" && codes.includes(code) ? code : null;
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
  const idempotencyKey = storedKey ?? currentKey ?? createKey();
  if (storedKey !== idempotencyKey) {
    try { await store.setItemAsync(storageKey, idempotencyKey); }
    catch (error) { throw new SpinClaimStorageError("write", error); }
  }
  let result: T;
  try { result = await claim(idempotencyKey); }
  catch (error) {
    const rejected = definitiveSpinRejection(error, ["SPIN_COOLDOWN", "SPIN_AD_GRANT_UNAVAILABLE"]);
    if (!rejected) throw error;
    try { await store.deleteItemAsync(storageKey); }
    catch (cause) { throw new SpinClaimStorageError("delete", cause); }
    throw new SpinClaimRejectedError(rejected, error);
  }
  // The server response confirms this key's one-time result. Retire it before
  // returning the receipt so status refreshes cannot replay a completed claim.
  try { await store.deleteItemAsync(storageKey); }
  catch (error) { throw new SpinClaimStorageError("delete", error); }
  return { idempotencyKey, result };
}

export function clearPendingSpinClaim(store: SpinClaimRecoveryStore, userId: string): Promise<void> {
  return store.deleteItemAsync(spinClaimStorageKey(userId));
}
