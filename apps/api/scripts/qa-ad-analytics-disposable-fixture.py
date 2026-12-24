"""Print a synthetic SQL fixture for a NEW, DISPOSABLE PostgreSQL database.

No DB connection, media access, or actual advertiser/user data. Never pipe this
fixture to an existing UOkay database. The disposable DB must have no tables.
"""
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parents[3]
source = (ROOT / "apps/api/src/qa-ad-analytics.ts").read_text(encoding="utf-8-sig")
queries = re.findall(r"Prisma\.sql`(.*?)`", source, re.S)
assert len(queries) == 7, "Analytics SQL changed: review the fixture."
contracts = (ROOT / "packages/contracts/src/index.ts").read_text(encoding="utf-8")
sha = re.search(r'export const QA_SPIN_VIDEO_SHA256\s*=\s*"([A-Fa-f0-9]{64})"', contracts).group(1)
length = re.search(r'export const QA_SPIN_VIDEO_BYTES\s*=\s*([\d_]+)', contracts).group(1).replace("_", "")

def uuid(n):
    return "10000000-0000-4000-8000-%012d" % n

def quote(value):
    return "'" + str(value).replace("'", "''") + "'"

base = {"FIXTURE_CODE": quote("INTERNAL_QA_SPIN_VIDEO"), "QA_SPIN_VIDEO_SHA256": quote(sha),
        "QA_SPIN_VIDEO_BYTES": length, "QA_ELAPSED_THRESHOLD_MS": "160000",
        "pageSize": "20", "(page - 1) * pageSize": "0"}

def query(index, extra=None):
    params = {**base, **(extra or {})}
    return re.sub(r"\$\{(.*?)\}", lambda match: params[match.group(1)], queries[index]) + ";"

print("""\set ON_ERROR_STOP on
BEGIN;
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM information_schema.tables WHERE table_schema='public') THEN
    RAISE EXCEPTION 'Disposable empty database required. Aborting.';
 END IF;
END $$;
CREATE TABLE spin_ad_grants(id uuid PRIMARY KEY,user_id uuid NOT NULL,idempotency_key varchar(80),ad_unit varchar(128),verified_at timestamptz,provider_event_id varchar(128),expires_at timestamptz);
CREATE TABLE qa_spin_operations(id uuid PRIMARY KEY,user_id uuid NOT NULL,idempotency_key varchar(80),kind varchar(16),detail varchar(80),created_at timestamptz);
CREATE UNIQUE INDEX qa_spin_ops_unique on qa_spin_operations(user_id,kind,idempotency_key);
""")
print((ROOT / "apps/api/prisma/migrations/20261223203000_qa_advertiser_analytics/migration.sql").read_text(encoding="utf-8-sig"))
# Catalog replay does not duplicate identities.
for j in (1, 10):
    for i in range(3):
        print(query(i, {"randomUUID()": quote(uuid(i + j))}))

users = [uuid(101), uuid(101), uuid(102), uuid(103), uuid(103)]
for i, user in enumerate(users, 201):
    attempt = uuid(i)
    print(f"INSERT INTO spin_ad_grants (id,user_id,idempotency_key,expires_at) VALUES ('{attempt}','{user}','qa-video:{i}',now()+interval '30 minutes');")
    for _ in range(2):
        print(query(3, {"attemptId": quote(attempt)}))
for i, user in enumerate(users[:4], 201):
    print(query(4, {"attemptId": quote(uuid(i)), "userId": quote(user)}))
# Wrong owner cannot count the fifth attempt. Re-request does not replace
# first valid timestamp and falsely exclude a duration-qualified completion.
print(query(4, {"attemptId": quote(uuid(205)), "userId": quote(uuid(101))}))
print(f"UPDATE qa_ad_playbacks SET media_requested_at=now()-interval '170 seconds' WHERE attempt_id='{uuid(201)}';")
print(query(4, {"attemptId": quote(uuid(201)), "userId": quote(uuid(101))}))
print(f"UPDATE spin_ad_grants SET expires_at=now()-interval '1 second' WHERE id='{uuid(202)}';")
for j, i in enumerate([201, 203, 205], 301):
    attempt, user = uuid(i), users[i - 201]
    print(f"INSERT INTO qa_spin_operations (id,user_id,idempotency_key,kind,detail,created_at) VALUES ('{uuid(j)}','{user}','{attempt}','AD_TEST','PRIVATE_VIDEO_COMPLETED',now());")
    print(f"UPDATE spin_ad_grants SET expires_at=now() WHERE id='{attempt}';")
print("CREATE TEMP TABLE observed AS " + query(5))
print("""SELECT * FROM observed;
DO $$ BEGIN
 IF (SELECT count(*) FROM qa_advertisers) <> 1 OR (SELECT count(*) FROM qa_ad_creatives) <> 1 OR (SELECT count(*) FROM qa_ad_playbacks) <> 5 THEN
    RAISE EXCEPTION 'catalog or playback dedupe failed';
 END IF;
 IF NOT EXISTS(SELECT 1 FROM observed WHERE attempts=5 AND "mediaRequests"=4 AND "uniqueViewers"=3 AND completions=2 AND "timeQualifiedCompletions"=1 AND "dropOffs"=1 AND pending=1 AND "noMediaAttempts"=1 AND "completionsWithoutMedia"=1) THEN
    RAISE EXCEPTION 'report counters incorrect';
 END IF;
END $$;
""")
print(f"DELETE FROM spin_ad_grants WHERE id='{uuid(205)}';")
print("DO $$ BEGIN IF (SELECT count(*) FROM qa_ad_playbacks)<>4 THEN RAISE EXCEPTION 'cascade failed'; END IF; END $$;")
print("ROLLBACK;")
