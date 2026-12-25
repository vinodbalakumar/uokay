import { Logger } from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import { RoomServiceClient } from "livekit-server-sdk";
import { configuration } from "./config.js";
import { configuredQaRtcPair } from "./qa-rtc-pair.js";

export type CallMediaRoom = { id: string; provider: string; initiatorId: string; receiverId: string | null };
const roomSelect = { id: true, provider: true, initiatorId: true, receiverId: true } as const;
const logger = new Logger("CallMediaCleanup");

function isManagedLiveKitRoom(room: CallMediaRoom): boolean {
  if (room.provider !== "LIVEKIT_LOCAL") return false;
  if (!configuration.livekitQaPairEnabled) return true;
  const pair = configuredQaRtcPair();
  return Boolean(pair && room.receiverId && room.initiatorId !== room.receiverId
    && pair.includes(room.initiatorId) && pair.includes(room.receiverId));
}

export function liveKitCallMediaConfigured(): boolean {
  if (configuration.livekitQaPairEnabled) return configuredQaRtcPair() !== null;
  return configuration.rtcProvider === "livekit-local" && Boolean(configuration.livekitUrl && configuration.livekitApiKey && configuration.livekitApiSecret);
}

/** Return exactly the committed rows that changed, rather than querying a racy snapshot. */
export async function terminateCallsAndCollectMedia(
  tx: Pick<Prisma.TransactionClient, "callSession">,
  where: Prisma.CallSessionWhereInput,
  data: Prisma.CallSessionUpdateManyMutationInput,
): Promise<CallMediaRoom[]> {
  const updateData = data.status === "ENDED"
    ? { ...data, initiatorProviderPresent: false, receiverProviderPresent: false }
    : data;
  if (!liveKitCallMediaConfigured()) {
    await tx.callSession.updateMany({ where, data: updateData });
    return [];
  }
  const changed = await tx.callSession.updateManyAndReturn({ where, data: updateData, select: roomSelect });
  return changed.filter(isManagedLiveKitRoom);
}

/**
 * Disconnect both participants and delete the call room after the database transition commits.
 * revokeTokenTs is best-effort; self-hosted LiveKit may still accept previously issued JWTs
 * until they expire, especially if room auto-creation is enabled. Do not treat this as full
 * token revocation or claim that a successful API end proves media disconnection.
 */
export async function closeLiveKitCallRooms(rooms: CallMediaRoom[]): Promise<void> {
  if (!rooms.length || !liveKitCallMediaConfigured()) return;
  const url = (configuration.livekitControlUrl || configuration.livekitUrl!).replace(/^wss:/i, "https:").replace(/^ws:/i, "http:");
  const service = new RoomServiceClient(url, configuration.livekitApiKey, configuration.livekitApiSecret, { requestTimeout: 3 });
  await Promise.all([...new Map(rooms.filter(isManagedLiveKitRoom).map((row) => [row.id, row])).values()].map(async (room) => {
    const revokeTokenTs = BigInt(Math.floor(Date.now() / 1000) + 1);
    await Promise.allSettled([room.initiatorId, room.receiverId].filter((id): id is string => id !== null).map((identity) =>
      service.removeParticipant(room.id, identity, { revokeTokenTs }),
    ));
    try { await service.deleteRoom(room.id); }
    catch (error) {
      // Missing means no active media room exists. Never log tokens, identities or request bodies.
      if (!(typeof error === "object" && error !== null && "status" in error && error.status === 404)) {
        logger.warn("LiveKit call room cleanup was not confirmed.");
      }
    }
  }));
}
