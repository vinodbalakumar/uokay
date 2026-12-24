// Keep foreground presentation independent of token registration and media.
// The only currently opted-in native event is favourite availability.
export type ForegroundPushState = { userId: string | null; favouriteAlertsEnabled: boolean };
export type ForegroundPushPermission = { granted: boolean; ios?: { allowsAlert?: boolean | null; allowsDisplayInNotificationCenter?: boolean | null } };
type ForegroundNotification = { request: { identifier: string; trigger: unknown; content: { title: string | null; body: string | null; data?: Record<string, unknown>; subtitle?: string | null; image?: string | null; attachments?: readonly unknown[]; categoryIdentifier?: string | null; interruptionLevel?: string; } } };
export type ForegroundBehavior = { shouldShowBanner: boolean; shouldShowList: boolean; shouldPlaySound: false; shouldSetBadge: false };
export const QUIET_FOREGROUND_BEHAVIOR: ForegroundBehavior = { shouldShowBanner: false, shouldShowList: false, shouldPlaySound: false, shouldSetBadge: false };
const DEDUP_MS = 60 * 60 * 1000;
const DEDUP_LIMIT = 256;

function object(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? value as Record<string, unknown> : null;
}
function exactFavouriteData(data: Record<string, unknown> | null | undefined): boolean {
  return Boolean(data && Object.keys(data).length === 2 && data.event === "FAVOURITE_AVAILABLE" && data.route === "favourites");
}
// Direct APNs provider sends top-level event/route. Expo iOS SDK serializes
// only userInfo.body as content.data, but preserves full raw push payload on
// trigger.payload. Accept only the exact generic provider envelope.
function directApnsFavouriteRoute(trigger: Record<string, unknown>): boolean {
  const envelope = object(trigger.payload);
  if (!envelope || Object.keys(envelope).length !== 3 || envelope.event !== "FAVOURITE_AVAILABLE" || envelope.route !== "favourites") return false;
  const aps = object(envelope.aps); const alert = object(aps?.alert);
  return Boolean(aps && Object.keys(aps).every(key => key === "alert" || key === "sound")
    && (aps.sound === undefined || aps.sound === "default") && alert && Object.keys(alert).length === 2
    && alert.title === "A favourite is available" && alert.body === "Someone you favourited is back online.");
}

export function isSafeFavouriteForegroundPayload(notification: ForegroundNotification): boolean {
  const { content, trigger, identifier } = notification.request;
  const push = object(trigger);
  const data = content.data;
  // Do not surface names, chat text, media, arbitrary titles, routes or payloads.
  return Boolean(identifier?.trim() && push?.type === "push"
    && content.title === "A favourite is available" && content.body === "Someone you favourited is back online."
    && (push.payload !== undefined ? directApnsFavouriteRoute(push) && (!data || exactFavouriteData(data)) : exactFavouriteData(data))
    && !content.subtitle && !content.image && !content.attachments?.length && !content.categoryIdentifier
    && (content.interruptionLevel === undefined || content.interruptionLevel === "active" || content.interruptionLevel === "passive"));
}

// FCM cold-start responses may contain SDK transport metadata in content.data
// rather than complete title/body. Preserve the established narrow route match
// for those responses; iOS direct APNs additionally needs the strict envelope.
export function opensFavouriteNotification(notification: ForegroundNotification): boolean {
  const { content, trigger } = notification.request;
  const push = object(trigger);
  if (push?.type !== "push") return false;
  return push.payload !== undefined ? isSafeFavouriteForegroundPayload(notification)
    : content.data?.event === "FAVOURITE_AVAILABLE" && content.data?.route === "favourites";
}

// Expo expects a decision in three seconds; fail closed before that deadline.
async function grantedWithinDeadline(readPermission: () => Promise<ForegroundPushPermission>, timeoutMs: number) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      Promise.resolve().then(readPermission).catch(() => null),
      new Promise<null>(resolve => { timer = setTimeout(() => resolve(null), timeoutMs); }),
    ]);
  } finally { if (timer !== undefined) clearTimeout(timer); }
}

export function createForegroundNotificationHandler(getState: () => ForegroundPushState, readPermission: () => Promise<ForegroundPushPermission>, options: { now?: () => number; timeoutMs?: number } = {}) {
  const now = options.now ?? Date.now;
  const seen = new Map<string, number>();
  return async (notification: ForegroundNotification): Promise<ForegroundBehavior> => {
    const initial = getState();
    if (!initial.userId || !initial.favouriteAlertsEnabled || !isSafeFavouriteForegroundPayload(notification)) return QUIET_FOREGROUND_BEHAVIOR;
    const permission = await grantedWithinDeadline(readPermission, options.timeoutMs ?? 1000);
    const current = getState();
    if (!permission?.granted || current.userId !== initial.userId || !current.favouriteAlertsEnabled) return QUIET_FOREGROUND_BEHAVIOR;
    const shouldShowBanner = permission.ios?.allowsAlert !== false;
    const shouldShowList = permission.ios?.allowsDisplayInNotificationCenter !== false;
    if (!shouldShowBanner && !shouldShowList) return QUIET_FOREGROUND_BEHAVIOR;
    const timestamp = now();
    for (const [key, expiry] of seen) if (expiry <= timestamp) seen.delete(key);
    const key = `${current.userId}:${notification.request.identifier}`;
    if (seen.has(key)) return QUIET_FOREGROUND_BEHAVIOR;
    while (seen.size >= DEDUP_LIMIT) { const oldest = seen.keys().next().value; if (oldest === undefined) break; seen.delete(oldest); }
    seen.set(key, timestamp + DEDUP_MS);
    // One OS presentation only: never synthesize a second local alert, badge,
    // sound or media attachment. On Android the SDK may suppress silent heads-up.
    return { shouldShowBanner, shouldShowList, shouldPlaySound: false, shouldSetBadge: false };
  };
}
