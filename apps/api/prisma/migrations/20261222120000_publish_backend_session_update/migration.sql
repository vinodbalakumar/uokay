-- Public record of the verified backend-only deployment; no account data is touched.
BEGIN;

SELECT pg_advisory_xact_lock(20261222120000::BIGINT);

DO $migration$
DECLARE
  expected_fixes TEXT[] := ARRAY[]::TEXT[];
  expected_improvements TEXT[] := ARRAY['Backend update: refresh sessions now persist through normal expiry and the API supports confirmed device switching. No new mobile build is included.']::TEXT[];
  release_time TIMESTAMPTZ := TIMESTAMPTZ '2026-12-22T07:10:35.455Z';
  platform_name "ReleaseNotePlatform";
  current_row "release_notes"%ROWTYPE;
BEGIN
  FOREACH platform_name IN ARRAY ARRAY['IOS'::"ReleaseNotePlatform", 'ANDROID'::"ReleaseNotePlatform"]
  LOOP
    SELECT * INTO current_row
      FROM "release_notes"
     WHERE "platform" = platform_name
       AND "appVersion" = 'Backend'
       AND "buildId" = 'API-7f49af2'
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
           WHEN 'IOS'::"ReleaseNotePlatform" THEN 'f1000000-0000-4000-8000-000000000071'::UUID
           ELSE 'f1000000-0000-4000-8000-000000000072'::UUID
         END,
         platform_name, 'Backend', 'API-7f49af2', 'PUBLIC', release_time, CURRENT_TIMESTAMP,
         expected_fixes, expected_improvements);
    END IF;
  END LOOP;
END
$migration$;

COMMIT;