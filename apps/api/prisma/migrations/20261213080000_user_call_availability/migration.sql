CREATE TYPE "CallAvailability" AS ENUM ('AUDIO', 'VIDEO');

ALTER TABLE "User" ADD COLUMN "callAvailability" "CallAvailability";
