BEGIN;

-- Add the requested cute avatar set without changing artwork or assignments
-- for any existing catalogue IDs.
INSERT INTO "avatar_master"
  ("id", "avatarCode", "genderCategory", "assetKey", "displayName", "sortOrder", "isActive")
VALUES
  ('uokay-avatar-female-26', 'UOKAY_FEMALE_26', 'FEMALE', 'uokay-avatar:female-26', 'Female avatar 26', 26, true),
  ('uokay-avatar-female-27', 'UOKAY_FEMALE_27', 'FEMALE', 'uokay-avatar:female-27', 'Female avatar 27', 27, true),
  ('uokay-avatar-female-28', 'UOKAY_FEMALE_28', 'FEMALE', 'uokay-avatar:female-28', 'Female avatar 28', 28, true),
  ('uokay-avatar-male-26', 'UOKAY_MALE_26', 'MALE', 'uokay-avatar:male-26', 'Male avatar 26', 26, true),
  ('uokay-avatar-male-27', 'UOKAY_MALE_27', 'MALE', 'uokay-avatar:male-27', 'Male avatar 27', 27, true),
  ('uokay-avatar-neutral-06', 'UOKAY_NEUTRAL_06', 'NEUTRAL', 'uokay-avatar:neutral-06', 'Neutral avatar 06', 6, true)
ON CONFLICT ("avatarCode") DO NOTHING;

COMMIT;
