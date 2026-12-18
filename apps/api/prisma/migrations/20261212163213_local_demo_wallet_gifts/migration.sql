-- CreateTable
CREATE TABLE "DemoCreditGrant" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "credits" INTEGER NOT NULL DEFAULT 100,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DemoCreditGrant_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VirtualGift" (
    "id" UUID NOT NULL,
    "roomId" UUID NOT NULL,
    "senderId" UUID NOT NULL,
    "recipientId" UUID NOT NULL,
    "idempotencyKey" VARCHAR(80) NOT NULL,
    "giftCode" VARCHAR(32) NOT NULL,
    "credits" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "VirtualGift_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "DemoCreditGrant_userId_key" ON "DemoCreditGrant"("userId");

-- CreateIndex
CREATE INDEX "VirtualGift_roomId_createdAt_idx" ON "VirtualGift"("roomId", "createdAt");

-- CreateIndex
CREATE INDEX "VirtualGift_senderId_createdAt_idx" ON "VirtualGift"("senderId", "createdAt");

-- CreateIndex
CREATE INDEX "VirtualGift_recipientId_createdAt_idx" ON "VirtualGift"("recipientId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "VirtualGift_senderId_idempotencyKey_key" ON "VirtualGift"("senderId", "idempotencyKey");

-- AddForeignKey
ALTER TABLE "DemoCreditGrant" ADD CONSTRAINT "DemoCreditGrant_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VirtualGift" ADD CONSTRAINT "VirtualGift_roomId_fkey" FOREIGN KEY ("roomId") REFERENCES "LiveRoom"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VirtualGift" ADD CONSTRAINT "VirtualGift_senderId_fkey" FOREIGN KEY ("senderId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VirtualGift" ADD CONSTRAINT "VirtualGift_recipientId_fkey" FOREIGN KEY ("recipientId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
