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

export type NativePushRegistrationReceipt={registered:true;installationId:string;registrationId?:string};
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** The authenticated request path binds this install; the opaque row ID must
 * come from the server. Older servers acknowledge registration without an ID. */
export function nativePushRegistrationReceipt(response:unknown,installationId:string):NativePushRegistrationReceipt|null {
  const value=record(response);
  if(!uuid.test(installationId)||value?.registered!==true)return null;
  if(value.registrationId===undefined)return {registered:true,installationId};
  if(typeof value.registrationId!=="string"||!uuid.test(value.registrationId))return null;
  return {registered:true,installationId,registrationId:value.registrationId};
}

/** A bounded installation-local response gate. Account changes discard the
 * saved cold-start response; the initial signed-in restoration may consume it.
 * In-flight permission checks are invalidated with their effect generation. */
export function createNotificationResponseGate(now:()=>number=Date.now){
  let account:string|null=null, generation=0, everSignedIn=false, allowStored=true;
  const seen=new Map<string,number>();
  const current=(ticket:{account:string|null;generation:number})=>ticket.account===account&&ticket.generation===generation;
  return {
    enter(next:string|null){
      const changed=everSignedIn&&next!==account;
      if(changed)allowStored=false;
      account=next;if(next)everSignedIn=true;
      return {account,generation:++generation,readStored:!!next&&allowStored,clearStored:changed};
    },
    current,
    leave(ticket:{account:string|null;generation:number}){if(current(ticket))generation++;},
    claim(ticket:{account:string|null;generation:number},identifier:unknown){
      if(!current(ticket)||!ticket.account||typeof identifier!=="string"||!identifier.trim()||identifier.length>512)return false;
      const at=now();for(const [id,expiry] of seen)if(expiry<=at)seen.delete(id);
      if(seen.has(identifier))return false;
      while(seen.size>=256){const key=seen.keys().next().value;if(key===undefined)break;seen.delete(key);}
      seen.set(identifier,at+60*60_000);return true;
    },
  };
}
