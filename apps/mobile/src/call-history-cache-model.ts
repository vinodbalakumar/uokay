import type { CallHistoryItem, CallMode, CallStatus, UserProfile } from "@uokay/contracts";

export const CALL_HISTORY_CACHE_LIMIT = 30;

export type CachedCallHistoryRow = Pick<CallHistoryItem,
  "id" | "createdAt" | "direction" | "mode" | "status" | "startedAt" | "endedAt" | "connectedDurationSeconds" | "provider"
> & {
  participantId: string | null;
  participantNickname: string | null;
};

export function toCachedCallHistoryRows(items: CallHistoryItem[]): CachedCallHistoryRow[] {
  return [...items]
    .sort((left, right) => Date.parse(right.createdAt) - Date.parse(left.createdAt) || right.id.localeCompare(left.id))
    .slice(0, CALL_HISTORY_CACHE_LIMIT)
    .map((item) => ({
      id: item.id,
      createdAt: item.createdAt,
      direction: item.direction,
      mode: item.mode,
      status: item.status,
      startedAt: item.startedAt,
      endedAt: item.endedAt,
      connectedDurationSeconds: item.connectedDurationSeconds,
      provider: item.provider,
      participantId: item.participant?.id ?? null,
      participantNickname: item.participant?.nickname.slice(0, 60) ?? null,
    }));
}

export function fromCachedCallHistoryRows(rows: CachedCallHistoryRow[]): CallHistoryItem[] {
  return rows.flatMap((row) => {
    if (!row.id || !isValidDate(row.createdAt) || (row.direction !== "INCOMING" && row.direction !== "OUTGOING") || !isCallMode(row.mode) || !isCallStatus(row.status) || !isCallProvider(row.provider)) return [];
    const participant = row.participantId && row.participantNickname ? unavailableCachedProfile(row.participantId, row.participantNickname) : null;
    return [{
      id: row.id,
      createdAt: row.createdAt,
      direction: row.direction,
      mode: row.mode,
      status: row.status,
      startedAt: isValidNullableDate(row.startedAt) ? row.startedAt : null,
      endedAt: isValidNullableDate(row.endedAt) ? row.endedAt : null,
      connectedDurationSeconds: typeof row.connectedDurationSeconds === "number" && Number.isFinite(row.connectedDurationSeconds) && row.connectedDurationSeconds >= 0
        ? Math.floor(row.connectedDurationSeconds)
        : null,
      participant,
      provider: row.provider,
      interactionAllowed: false,
    }];
  });
}

function unavailableCachedProfile(id: string, nickname: string): UserProfile {
  return {
    id,
    nickname,
    age: null,
    presence: "OFFLINE",
    offlineSinceAt: null,
    avatarUrl: null,
    bio: null,
    languages: [],
    locationName: null,
    showLocation: false,
    interests: [],
    online: false,
    callAvailability: null,
    gender: null,
    audioCallsEnabled: false,
    videoCallsEnabled: false,
    defaultAvatarId: null,
    defaultAvatar: null,
  };
}

function isValidDate(value: string): boolean { return typeof value === "string" && Number.isFinite(Date.parse(value)); }
function isValidNullableDate(value: string | null): boolean { return value === null || isValidDate(value); }
function isCallMode(value: string): value is CallMode { return value === "AUDIO" || value === "VIDEO"; }
function isCallStatus(value: string): value is CallStatus { return ["QUEUED", "RINGING", "ACTIVE", "ENDED", "CANCELLED", "DECLINED", "MISSED", "FAILED"].includes(value); }
function isCallProvider(value: string): value is CallHistoryItem["provider"] { return value === "LOCAL_SIMULATION" || value === "LIVEKIT_LOCAL" || value === "AGORA"; }
