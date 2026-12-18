CREATE TYPE "RoomGameStatus" AS ENUM ('IN_PROGRESS', 'COMPLETED', 'CANCELLED');
CREATE TYPE "RoomGameKind" AS ENUM ('TRIVIA');

CREATE TABLE "RoomGame" (
    "id" UUID NOT NULL,
    "roomId" UUID NOT NULL,
    "activeRoomId" UUID,
    "kind" "RoomGameKind" NOT NULL DEFAULT 'TRIVIA',
    "status" "RoomGameStatus" NOT NULL DEFAULT 'IN_PROGRESS',
    "roundNumber" INTEGER NOT NULL DEFAULT 1,
    "roundEndsAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMP(3),
    CONSTRAINT "RoomGame_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "RoomGame_roundNumber_check" CHECK ("roundNumber" BETWEEN 1 AND 5),
    CONSTRAINT "RoomGame_activeRoom_check" CHECK ("activeRoomId" IS NULL OR "activeRoomId" = "roomId")
);

CREATE TABLE "RoomGamePlayer" (
    "gameId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "nickname" VARCHAR(32) NOT NULL,
    "score" INTEGER NOT NULL DEFAULT 0,
    "joinedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "RoomGamePlayer_pkey" PRIMARY KEY ("gameId", "userId"),
    CONSTRAINT "RoomGamePlayer_score_check" CHECK ("score" >= 0)
);

CREATE TABLE "RoomGameAnswer" (
    "id" UUID NOT NULL,
    "gameId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "roundNumber" INTEGER NOT NULL,
    "optionIndex" INTEGER NOT NULL,
    "isCorrect" BOOLEAN NOT NULL,
    "answeredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "RoomGameAnswer_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "RoomGameAnswer_round_check" CHECK ("roundNumber" BETWEEN 1 AND 5),
    CONSTRAINT "RoomGameAnswer_option_check" CHECK ("optionIndex" BETWEEN 0 AND 3),
    CONSTRAINT "RoomGameAnswer_gameId_roundNumber_userId_key" UNIQUE ("gameId", "roundNumber", "userId")
);

CREATE UNIQUE INDEX "RoomGame_activeRoomId_key" ON "RoomGame"("activeRoomId");
CREATE INDEX "RoomGame_roomId_createdAt_idx" ON "RoomGame"("roomId", "createdAt");
CREATE INDEX "RoomGamePlayer_userId_joinedAt_idx" ON "RoomGamePlayer"("userId", "joinedAt");
CREATE INDEX "RoomGameAnswer_gameId_roundNumber_answeredAt_idx" ON "RoomGameAnswer"("gameId", "roundNumber", "answeredAt");

ALTER TABLE "RoomGame" ADD CONSTRAINT "RoomGame_roomId_fkey" FOREIGN KEY ("roomId") REFERENCES "LiveRoom"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "RoomGamePlayer" ADD CONSTRAINT "RoomGamePlayer_gameId_fkey" FOREIGN KEY ("gameId") REFERENCES "RoomGame"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "RoomGamePlayer" ADD CONSTRAINT "RoomGamePlayer_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "RoomGameAnswer" ADD CONSTRAINT "RoomGameAnswer_gameId_fkey" FOREIGN KEY ("gameId") REFERENCES "RoomGame"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "RoomGameAnswer" ADD CONSTRAINT "RoomGameAnswer_gameId_userId_fkey" FOREIGN KEY ("gameId", "userId") REFERENCES "RoomGamePlayer"("gameId", "userId") ON DELETE CASCADE ON UPDATE CASCADE;
