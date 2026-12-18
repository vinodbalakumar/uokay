ALTER TABLE "RoomGamePlayer" ADD COLUMN "teamNumber" INTEGER NOT NULL DEFAULT 1;

WITH ranked_players AS (
  SELECT "gameId", "userId", ROW_NUMBER() OVER (PARTITION BY "gameId" ORDER BY "joinedAt", "userId") AS position
  FROM "RoomGamePlayer"
)
UPDATE "RoomGamePlayer" AS player
SET "teamNumber" = CASE WHEN ranked_players.position % 2 = 1 THEN 1 ELSE 2 END
FROM ranked_players
WHERE player."gameId" = ranked_players."gameId" AND player."userId" = ranked_players."userId";

ALTER TABLE "RoomGamePlayer" ALTER COLUMN "teamNumber" DROP DEFAULT;
ALTER TABLE "RoomGamePlayer" ADD CONSTRAINT "RoomGamePlayer_teamNumber_check" CHECK ("teamNumber" IN (1, 2));
