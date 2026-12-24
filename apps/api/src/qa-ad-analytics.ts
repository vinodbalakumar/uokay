import { randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";
import { QA_SPIN_VIDEO_BYTES, QA_SPIN_VIDEO_SHA256 } from "@uokay/contracts";
import { qaDemoEnabled } from "./qa-demo-eligibility.js";

const FIXTURE_CODE = "INTERNAL_QA_SPIN_VIDEO";
// Server elapsed-time qualification is deliberately not proof of human attention.
const QA_ELAPSED_THRESHOLD_MS = 160_000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type QueryClient = Pick<Prisma.TransactionClient, "$queryRaw" | "$executeRaw">;

export function qaAdAnalyticsEnabled() {
  return qaDemoEnabled("QA_SPIN_SIMULATION_ENABLED") && qaDemoEnabled("QA_SPIN_AD_ANALYTICS_ENABLED");
}

/** Explicit internal setup; never fabricate a real business or playback. */
export async function registerQaAdFixture(tx: QueryClient) {
  if (!qaAdAnalyticsEnabled()) throw new Error("Private ad analytics is disabled");
  await tx.$executeRaw(Prisma.sql`
    INSERT INTO qa_advertisers (id,code,display_name)
    VALUES (${randomUUID()}::uuid,${FIXTURE_CODE},'UOkay internal QA')
    ON CONFLICT (code) DO NOTHING`);
  await tx.$executeRaw(Prisma.sql`
    INSERT INTO qa_ad_campaigns (id,advertiser_id,code,display_name)
    SELECT ${randomUUID()}::uuid,id,${FIXTURE_CODE},'Private Spin video QA'
    FROM qa_advertisers WHERE code=${FIXTURE_CODE}
    ON CONFLICT (code) DO NOTHING`);
  await tx.$executeRaw(Prisma.sql`
    INSERT INTO qa_ad_creatives (id,campaign_id,code,display_name,asset_sha256,asset_bytes,qa_elapsed_threshold_ms)
    SELECT ${randomUUID()}::uuid,id,${FIXTURE_CODE},'Approved private QA video',${QA_SPIN_VIDEO_SHA256},
      ${QA_SPIN_VIDEO_BYTES},${QA_ELAPSED_THRESHOLD_MS}
    FROM qa_ad_campaigns WHERE code=${FIXTURE_CODE}
    ON CONFLICT (code) DO NOTHING`);
}

/** Bind immutable creative identity to the server-issued, authenticated attempt. */
export async function recordQaAdAttempt(tx: QueryClient, attemptId: string) {
  if (!qaAdAnalyticsEnabled()) return;
  await tx.$executeRaw(Prisma.sql`
    INSERT INTO qa_ad_playbacks (attempt_id,creative_id)
    SELECT g.id,c.id FROM qa_ad_creatives c
    JOIN spin_ad_grants g ON g.id=${attemptId}::uuid
    WHERE c.code=${FIXTURE_CODE} AND c.asset_sha256=${QA_SPIN_VIDEO_SHA256}
      AND c.asset_bytes=${QA_SPIN_VIDEO_BYTES}
      AND g.idempotency_key LIKE 'qa-video:%' AND g.ad_unit IS NULL
      AND g.verified_at IS NULL AND g.provider_event_id IS NULL AND g.expires_at>now()
    ON CONFLICT (attempt_id) DO NOTHING`);
}

/** Only valid media requests on the exact, still-open session are measured. */
export async function recordQaAdMediaRequest(db: QueryClient, userId: string, attemptId: unknown) {
  if (!qaAdAnalyticsEnabled() || typeof attemptId !== "string" || !UUID.test(attemptId)) return;
  await db.$executeRaw(Prisma.sql`
    UPDATE qa_ad_playbacks p SET media_requested_at=now()
    FROM spin_ad_grants g
    WHERE p.attempt_id=g.id AND g.id=${attemptId}::uuid AND g.user_id=${userId}::uuid
      AND g.idempotency_key LIKE 'qa-video:%' AND g.ad_unit IS NULL
      AND g.verified_at IS NULL AND g.provider_event_id IS NULL AND g.expires_at>now()
      AND p.media_requested_at IS NULL`);
}

export type QaAdReportRow = {
  creativeId: string; advertiser: string; campaign: string; creative: string;
  attempts: bigint; mediaRequests: bigint; uniqueViewers: bigint;
  completions: bigint; timeQualifiedCompletions: bigint; dropOffs: bigint;
  pending: bigint; noMediaAttempts: bigint; completionsWithoutMedia: bigint;
};
export async function qaAdReport(db: QueryClient, page: number, pageSize: number) {
  if (!qaAdAnalyticsEnabled()) return { enabled: false, testOnly: true, billingEnabled: false, items: [], page, pageSize, total: 0 };
  // The existing QA ledger's unique completion receipt is the only completion
  // source. Reporting must not mint spin rewards or fabricate playback events.
  const rows = await db.$queryRaw<QaAdReportRow[]>(Prisma.sql`
    SELECT c.id AS "creativeId", a.display_name AS advertiser, m.display_name AS campaign, c.display_name AS creative,
      count(p.attempt_id) AS attempts,
      count(p.attempt_id) FILTER (WHERE p.media_requested_at IS NOT NULL) AS "mediaRequests",
      count(DISTINCT g.user_id) FILTER (WHERE p.media_requested_at IS NOT NULL) AS "uniqueViewers",
      count(p.attempt_id) FILTER (WHERE p.media_requested_at IS NOT NULL AND o.id IS NOT NULL) AS completions,
      count(p.attempt_id) FILTER (WHERE p.media_requested_at IS NOT NULL AND o.created_at >=
        p.media_requested_at + c.qa_elapsed_threshold_ms * interval '1 millisecond') AS "timeQualifiedCompletions",
      count(p.attempt_id) FILTER (WHERE p.media_requested_at IS NOT NULL AND o.id IS NULL AND g.expires_at<=now()) AS "dropOffs",
      count(p.attempt_id) FILTER (WHERE p.media_requested_at IS NOT NULL AND o.id IS NULL AND g.expires_at>now()) AS pending,
      count(p.attempt_id) FILTER (WHERE p.media_requested_at IS NULL) AS "noMediaAttempts",
      count(p.attempt_id) FILTER (WHERE p.media_requested_at IS NULL AND o.id IS NOT NULL) AS "completionsWithoutMedia"
    FROM qa_ad_creatives c
    JOIN qa_ad_campaigns m ON m.id=c.campaign_id
    JOIN qa_advertisers a ON a.id=m.advertiser_id
    LEFT JOIN qa_ad_playbacks p ON p.creative_id=c.id
    LEFT JOIN spin_ad_grants g ON g.id=p.attempt_id
    LEFT JOIN qa_spin_operations o ON o.user_id=g.user_id AND o.idempotency_key=g.id::text
      AND o.kind='AD_TEST' AND o.detail='PRIVATE_VIDEO_COMPLETED'
    GROUP BY c.id,a.id,m.id
    ORDER BY c.created_at DESC,c.id
    LIMIT ${pageSize} OFFSET ${(page - 1) * pageSize}`);
  const totals = await db.$queryRaw<Array<{ total: bigint }>>(Prisma.sql`SELECT count(*) AS total FROM qa_ad_creatives`);
  return {
    enabled: true, testOnly: true, billingEnabled: false, page, pageSize, total: Number(totals[0]?.total ?? 0),
    items: rows.map(row => ({
      creativeId: row.creativeId, advertiser: row.advertiser, campaign: row.campaign, creative: row.creative,
      attempts: Number(row.attempts), mediaRequests: Number(row.mediaRequests), uniqueViewers: Number(row.uniqueViewers),
      completions: Number(row.completions), timeQualifiedCompletions: Number(row.timeQualifiedCompletions),
      dropOffs: Number(row.dropOffs), pending: Number(row.pending), noMediaAttempts: Number(row.noMediaAttempts),
      completionsWithoutMedia: Number(row.completionsWithoutMedia), verifiedBillableViews: 0,
    })),
  };
}
