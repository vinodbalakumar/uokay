# Room trivia data model

**Status:** Implemented for local development  
**Updated:** 2026-12-12  
**Schema source:** [`apps/api/prisma/schema.prisma`](../../apps/api/prisma/schema.prisma)  
**Migrations:** [`20261212100000_room_trivia_game`](../../apps/api/prisma/migrations/20261212100000_room_trivia_game/migration.sql), [`20261212110000_room_trivia_teams_history`](../../apps/api/prisma/migrations/20261212110000_room_trivia_teams_history/migration.sql)

## Entities

| Table | Purpose | Important fields and constraints |
|---|---|---|
| `RoomGame` | One persisted trivia session in a live room | `roomId` owns the history; nullable unique `activeRoomId` permits only one active session per room while allowing later games; `status`, `roundNumber` (1–5), server-owned `roundEndsAt`, `completedAt`; cascades with room deletion |
| `RoomGamePlayer` | Snapshot of participants and team assignments when a game starts | Composite primary key `(gameId, userId)` prevents duplicate roster entries; `nickname` snapshots the display name; `teamNumber` is constrained to 1 or 2; `score` is a non-negative integer; cascades with game or user deletion |
| `RoomGameAnswer` | One answer per player per round | Unique `(gameId, roundNumber, userId)` rejects duplicate submissions; `optionIndex` is constrained to 0–3; `isCorrect` is computed by the API, never accepted from the client; composite foreign key requires the user to be in the game roster |

## Rules

- A host starts a game only in their live room. The active roster must contain 2–12 active room members and no blocked pair.
- The server owns a 25-second round deadline. Each rostered player may submit one option for each round before that deadline.
- Correct answers are worth one point. Scores and answer records are written transactionally.
- The server omits the correct option until everyone has answered or the server deadline has passed.
- Only the room host can advance a revealed round. The final advance completes the game and releases the active-room uniqueness key.
- Roster members are assigned alternately to two teams in join order. The API derives team totals and marks a winning team only after game completion; a tied score is represented as a draw by the client.
- Active room members can read the latest ten completed room games and their team results.
- Ending a room cancels its in-progress game. Game records are local development data and have no production retention policy yet.
- Trivia results are synchronized through authenticated HTTP polling. No microphone, camera, WebSocket, prize, credit, or payment path is involved.

## API mapping

See the [API contract inventory](api-contracts.md) and shared response types in `packages/contracts/src/index.ts`.
