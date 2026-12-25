import { BadRequestException, Body, Controller, Delete, ForbiddenException, Get, Header, HttpCode, NotFoundException, Param, ParseUUIDPipe, Post, Query, UseGuards } from "@nestjs/common";
import type { CommunityFeedPage, CommunityMoment, CommunityMomentLike, CommunityMomentStatus, CommunityMomentSubmission, CommunityOwnMoment } from "@uokay/contracts";
import { randomUUID } from "node:crypto";
import { AdminAuthGuard, type AdminClaims } from "./admin-auth.guard.js";
import { CurrentAdmin } from "./admin-current.decorator.js";
import { CurrentUser, type UserClaims } from "./current-user.decorator.js";
import { data } from "./http.js";
import { PrismaService } from "./prisma.service.js";
import { UserAuthGuard } from "./user-auth.guard.js";

type Row = Omit<CommunityMoment, "createdAt" | "publishedAt" | "expiresAt"> & {
  createdAt: string; publishedAt: string; expiresAt: string | null;
};
type SubmissionRow = Omit<CommunityOwnMoment, "createdAt"> & { createdAt: Date };
const PAGE_SIZE = 20;
const STORY_LIMIT = 100;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function communityFeedEnabled(value = process.env.COMMUNITY_FEED_ENABLED) {
  return value === "true";
}
function enabled() { if (!communityFeedEnabled()) throw new NotFoundException(); }

export function validateCommunitySubmission(input: unknown): CommunityMomentSubmission {
  if (!input || typeof input !== "object") throw new BadRequestException("Invalid Moment.");
  const body = input as Partial<CommunityMomentSubmission>;
  if (!["STORY", "POST"].includes(body.kind ?? "") || body.consent !== true ||
      typeof body.body !== "string" || !body.body.trim() || body.body.trim().length > (body.kind === "STORY" ? 300 : 1000) ||
      /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/.test(body.body) ||
      Object.keys(body).some(key => !["kind", "body", "consent"].includes(key)))
    throw new BadRequestException("Enter a text Moment and confirm you own the content.");
  return { kind: body.kind!, body: body.body.trim(), consent: true };
}
export function communityReviewAllowed(role: string) { return role === "ADMIN" || role === "MODERATOR"; }
function wire(row: Row): CommunityMoment {
  return { ...row, createdAt: new Date(row.createdAt).toISOString(), publishedAt: new Date(row.publishedAt).toISOString(), expiresAt: row.expiresAt ? new Date(row.expiresAt).toISOString() : null };
}
function own(row: SubmissionRow): CommunityOwnMoment { return { ...row, createdAt: row.createdAt.toISOString() }; }

@Controller("community-feed")
@UseGuards(UserAuthGuard)
export class CommunityFeedController {
  constructor(private readonly db: PrismaService) {}

  private async requireEligible(userId: string) {
    const [result] = await this.db.$queryRaw<{ eligible: boolean }[]>`
      SELECT community_feed_eligible(${userId}::uuid) AS eligible`;
    if (!result?.eligible) throw new ForbiddenException("Complete adult account verification to use Moments.");
  }

  @Get()
  @Header("Cache-Control", "private, no-store")
  async list(@CurrentUser() user: UserClaims, @Query("cursor") rawCursor?: string): Promise<{ data: CommunityFeedPage }> {
    enabled();
    if (rawCursor && !uuid.test(rawCursor)) throw new BadRequestException("Invalid cursor.");
    const id = user.sub;
    await this.requireEligible(id);
    const cursor = rawCursor || null;
    // One snapshot per request, bounded and ordered by publication (not submission) time.
    const [rows] = await this.db.$queryRaw<{ rows: Row[] }[]>`
      WITH visible AS MATERIALIZED (SELECT * FROM community_feed_visible(${id}::uuid)),
      anchor AS (SELECT published_at, id FROM visible WHERE id = ${cursor}::uuid AND kind = 'POST'),
      page AS (
        SELECT v.* FROM visible v WHERE v.kind = 'POST'
        AND (${cursor}::uuid IS NULL OR EXISTS (SELECT 1 FROM anchor a WHERE (v.published_at, v.id) < (a.published_at, a.id)))
        ORDER BY v.published_at DESC, v.id DESC LIMIT ${PAGE_SIZE + 1}
      ),
      stories AS (
        SELECT v.* FROM visible v WHERE v.kind = 'STORY' AND ${cursor}::uuid IS NULL
        ORDER BY v.published_at DESC, v.id DESC LIMIT ${STORY_LIMIT}
      ),
      items AS (SELECT * FROM stories UNION ALL SELECT * FROM page)
      SELECT COALESCE(jsonb_agg(jsonb_build_object(
        'id', p.id, 'authorId', p.author_id, 'authorName', u.nickname, 'authorAvatarUrl', u."avatarUrl",
        'kind', p.kind, 'body', p.body, 'createdAt', p.created_at, 'publishedAt', p.published_at, 'expiresAt', p.expires_at,
        'likeCount', (SELECT count(*)::integer FROM community_moment_likes l WHERE l.moment_id=p.id),
        'liked', EXISTS (SELECT 1 FROM community_moment_likes l WHERE l.moment_id=p.id AND l.user_id=${id}::uuid)
      ) ORDER BY p.published_at DESC, p.id DESC), '[]'::jsonb) AS rows FROM items p JOIN users u ON u.id=p.author_id`;
    // JSONB timestamps are strings, unlike normal PostgreSQL timestamp columns.
    const parsed = (rows?.rows ?? []).map(wire);
    const posts = parsed.filter(row => row.kind === "POST");
    const submissions = cursor ? [] : await this.db.$queryRaw<SubmissionRow[]>`
      SELECT id,kind,body,status,created_at AS "createdAt" FROM community_moments
      WHERE author_id=${id}::uuid AND community_feed_eligible(${id}::uuid)
        AND status IN ('PENDING','REJECTED') ORDER BY created_at DESC, id DESC LIMIT 20`;
    return data({ stories: parsed.filter(row => row.kind === "STORY"), posts: posts.slice(0, PAGE_SIZE),
      submissions: submissions.map(own), nextCursor: posts.length > PAGE_SIZE ? posts[PAGE_SIZE - 1]!.id : null });
  }

  @Post()
  @Header("Cache-Control", "private, no-store")
  async submit(@CurrentUser() user: UserClaims, @Body() raw: unknown): Promise<{ data: CommunityOwnMoment }> {
    enabled();
    const moment = validateCommunitySubmission(raw);
    const id = user.sub;
    return this.db.$transaction(async tx => {
      // Lock the actor row so concurrent submissions share the same rate cap.
      const [eligible] = await tx.$queryRaw<{ id: string }[]>`
        SELECT id FROM users WHERE id=${id}::uuid AND community_feed_eligible(${id}::uuid) FOR UPDATE`;
      if (!eligible) throw new ForbiddenException("Adult account verification is required.");
      const [cap] = await tx.$queryRaw<{ count: number }[]>`
        SELECT count(*)::integer AS count FROM community_moments
        WHERE author_id=${id}::uuid AND created_at > CURRENT_TIMESTAMP - interval '24 hours'`;
      if ((cap?.count ?? 0) >= 10) throw new BadRequestException("Try again tomorrow. You can submit up to ten Moments daily.");
      const [created] = await tx.$queryRaw<SubmissionRow[]>`
        INSERT INTO community_moments(id,author_id,kind,body,status) VALUES
          (${randomUUID()}::uuid,${id}::uuid,${moment.kind},${moment.body},'PENDING')
        RETURNING id,kind,body,status,created_at AS "createdAt"`;
      return data(own(created!));
    });
  }

  @Post(":id/like")
  @HttpCode(200)
  @Header("Cache-Control", "private, no-store")
  async like(@CurrentUser() user: UserClaims, @Param("id", ParseUUIDPipe) id: string,
    @Body() body: { liked?: boolean }): Promise<{ data: CommunityMomentLike }> {
    enabled();
    if (typeof body?.liked !== "boolean" || Object.keys(body).length !== 1) throw new BadRequestException("Invalid like action.");
    return this.db.$transaction(async tx => {
      // Serializes mutations on this post, and rechecks visibility before and after.
      const [post] = await tx.$queryRaw<{ id: string }[]>`
        SELECT p.id FROM community_moments p WHERE p.id=${id}::uuid AND
          EXISTS (SELECT 1 FROM community_feed_visible(${user.sub}::uuid) v WHERE v.id=p.id AND v.kind='POST') FOR UPDATE`;
      if (!post) throw new NotFoundException();
      if (body.liked) await tx.$executeRaw`
        INSERT INTO community_moment_likes(moment_id,user_id)
        SELECT id,${user.sub}::uuid FROM community_feed_visible(${user.sub}::uuid)
        WHERE id=${id}::uuid AND kind='POST' ON CONFLICT DO NOTHING`;
      else await tx.$executeRaw`
        DELETE FROM community_moment_likes WHERE moment_id=${id}::uuid AND user_id=${user.sub}::uuid`;
      const [result] = await tx.$queryRaw<CommunityMomentLike[]>`
        SELECT EXISTS (SELECT 1 FROM community_moment_likes l WHERE l.moment_id=v.id AND l.user_id=${user.sub}::uuid) AS liked,
          (SELECT count(*)::integer FROM community_moment_likes l WHERE l.moment_id=v.id) AS "likeCount"
        FROM community_feed_visible(${user.sub}::uuid) v WHERE v.id=${id}::uuid AND v.kind='POST'`;
      if (!result) throw new NotFoundException();
      return data(result);
    });
  }

  @Post(":id/report")
  @HttpCode(200)
  async report(@CurrentUser() user: UserClaims, @Param("id", ParseUUIDPipe) id: string) {
    enabled();
    await this.db.$executeRaw`
      INSERT INTO community_moment_reports(moment_id,user_id)
      SELECT id,${user.sub}::uuid FROM community_feed_visible(${user.sub}::uuid)
      WHERE id=${id}::uuid AND author_id<>${user.sub}::uuid ON CONFLICT DO NOTHING`;
    // Idempotent, no existence leak for hidden content.
    return data({ received: true });
  }

  @Delete(":id")
  @HttpCode(200)
  async remove(@CurrentUser() user: UserClaims, @Param("id", ParseUUIDPipe) id: string) {
    enabled();
    const count = await this.db.$executeRaw`
      UPDATE community_moments SET status='REMOVED' WHERE id=${id}::uuid AND author_id=${user.sub}::uuid AND status<>'REMOVED'`;
    if (!count) throw new NotFoundException();
    return data({ removed: true });
  }
}

@Controller("admin/community-feed")
@UseGuards(AdminAuthGuard)
export class CommunityFeedAdminController {
  constructor(private readonly db: PrismaService) {}
  private check(admin: AdminClaims) {
    enabled();
    if (!communityReviewAllowed(admin.role)) throw new ForbiddenException();
  }
  @Get("review")
  @Header("Cache-Control", "private, no-store")
  async queue(@CurrentAdmin() admin: AdminClaims) {
    this.check(admin);
    return data(await this.db.$queryRaw`
      SELECT p.id,p.kind,p.body,p.status,p.created_at AS "createdAt",u.nickname AS "authorName",
       (SELECT count(*)::integer FROM community_moment_reports r WHERE r.moment_id=p.id) AS "reportCount"
      FROM community_moments p JOIN users u ON u.id=p.author_id
      WHERE p.status='PENDING' OR (p.status='APPROVED' AND EXISTS(SELECT 1 FROM community_moment_reports r WHERE r.moment_id=p.id))
      ORDER BY p.created_at ASC LIMIT 100`);
  }
  @Post(":id/review")
  @HttpCode(200)
  async review(@CurrentAdmin() admin: AdminClaims, @Param("id", ParseUUIDPipe) id: string,
    @Body() body: { decision?: CommunityMomentStatus }) {
    this.check(admin);
    const decision = body?.decision;
    if (!decision || !["APPROVED","REJECTED","REMOVED"].includes(decision) || Object.keys(body).length !== 1) throw new BadRequestException();
    return this.db.$transaction(async tx => {
      const [updated] = await tx.$queryRaw<{ id: string; status: CommunityMomentStatus }[]>`
        UPDATE community_moments SET status=${decision},
          published_at=CASE WHEN ${decision}='APPROVED' THEN CURRENT_TIMESTAMP ELSE published_at END,
          expires_at=CASE WHEN ${decision}='APPROVED' AND kind='STORY' THEN CURRENT_TIMESTAMP+interval '24 hours' ELSE expires_at END
        WHERE id=${id}::uuid AND
        ((status='PENDING' AND ${decision} IN ('APPROVED','REJECTED') AND (${decision}<>'APPROVED' OR community_feed_eligible(author_id)))
          OR (status='APPROVED' AND ${decision}='REMOVED'))
        RETURNING id,status`;
      if (!updated) throw new NotFoundException();
      await tx.adminAuditLog.create({ data: { adminId: admin.sub, action: "COMMUNITY_MOMENT_REVIEW",
        targetType: "CommunityMoment", targetId: id, metadata: { decision } } });
      return data(updated);
    });
  }
}
