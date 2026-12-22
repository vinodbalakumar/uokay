-- Publish the exact backend timestamp-fix deployment to both platform feeds.
-- Safe to rerun only when each row already matches the reviewed public content.
BEGIN;

SELECT pg_advisory_xact_lock(20261222120000::BIGINT);

DO $migration$
DECLARE
  expected_fixes TEXT[] := ARRAY[
    'Release-note API responses now preserve the stored UTC instant.'
  ]::TEXT[];
  expected_improvements TEXT[] := ARRAY[
    'Backend-only update for the iOS and Android feeds; no new mobile build or login changes are included.'
  ]::TEXT[];
  release_time TIMESTAMPTZ := TIMESTAMPTZ '2026-12-22T08:01:02.133Z';
  platform_name "ReleaseNotePlatform";
  current_row "release_notes"%ROWTYPE;
BEGIN
  FOREACH platform_name IN ARRAY ARRAY['IOS'::"ReleaseNotePlatform", 'ANDROID'::"ReleaseNotePlatform"]
  LOOP
    SELECT * INTO current_row
      FROM "release_notes"
     WHERE "platform" = platform_name
       AND "appVersion" = 'Backend'
       AND "buildId" = 'API-700fde4'
     FOR UPDATE;

    IF FOUND THEN
      IF current_row."channel" <> 'PUBLIC'::"ReleaseNoteChannel"
         OR current_row."releasedAt" <> release_time
         OR current_row."publishedAt" IS NULL
         OR current_row."publishedAt" > CURRENT_TIMESTAMP
         OR current_row."fixes" IS DISTINCT FROM expected_fixes
         OR current_row."improvements" IS DISTINCT FROM expected_improvements THEN
        RAISE EXCEPTION 'Conflicting timestamp-fix release note exists for platform %', platform_name;
      END IF;
    ELSE
      INSERT INTO "release_notes"
        ("id", "platform", "appVersion", "buildId", "channel", "releasedAt", "publishedAt", "fixes", "improvements")
      VALUES
        (CASE platform_name
           WHEN 'IOS'::"ReleaseNotePlatform" THEN 'f2000000-0000-4000-8000-000000000001'::UUID
           ELSE 'f2000000-0000-4000-8000-000000000002'::UUID
         END,
         platform_name, 'Backend', 'API-700fde4', 'PUBLIC', release_time, CURRENT_TIMESTAMP,
         expected_fixes, expected_improvements);
    END IF;
  END LOOP;
END
$migration$;

COMMIT;
