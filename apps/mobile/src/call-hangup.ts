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
