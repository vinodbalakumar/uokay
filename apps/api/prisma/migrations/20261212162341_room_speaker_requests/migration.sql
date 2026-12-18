-- CreateEnum
CREATE TYPE "RoomSpeakerRequestStatus" AS ENUM ('PENDING', 'ACCEPTED', 'DECLINED', 'CANCELLED');

-- CreateTable
CREATE TABLE "RoomSpeakerRequest" (
    "id" UUID NOT NULL,
    "roomId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "status" "RoomSpeakerRequestStatus" NOT NULL DEFAULT 'PENDING',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RoomSpeakerRequest_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "RoomSpeakerRequest_roomId_status_createdAt_idx" ON "RoomSpeakerRequest"("roomId", "status", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "RoomSpeakerRequest_roomId_userId_key" ON "RoomSpeakerRequest"("roomId", "userId");

-- AddForeignKey
ALTER TABLE "RoomSpeakerRequest" ADD CONSTRAINT "RoomSpeakerRequest_roomId_fkey" FOREIGN KEY ("roomId") REFERENCES "LiveRoom"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RoomSpeakerRequest" ADD CONSTRAINT "RoomSpeakerRequest_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
