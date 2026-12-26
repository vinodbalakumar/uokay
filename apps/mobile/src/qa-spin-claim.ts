import type { SpinClaimRecoveryStore } from "./spin-claim-recovery";

export function isQaSpinEmptyRejection(error: unknown): boolean {
  if(!error || typeof error !== "object") return false;
  const {code,statusCode}=error as {code?:unknown;statusCode?:unknown};
  return statusCode===409 && code==="QA_TEST_SPIN_EMPTY";
}
export function qaSpinClaimStorageKey(userId: string) { return "uokay.qa.spin.claim." + userId; }
export async function readQaSpinClaim(store: SpinClaimRecoveryStore, userId: string): Promise<string | null> {
  const raw=await store.getItemAsync(qaSpinClaimStorageKey(userId));
  if (!raw) return null;
  const previous=JSON.parse(raw) as { key?: unknown; detail?: unknown };
  if (typeof previous.key !== "string" || !previous.key || previous.detail !== "test-animation")
    throw new Error("An earlier video spin could not be recovered. Retry without starting another claim.");
  return previous.key;
}
export async function executeQaSpinClaim<T>(
  store: SpinClaimRecoveryStore, userId: string, createKey: () => string,
  claim: (key: string) => Promise<T>, confirm: (result: T) => boolean,
): Promise<T> {
  // Preserve the exact storage format from prior app builds.
  const storage=qaSpinClaimStorageKey(userId);
  const key=await readQaSpinClaim(store,userId) ?? createKey();
  await store.setItemAsync(storage,JSON.stringify({key,detail:"test-animation"}));
  let result: T;
  try { result=await claim(key); }
  catch(error) {
    if(isQaSpinEmptyRejection(error)) await store.deleteItemAsync(storage);
    throw error;
  }
  if (!confirm(result)) throw new Error("Video spin result unavailable. Retry this spin.");
  // A network failure or delete failure conserves this idempotency key.
  await store.deleteItemAsync(storage);
  return result;
}
