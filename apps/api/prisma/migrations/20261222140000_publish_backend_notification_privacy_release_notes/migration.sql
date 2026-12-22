-- Publish one factual backend-only update to both platform feeds.
-- Re-runs accept only the exact public content and never overwrite an existing note.
BEGIN;

SELECT pg_advisory_xact_lock(20261222140000::BIGINT);

DO $migration$
DECLARE
  expected_fixes TEXT[] := ARRAY[
    'Backend now persists in-app availability notifications for opted-in favourites.'
  ]::TEXT[];
  expected_improvements TEXT[] := ARRAY[
    'Location opt-in and public sharing remain separate and timestamps retain UTC. This development API keeps IP-based detection disabled and RTC in local signaling mode; no remote push or real media calls are enabled. No new mobile build is included.'
  ]::TEXT[];
  existing_count INTEGER;
  earliest_release TIMESTAMPTZ;
  latest_release TIMESTAMPTZ;
  release_time TIMESTAMPTZ;
  platform_name "ReleaseNotePlatform";
  current_row "release_notes"%ROWTYPE;
BEGIN
  SELECT COUNT(*)::INTEGER, MIN("releasedAt"), MAX("releasedAt")
    INTO existing_count, earliest_release, latest_release
    FROM "release_notes"
   WHERE "appVersion" = 'Backend'
     AND "buildId" = 'API-06d8dcd';

  IF existing_count > 2 OR (existing_count > 0 AND earliest_release IS DISTINCT FROM latest_release) THEN
    RAISE EXCEPTION 'Conflicting release timestamps exist for API-06d8dcd';
  END IF;

  release_time := COALESCE(earliest_release, date_trunc('milliseconds', CURRENT_TIMESTAMP));

  FOREACH platform_name IN ARRAY ARRAY['IOS'::"ReleaseNotePlatform", 'ANDROID'::"ReleaseNotePlatform"]
  LOOP
    SELECT * INTO current_row
      FROM "release_notes"
     WHERE "platform" = platform_name
       AND "appVersion" = 'Backend'
       AND "buildId" = 'API-06d8dcd'
     FOR UPDATE;

    IF FOUND THEN
      IF current_row."channel" <> 'PUBLIC'::"ReleaseNoteChannel"
         OR current_row."releasedAt" <> release_time
         OR current_row."publishedAt" IS NULL
         OR current_row."publishedAt" > CURRENT_TIMESTAMP
         OR current_row."fixes" IS DISTINCT FROM expected_fixes
         OR current_row."improvements" IS DISTINCT FROM expected_improvements THEN
        RAISE EXCEPTION 'Conflicting backend-only release note exists for platform %', platform_name;
      END IF;
    ELSE
      INSERT INTO "release_notes"
        ("id", "platform", "appVersion", "buildId", "channel", "releasedAt", "publishedAt", "fixes", "improvements")
      VALUES
        (CASE platform_name
           WHEN 'IOS'::"ReleaseNotePlatform" THEN 'f3000000-0000-4000-8000-000000000001'::UUID
           ELSE 'f3000000-0000-4000-8000-000000000002'::UUID
         END,
         platform_name, 'Backend', 'API-06d8dcd', 'PUBLIC', release_time, CURRENT_TIMESTAMP,
         expected_fixes, expected_improvements);
    END IF;
  END LOOP;
END
$migration$;

COMMIT;