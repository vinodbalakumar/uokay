BEGIN;

-- Activate only catalog rows whose matching 512px local artwork is bundled.
UPDATE "avatar_master" AS a
SET "assetKey" = v."assetKey", "isActive" = v."isActive"
FROM (VALUES
  ('uokay-avatar-female-01', 'uokay-avatar:female-01', true),
  ('uokay-avatar-female-02', 'uokay-avatar:female-02', true),
  ('uokay-avatar-female-03', 'uokay-avatar:female-03', true),
  ('uokay-avatar-female-04', 'uokay-avatar:female-04', true),
  ('uokay-avatar-female-05', 'uokay-avatar:female-05', true),
  ('uokay-avatar-female-06', 'uokay-avatar:female-06', true),
  ('uokay-avatar-female-07', 'uokay-avatar:female-07', true),
  ('uokay-avatar-female-08', 'uokay-avatar:female-08', true),
  ('uokay-avatar-female-09', 'uokay-avatar:female-09', true),
  ('uokay-avatar-female-10', 'uokay-avatar:female-10', true),
  ('uokay-avatar-female-11', 'uokay-avatar:female-11', true),
  ('uokay-avatar-female-12', 'uokay-avatar:female-12', true),
  ('uokay-avatar-female-13', 'uokay-avatar:female-13', true),
  ('uokay-avatar-female-14', 'uokay-avatar:female-14', true),
  ('uokay-avatar-female-15', 'uokay-avatar:female-15', true),
  ('uokay-avatar-female-16', 'uokay-avatar:female-16', true),
  ('uokay-avatar-female-17', 'uokay-avatar:female-17', true),
  ('uokay-avatar-female-18', 'uokay-avatar:female-18', true),
  ('uokay-avatar-female-19', 'uokay-avatar:female-19', true),
  ('uokay-avatar-female-20', 'uokay-avatar:female-20', true),
  ('uokay-avatar-female-21', 'uokay-avatar:female-21', true),
  ('uokay-avatar-female-22', 'uokay-avatar:female-22', true),
  ('uokay-avatar-female-23', 'uokay-avatar:female-23', true),
  ('uokay-avatar-female-24', 'uokay-avatar:female-24', true),
  ('uokay-avatar-female-25', 'uokay-avatar:female-25', true),
  ('uokay-avatar-male-01', 'uokay-avatar:male-01', true),
  ('uokay-avatar-male-02', 'uokay-avatar:male-02', true),
  ('uokay-avatar-male-03', 'uokay-avatar:male-03', true),
  ('uokay-avatar-male-04', 'uokay-avatar:male-04', true),
  ('uokay-avatar-male-05', 'uokay-avatar:male-05', true),
  ('uokay-avatar-male-06', 'uokay-avatar:male-06', true),
  ('uokay-avatar-male-07', 'uokay-avatar:male-07', true),
  ('uokay-avatar-male-08', 'uokay-avatar:male-08', true),
  ('uokay-avatar-male-09', 'uokay-avatar:male-09', true),
  ('uokay-avatar-male-10', 'uokay-avatar:male-10', true),
  ('uokay-avatar-male-11', 'uokay-avatar:male-11', true),
  ('uokay-avatar-male-12', 'uokay-avatar:male-12', true),
  ('uokay-avatar-male-13', 'uokay-avatar:male-13', true),
  ('uokay-avatar-male-14', 'uokay-avatar:male-14', true),
  ('uokay-avatar-male-15', 'uokay-avatar:male-15', true),
  ('uokay-avatar-male-16', 'uokay-avatar:male-16', true),
  ('uokay-avatar-male-17', 'uokay-avatar:male-17', true),
  ('uokay-avatar-male-18', 'uokay-avatar:male-18', true),
  ('uokay-avatar-male-19', 'uokay-avatar:male-19', true),
  ('uokay-avatar-male-20', 'uokay-avatar:male-20', true),
  ('uokay-avatar-male-21', 'uokay-avatar:male-21', true),
  ('uokay-avatar-male-22', 'uokay-avatar:male-22', true),
  ('uokay-avatar-male-23', 'uokay-avatar:male-23', true),
  ('uokay-avatar-male-24', 'uokay-avatar:male-24', true),
  ('uokay-avatar-male-25', 'uokay-avatar:male-25', true)
) AS v("id", "assetKey", "isActive")
WHERE a."id" = v."id";

UPDATE "avatar_master"
SET "assetKey" = 'uokay-avatar:neutral-01', "isActive" = true
WHERE "id" = 'uokay-avatar-neutral-01';

INSERT INTO "avatar_master"
  ("id", "avatarCode", "genderCategory", "assetKey", "displayName", "sortOrder", "isActive")
VALUES
  ('uokay-avatar-neutral-02', 'UOKAY_NEUTRAL_02', 'NEUTRAL', 'uokay-avatar:neutral-02', 'Neutral avatar 02', 2, true),
  ('uokay-avatar-neutral-03', 'UOKAY_NEUTRAL_03', 'NEUTRAL', 'uokay-avatar:neutral-03', 'Neutral avatar 03', 3, true),
  ('uokay-avatar-neutral-04', 'UOKAY_NEUTRAL_04', 'NEUTRAL', 'uokay-avatar:neutral-04', 'Neutral avatar 04', 4, true),
  ('uokay-avatar-neutral-05', 'UOKAY_NEUTRAL_05', 'NEUTRAL', 'uokay-avatar:neutral-05', 'Neutral avatar 05', 5, true)
ON CONFLICT ("avatarCode") DO UPDATE SET
  "assetKey" = EXCLUDED."assetKey", "isActive" = true, "sortOrder" = EXCLUDED."sortOrder";

COMMIT;
