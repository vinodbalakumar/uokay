# Room chat data model

**Status:** Implemented for local development  
**Updated:** 2026-12-12  
**Schema source:** [`apps/api/prisma/schema.prisma`](../../apps/api/prisma/schema.prisma)  
**Migration:** [`20261212161308_room_chat`](../../apps/api/prisma/migrations/20261212161308_room_chat/migration.sql)

## Entity

| Table | Purpose | Important fields and constraints |
|---|---|---|
| `RoomMessage` | Plain text posted by a user in a live room | UUID `id`; `roomId` and `senderId` reference the room and account with cascade deletion; `body` is limited to 1000 database characters; `createdAt` is server generated; indexes support room history and sender history |

## Rules

- Only active accounts with an active membership in a live room may read or send messages.
- A block between the sender and any active room participant denies room chat access.
- The API trims text and accepts 1–1000 characters. Clients cannot select the sender or timestamp.
- Sending checks the room membership, live status, and blocked pairs in a serializable transaction so a concurrent room closure or block change cannot silently authorize a stale send.
- History returns the latest 50 messages in chronological order. The mobile client refreshes over authenticated HTTP polling.
- The mobile UI provides a report action for another member's message. Room chat does not transmit audio or video.
- This is plain text local data. Production retention, content filtering, moderation tooling, and encryption design are not implemented.

## API mapping

See [`GET/POST /rooms/:id/messages`](api-contracts.md) and `RoomMessage` in [`packages/contracts/src/index.ts`](../../packages/contracts/src/index.ts).
