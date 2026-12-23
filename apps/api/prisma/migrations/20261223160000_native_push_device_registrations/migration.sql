CREATE TYPE "NativePushProvider" AS ENUM ('FCM', 'APNS');
CREATE TYPE "NativePushEnvironment" AS ENUM ('DEVELOPMENT', 'PRODUCTION');
CREATE TYPE "NativePushEvent" AS ENUM ('FAVOURITE_AVAILABLE', 'INCOMING_CALL', 'SESSION_REPLACED');

CREATE TABLE "native_push_registrations" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "sessionId" UUID NOT NULL,
    "installationId" UUID NOT NULL,
    "provider" "NativePushProvider" NOT NULL,
    "environment" "NativePushEnvironment" NOT NULL,
    "authorizedEvents" "NativePushEvent"[] NOT NULL DEFAULT ARRAY[]::"NativePushEvent"[],
    "tokenHash" CHAR(64) NOT NULL,
    "tokenCiphertext" TEXT NOT NULL,
    "tokenNonce" VARCHAR(32) NOT NULL,
    "tokenTag" VARCHAR(32) NOT NULL,
    "encryptionVersion" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "native_push_registrations_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "native_push_registrations_tokenHash_key" ON "native_push_registrations"("tokenHash");
CREATE UNIQUE INDEX "native_push_registrations_userId_installationId_provider_environment_key"
    ON "native_push_registrations"("userId", "installationId", "provider", "environment");
CREATE INDEX "native_push_registrations_userId_sessionId_idx" ON "native_push_registrations"("userId", "sessionId");
CREATE INDEX "native_push_registrations_sessionId_idx" ON "native_push_registrations"("sessionId");

ALTER TABLE "native_push_registrations"
    ADD CONSTRAINT "native_push_registrations_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "native_push_registrations"
    ADD CONSTRAINT "native_push_registrations_sessionId_fkey"
    FOREIGN KEY ("sessionId") REFERENCES "refresh_sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;
