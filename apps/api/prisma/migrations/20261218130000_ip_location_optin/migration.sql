CREATE TYPE "LocationSource" AS ENUM ('MANUAL', 'IP_GEOLOCATION');

ALTER TABLE "users"
  ADD COLUMN "autoLocationEnabled" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "showLocation" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "locationCity" VARCHAR(150),
  ADD COLUMN "locationState" VARCHAR(150),
  ADD COLUMN "locationCountry" VARCHAR(150),
  ADD COLUMN "locationCountryCode" VARCHAR(2),
  ADD COLUMN "locationSource" "LocationSource",
  ADD COLUMN "locationIsApproximate" BOOLEAN,
  ADD COLUMN "locationDetectedAt" TIMESTAMPTZ(3),
  ADD COLUMN "locationUpdatedAt" TIMESTAMPTZ(3);

-- Preserve existing user-entered public labels and their prior sharing choice.
-- New accounts still default to hidden; old public labels were already shown.
UPDATE "users"
SET "locationSource" = 'MANUAL', "showLocation" = true
WHERE NULLIF(BTRIM("locationName"), '') IS NOT NULL;
