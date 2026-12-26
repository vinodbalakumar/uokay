// Incoming notification routing is a hint, never authority to answer or start a call.
type RemoteNotification = { request: { trigger: unknown; content: { data?: Record<string, unknown> } } };
function record(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? value as Record<string, unknown> : null;
}
export function incomingCallNotificationId(notification: RemoteNotification): string | null {
  const trigger = record(notification.request.trigger);
  if (trigger?.type !== "push") return null;
  const payload = trigger.payload !== undefined ? record(trigger.payload) : record(notification.request.content.data);
  if (!payload || payload.event !== "INCOMING_CALL" || payload.route !== "call") return null;
  const id = payload.callId;
  return typeof id === "string" && /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(id) ? id : null;
}
export function canOpenIncomingCall(requestedId: string, requestedUserId: string, activeUserId: string | null | undefined, current: { id: string; status: string; direction?: string } | null | undefined): boolean {
  return requestedUserId === activeUserId && current?.id === requestedId && current.status === "RINGING" && current.direction === "INCOMING";
}
export function authorizedNativePushEvents(favourite: boolean, incoming: boolean): Array<"FAVOURITE_AVAILABLE" | "INCOMING_CALL"> {
  return [...(favourite ? ["FAVOURITE_AVAILABLE" as const] : []), ...(incoming ? ["INCOMING_CALL" as const] : [])];
}
