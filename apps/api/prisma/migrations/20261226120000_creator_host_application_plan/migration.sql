ALTER TABLE "creator_applications" ADD COLUMN "hostNameKey" TEXT, ADD COLUMN "plannedRoomTitle" VARCHAR(100), ADD COLUMN "plannedRoomLanguage" VARCHAR(32), ADD COLUMN "plannedRoomPurpose" VARCHAR(500), ADD COLUMN "plannedRoomInterestIds" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
CREATE UNIQUE INDEX "creator_applications_hostNameKey_key" ON "creator_applications"("hostNameKey");
