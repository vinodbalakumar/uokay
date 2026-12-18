# Room speaking request model

**Status:** Implemented for local development  
**Updated:** 2026-12-12  
**Schema source:** [`apps/api/prisma/schema.prisma`](../../apps/api/prisma/schema.prisma)  
**Migration:** [`20261212162341_room_speaker_requests`](../../apps/api/prisma/migrations/20261212162341_room_speaker_requests/migration.sql)

## Entity

| Table | Purpose | Important fields and constraints |
|---|---|---|
| `RoomSpeakerRequest` | Current listener request for a speaking slot in a room | UUID `id`; `roomId` and `userId` reference room/account with cascade deletion; unique `(roomId, userId)` ensures one current request per listener/room; enum `status` tracks pending, accepted, declined, or cancelled; `createdAt` and `updatedAt` track request lifecycle |

## Rules

- Only an active listener in a live room can request to speak. Hosts and existing speakers cannot enter the queue.
- A listener can have one pending request per room. They may cancel it, or renew after cancellation/decline.
- Only the room host can read the pending queue, approve, or decline a request. A listener can read and cancel only their own request.
- Approval transactionally checks the room is still live, the requester is still an active listener, blocked-pair rules, and the six-speaker cap including the host. It then promotes the requester and marks the request accepted.
- Leaving the room cancels a pending request. Ending the room cancels every pending request.
- Approval changes simulated room role only. It does not request microphone permission or transmit audio.

## API mapping

See the speaker-request routes in [`api-contracts.md`](api-contracts.md) and the shared `RoomSpeakerRequest` type in [`packages/contracts/src/index.ts`](../../packages/contracts/src/index.ts).
