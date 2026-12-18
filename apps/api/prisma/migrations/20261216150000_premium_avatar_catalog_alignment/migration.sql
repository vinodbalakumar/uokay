BEGIN;

-- Only these supplied premium portrait files are bundled in this mobile release.
-- Keep the remaining seeded catalog rows for auditability, but hide them until
-- their matching approved artwork is available in the app bundle.
UPDATE "avatar_master"
SET "isActive" = false
WHERE "id" IN (
  'uokay-avatar-female-11', 'uokay-avatar-female-12', 'uokay-avatar-female-13', 'uokay-avatar-female-14', 'uokay-avatar-female-15',
  'uokay-avatar-female-16', 'uokay-avatar-female-17', 'uokay-avatar-female-18', 'uokay-avatar-female-19', 'uokay-avatar-female-20',
  'uokay-avatar-female-21', 'uokay-avatar-female-22', 'uokay-avatar-female-23', 'uokay-avatar-female-24', 'uokay-avatar-female-25',
  'uokay-avatar-male-11', 'uokay-avatar-male-12', 'uokay-avatar-male-13', 'uokay-avatar-male-14', 'uokay-avatar-male-15',
  'uokay-avatar-male-16', 'uokay-avatar-male-17', 'uokay-avatar-male-18', 'uokay-avatar-male-19', 'uokay-avatar-male-20',
  'uokay-avatar-male-21', 'uokay-avatar-male-22', 'uokay-avatar-male-23', 'uokay-avatar-male-24', 'uokay-avatar-male-25'
);

-- Repoint only assignments that now reference unavailable artwork. Uploaded
-- profile photos are stored independently and are deliberately left untouched.
UPDATE "users" AS u
SET "defaultAvatarId" = (
  SELECT a."id"
  FROM "avatar_master" AS a
  WHERE a."isActive" = true
    AND a."genderCategory" = CASE
      WHEN u."gender" = 'FEMALE'::"UserGender" THEN 'FEMALE'::"AvatarGenderCategory"
      WHEN u."gender" = 'MALE'::"UserGender" THEN 'MALE'::"AvatarGenderCategory"
      ELSE 'NEUTRAL'::"AvatarGenderCategory"
    END
  ORDER BY random(), a."sortOrder", a."id"
  LIMIT 1
)
WHERE u."status" = 'ACTIVE'::"AccountStatus"
  AND (u."dateOfBirth" IS NULL OR u."dateOfBirth" <= CURRENT_DATE - INTERVAL '18 years')
  AND (u."defaultAvatarId" IS NULL OR NOT EXISTS (
    SELECT 1 FROM "avatar_master" AS current
    WHERE current."id" = u."defaultAvatarId" AND current."isActive" = true
  ))
  AND EXISTS (
    SELECT 1 FROM "avatar_master" AS available
    WHERE available."isActive" = true
      AND available."genderCategory" = CASE
        WHEN u."gender" = 'FEMALE'::"UserGender" THEN 'FEMALE'::"AvatarGenderCategory"
        WHEN u."gender" = 'MALE'::"UserGender" THEN 'MALE'::"AvatarGenderCategory"
        ELSE 'NEUTRAL'::"AvatarGenderCategory"
      END
  );

COMMIT;
