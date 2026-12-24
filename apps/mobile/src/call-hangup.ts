export type CallHangupStatus = "QUEUED" | "RINGING" | "ACTIVE" | "ENDED" | "CANCELLED" | "DECLINED" | "MISSED" | "FAILED";
export type CallDirection = "INCOMING" | "OUTGOING";

export function callHangupAction(status: CallHangupStatus, direction: CallDirection): "cancel" | "end" {
  return status === "QUEUED" || (status === "RINGING" && direction === "OUTGOING") ? "cancel" : "end";
}

/** Stop this device's media before signaling, and ignore responses for a call/session that is no longer current. */
export async function stopMediaBeforeCallSignal<T>(options: {
  stopLocalMedia: () => void | Promise<void>;
  signal: () => Promise<T>;
  isCurrent: () => boolean;
  onEnded: (result: T) => void;
  onFailure: (error: unknown) => void;
}): Promise<void> {
  try {
    await options.stopLocalMedia();
  } catch {
    // Signaling still needs to terminate the other participant's call.
  }
  try {
    const result = await options.signal();
    if (options.isCurrent()) options.onEnded(result);
  } catch (error) {
    if (options.isCurrent()) options.onFailure(error);
  }
}

/** Bound a pending cancellation's UI wait. The late network operation may still
 * complete: server cancellation is idempotent, and polling reconciles its state. */
export async function withCallSignalDeadline<T>(signal: () => Promise<T>, timeoutMs = 12_000): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([signal(), new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error("Call cancellation confirmation timed out.")), timeoutMs);
    })]);
  } finally { if (timer) clearTimeout(timer); }
}
