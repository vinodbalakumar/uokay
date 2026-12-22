-- Versioned seed for the factual backend-only update. Re-running the migration
-- is safe when both existing rows are byte-for-byte equivalent.
BEGIN;

-- Serialize concurrent executions of this data migration.
SELECT pg_advisory_xact_lock(20261221030000::BIGINT);

DO $migration$
DECLARE
  expected_fixes TEXT[] := ARRAY[]::TEXT[];
  expected_improvements TEXT[] := ARRAY['Release Notes now load from the server. This is a backend update; no new mobile build or login changes are included.']::TEXT[];
  release_time TIMESTAMPTZ := TIMESTAMPTZ '2026-12-21T17:11:55.965Z';
  platform_name "ReleaseNotePlatform";
  current_row "release_notes"%ROWTYPE;
BEGIN
  FOREACH platform_name IN ARRAY ARRAY['IOS'::"ReleaseNotePlatform", 'ANDROID'::"ReleaseNotePlatform"]
  LOOP
    SELECT * INTO current_row
      FROM "release_notes"
     WHERE "platform" = platform_name
       AND "appVersion" = 'Backend'
       AND "buildId" = 'API-4ff2bc3'
     FOR UPDATE;

    IF FOUND THEN
      IF current_row."channel" <> 'PUBLIC'::"ReleaseNoteChannel"
         OR current_row."releasedAt" <> release_time
         OR current_row."publishedAt" IS NULL
         OR current_row."publishedAt" > CURRENT_TIMESTAMP
         OR current_row."fixes" IS DISTINCT FROM expected_fixes
         OR current_row."improvements" IS DISTINCT FROM expected_improvements THEN
        RAISE EXCEPTION 'Conflicting backend release note exists for platform %', platform_name;
      END IF;
    ELSE
      INSERT INTO "release_notes"
        ("id", "platform", "appVersion", "buildId", "channel", "releasedAt", "publishedAt", "fixes", "improvements")
      VALUES
        (CASE platform_name
           WHEN 'IOS'::"ReleaseNotePlatform" THEN 'f1000000-0000-4000-8000-000000000001'::UUID
           ELSE 'f1000000-0000-4000-8000-000000000002'::UUID
         END,
         platform_name, 'Backend', 'API-4ff2bc3', 'PUBLIC', release_time, CURRENT_TIMESTAMP,
         expected_fixes, expected_improvements);
    END IF;
  END LOOP;
END
$migration$;

COMMIT;




