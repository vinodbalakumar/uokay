import { BadRequestException, Body, ConflictException, Controller, ForbiddenException, Get, Header, HttpCode, HttpStatus, NotFoundException, Param, ParseUUIDPipe, Patch, Post, Query, Req, UseGuards } from "@nestjs/common";
import { Prisma, PublicRequestStatus } from "@prisma/client";
import type { Request } from "express";
import { PrismaService } from "./prisma.service.js";
import { AdminAuthService } from "./admin-auth.service.js";
import { AdminAuthGuard } from "./admin-auth.guard.js";
import { AdminCelebrityDesignationDto, AdminFinanceQueryDto, AdminListQueryDto, AdminLoginDto, AdminUserAccessDto, AdminUsersQueryDto, ReviewCreatorDto, ReviewSafetyReportDto, UpdatePublicRequestStatusDto } from "./dto.js";
import { data } from "./http.js";
import { maskPhone } from "./security.js";
import { calculateAge } from "./users.js";
import { qaFeaturedTarget } from "./qa-featured-celebrity.js";
import { CurrentAdmin } from "./admin-current.decorator.js";
import type { AdminClaims } from "./admin-auth.guard.js";
import { canManageCelebrityDesignation, canManagePublicSupport, canManageUserAccess, canReadAdminResource, canReadUserDetails, canReviewCreator, canReviewSafetyReports, type AdminReadResource } from "./admin-authorization.js";
import { PublicSupportService } from "./public-support.service.js";
import { ChangeAdminPasswordDto, CreateAdminAccountDto } from "./admin-password.dto.js";
import { AdminPasswordService } from "./admin-password.service.js";
import { readCallRouting, writeCallRouting } from "./call-routing-store.js";
import { recordQaLifecycleTransition } from "./qa-recording-store.js";
import { QA_AUDIO_RECORDING_RUNTIME_READY } from "./qa-audio-egress.js";
import { P2P_ROUTING_READY } from "./p2p-runtime-readiness.js";
import { callRoutingStatus, canManageCallRouting, routingSelectionDecision } from "./call-routing-policy.js";
import { liveKitCallMediaConfigured } from "./call-media-rtc.js";
import { configuration } from "./config.js";
import { revenueReadiness } from "./revenue-readiness.js";

function currentRoutingConfiguration() {
  return { qaPairOnly: configuration.livekitQaPairEnabled, liveKitConfigured: liveKitCallMediaConfigured(), explicitRooms: configuration.livekitCallRoomsExplicitOnly, p2pReady: P2P_ROUTING_READY };
}

@Controller("admin")
export class AdminAuthController {
  constructor(private readonly auth: AdminAuthService) {}

  @Post("auth/login")
  @HttpCode(HttpStatus.OK)
  async login(@Body() body: AdminLoginDto, @Req() request: Request) {
    return data(await this.auth.login(body.email, body.password, request.ip ?? "local"));
  }
}

@Controller("admin")
@UseGuards(AdminAuthGuard)
export class AdminController {
  constructor(private readonly prisma: PrismaService, private readonly support: PublicSupportService, private readonly passwords: AdminPasswordService) {}

  @Post("auth/change-password")
  @HttpCode(HttpStatus.OK)
  async changePassword(@CurrentAdmin() admin: AdminClaims, @Body() body: ChangeAdminPasswordDto) {
    return data(await this.passwords.changePassword(admin.sub, body.currentPassword, body.newPassword, body.confirmPassword));
  }

  @Get("accounts/capability")
  async adminAccountCapability(@CurrentAdmin() admin: AdminClaims) {
    return data({canCreate:await this.passwords.canCreateAdminAccounts(admin.sub)});
  }

  @Post("accounts")
  async createAdminAccount(@CurrentAdmin() admin: AdminClaims, @Body() body: CreateAdminAccountDto) {
    return data(await this.passwords.createAdminAccount(admin.sub,body));
  }

  @Get("call-recording")
  async callRecording(@CurrentAdmin() admin: AdminClaims) {
    if (admin.role !== "ADMIN") throw new ForbiddenException({ code: "ADMIN_ROLE_FORBIDDEN", message: "Only administrators can manage call recording." });
    return data({
      enabled: false,
      ready: QA_AUDIO_RECORDING_RUNTIME_READY,
      mediaScope: "AUDIO_ONLY",
      scope: "EXPLICIT_QA_PAIR_ONLY",
      canEnable: false,
      playbackAvailable: false,
      reason: "Private storage, per-call consent and visible status, stop reconciliation and playback verification are required before recording can be enabled.",
    });
  }

  @Post("call-recording")
  @HttpCode(HttpStatus.OK)
  async setCallRecording(@CurrentAdmin() admin: AdminClaims, @Body() body: { enabled?: unknown }) {
    if (admin.role !== "ADMIN") throw new ForbiddenException({code:"ADMIN_ROLE_FORBIDDEN",message:"Only administrators can manage call recording."});
    if (typeof body?.enabled !== "boolean") throw new BadRequestException({code:"QA_RECORDING_INVALID",message:"Choose on or off."});
    if (body.enabled) {
      await this.prisma.adminAuditLog.create({data:{
        adminId:admin.sub, action:"QA_RECORDING_SELECTION", targetType:"CallRecording", targetId:"qa-audio",
        metadata:{ requestedEnabled:true, decision:"UNAVAILABLE", changed:false },
      }});
      throw new ConflictException({code:"QA_RECORDING_UNAVAILABLE",message:"Recording cannot be enabled until the protected media and consent workflow is verified."});
    }
    const result = await this.prisma.$transaction(async tx => {
      const previous = await tx.$queryRaw<Array<{enabled:boolean}>>`
        SELECT "enabled" FROM "qa_audio_recording_policy" WHERE "id" = 1 FOR UPDATE`;
      const policy = previous[0];
      if (!policy) throw new ConflictException({code:"QA_RECORDING_POLICY_UNAVAILABLE",message:"Recording policy unavailable."});
      await tx.$executeRaw`UPDATE "qa_audio_recording_policy" SET "enabled" = FALSE, "updated_at" = CURRENT_TIMESTAMP WHERE "id" = 1`;
      const jobs = await tx.$queryRaw<Array<{callId:string}>>`
        SELECT "call_id" AS "callId" FROM "qa_audio_recording_jobs"
        WHERE "phase" IN ('STARTING','RECORDING','STOPPING') ORDER BY "call_id" FOR UPDATE`;
      for (const job of jobs) await recordQaLifecycleTransition(tx, job.callId, {type:"REVOKE_OR_END"});
      await tx.adminAuditLog.create({ data:{
        adminId:admin.sub, action:"QA_RECORDING_SELECTION", targetType:"CallRecording", targetId:"qa-audio",
        metadata:{requestedEnabled:false, changed:policy.enabled, stopPending:jobs.length },
      } });
      return { enabled:false, stopPending:jobs.length, stopConfirmed:false }; // Worker/provider readback is not implemented yet.
    });
    return data(result);
  }

  @Get("call-routing")
  async callRouting(@CurrentAdmin() admin: AdminClaims) {
    if (!canManageCallRouting(admin.role)) throw new ForbiddenException({ code: "ADMIN_ROLE_FORBIDDEN", message: "Only administrators can manage call routing." });
    return data(callRoutingStatus(currentRoutingConfiguration(), await readCallRouting(this.prisma)));
  }

  @Post("call-routing")
  @HttpCode(HttpStatus.OK)
  async selectCallRouting(@CurrentAdmin() admin: AdminClaims, @Body() body: { route?: unknown }) {
    if (!canManageCallRouting(admin.role)) throw new ForbiddenException({ code: "ADMIN_ROLE_FORBIDDEN", message: "Only administrators can manage call routing." });
    const route = body?.route;
    if (route !== "LIVEKIT" && route !== "P2P") throw new BadRequestException({ code: "INVALID_CALL_ROUTE", message: "Choose LiveKit or peer-to-peer." });
    const result = await this.prisma.$transaction(async tx => {
      const previous = await readCallRouting(tx, true);
      const config = currentRoutingConfiguration();
      const decision = routingSelectionDecision(route, config, previous);
      const changed = decision === "CHANGE";
      if (changed) await writeCallRouting(tx, route);
      await tx.adminAuditLog.create({ data: {
        adminId: admin.sub, action: "CALL_ROUTING_SELECTION", targetType: "CallRouting", targetId: "one-to-one",
        metadata: { requestedRoute: route, previousRoute: previous, decision, changed },
      } });
      return { decision, changed, status: callRoutingStatus(config, changed ? route : previous) };
    });
    if (result.decision === "P2P_NOT_READY") throw new ConflictException({ code: result.decision, message: "Peer-to-peer calls are not ready; the existing route was not changed." });
    if (result.decision === "LIVEKIT_UNAVAILABLE") throw new ConflictException({ code: result.decision, message: "LiveKit is not configured for calls; the existing route was not changed." });
    return data({ ...result.status, changed: result.changed });
  }

  @Get("overview")
  async overview(@CurrentAdmin() admin: AdminClaims) {
    this.requireReadAccess(admin, "overview");
    const [users, activeCalls, pendingReports, pendingCreators, liveRooms, ledgerEntries] = await Promise.all([
      this.prisma.user.count({ where: { status: { not: "DELETION_PENDING" } } }),
      this.prisma.callSession.count({ where: { status: { in: ["RINGING", "ACTIVE"] } } }),
      this.prisma.safetyReport.count({ where: { status: { in: ["OPEN", "REVIEWING"] } } }),
      this.prisma.creatorApplication.count({ where: { status: "PENDING" } }),
      this.prisma.liveRoom.count({ where: { status: "LIVE" } }),
      this.prisma.ledgerEntry.count(),
    ]);
    return data({
      metrics: { users, activeCalls, pendingReports, pendingCreators, liveRooms, ledgerEntries },
      generatedAt: new Date().toISOString(),
    });
  }

  @Get("users")
  async users(@CurrentAdmin() admin: AdminClaims, @Query() query: AdminUsersQueryDto) {
    this.requireReadAccess(admin, "users");
    const { page, limit, skip } = pagination(query);
    const term = query.q?.trim();
    const where: Prisma.UserWhereInput = {
      ...(query.status ? { status: query.status } : {}),
      ...(query.developmentSeed ? { isDevelopmentSeed: query.developmentSeed === "true" } : {}),
      ...(term ? { OR: [
        { nickname: { contains: term, mode: "insensitive" as const } },
        ...(isUuid(term) ? [{ id: term }] : []),
      ] } : {}),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.user.findMany({
        where, orderBy: { createdAt: "desc" }, skip, take: limit,
        select: { id: true, phoneE164: true, nickname: true, avatarUrl: true, status: true, presencePreference: true, presencePreferenceExpiresAt: true, isDevelopmentSeed: true, createdAt: true, lastSeenAt: true },
      }),
      this.prisma.user.count({ where }),
    ]);
    return data({
      items: rows.map((user) => ({
        id: user.id,
        phoneMasked: maskPhone(user.phoneE164),
        nickname: user.nickname,
        avatarUrl: user.avatarUrl,
        status: user.status,
        presencePreference: user.presencePreference,
        presencePreferenceExpiresAt: user.presencePreferenceExpiresAt?.toISOString() ?? null,
        isDevelopmentSeed: user.isDevelopmentSeed,
        createdAt: user.createdAt.toISOString(),
        lastSeenAt: user.lastSeenAt?.toISOString() ?? null,
      })),
      page, pageSize: limit, total,
    });
  }

  @Get("users/:id")
  async userDetails(@CurrentAdmin() admin: AdminClaims, @Param("id", ParseUUIDPipe) id: string) {
    if (!canReadUserDetails(admin.role)) {
      throw new ForbiddenException({ code: "ADMIN_ROLE_FORBIDDEN", message: "Your administrator role cannot view member details." });
    }
    const user = await this.prisma.user.findUnique({
      where: { id },
      select: {
        id: true, phoneE164: true, nickname: true, status: true, celebrityApproved: true, presencePreference: true, presencePreferenceExpiresAt: true, isDevelopmentSeed: true,
        createdAt: true, lastSeenAt: true,
        _count: { select: { reportsAbout: true, initiatedCalls: true, receivedCalls: true, blocksReceived: true } },
      },
    });
    if (!user) throw new NotFoundException({ code: "USER_NOT_FOUND", message: "Member was not found." });

    const accessHistory = await this.prisma.adminAuditLog.findMany({
      where: { targetType: "User", targetId: id },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: 10,
      select: { action: true, createdAt: true, admin: { select: { displayName: true, role: true } } },
    });
    return data({
      id: user.id,
      phoneMasked: maskPhone(user.phoneE164),
      nickname: user.nickname,
      celebrityApproved: user.celebrityApproved,
      status: user.status,
      presencePreference: user.presencePreference,
      presencePreferenceExpiresAt: user.presencePreferenceExpiresAt?.toISOString() ?? null,
      isDevelopmentSeed: user.isDevelopmentSeed,
      createdAt: user.createdAt.toISOString(),
      lastSeenAt: user.lastSeenAt?.toISOString() ?? null,
      activity: {
        reportsReceived: user._count.reportsAbout,
        callsInitiated: user._count.initiatedCalls,
        callsReceived: user._count.receivedCalls,
        blocksReceived: user._count.blocksReceived,
      },
      accessHistory: accessHistory.map((entry) => ({
        action: entry.action,
        createdAt: entry.createdAt.toISOString(),
        administrator: entry.admin.displayName,
        administratorRole: entry.admin.role,
      })),
    });
  }

  @Post("users/:id/access")
  @HttpCode(HttpStatus.OK)
  async updateUserAccess(
    @CurrentAdmin() admin: AdminClaims,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() body: AdminUserAccessDto,
  ) {
    if (!canManageUserAccess(admin.role)) {
      throw new ForbiddenException({ code: "ADMIN_ROLE_FORBIDDEN", message: "Your administrator role cannot change member access." });
    }
    try {
      return data(await this.prisma.$transaction(async (tx) => {
        const user = await tx.user.findUnique({ where: { id }, select: { id: true, status: true, updatedAt: true } });
        if (!user) throw new NotFoundException({ code: "USER_NOT_FOUND", message: "Member was not found." });
        if (user.status === "DELETION_PENDING") {
          throw new ConflictException({ code: "USER_ACCESS_UNAVAILABLE", message: "A member pending deletion cannot be suspended or reactivated." });
        }
        if (body.expectedStatus !== undefined && user.status !== body.expectedStatus) {
          throw new ConflictException({ code: "USER_ACCESS_CHANGED", message: "Member access changed since you reviewed it. Refresh and confirm again." });
        }
        if (user.status === body.status) {
          return { id: user.id, status: user.status, updatedAt: user.updatedAt.toISOString(), revokedSessions: 0 };
        }

        const transition = await tx.user.updateMany({ where: { id, status: user.status }, data: { status: body.status } });
        if (transition.count !== 1) {
          throw new ConflictException({ code: "USER_ACCESS_CHANGED", message: "Another administrator changed this member's access. Refresh the user list." });
        }
        const revokedSessions = body.status === "SUSPENDED"
          ? (await tx.refreshSession.updateMany({ where: { userId: id, revokedAt: null }, data: { revokedAt: new Date() } })).count
          : 0;
        const updated = await tx.user.findUniqueOrThrow({ where: { id }, select: { id: true, status: true, updatedAt: true } });
        await tx.adminAuditLog.create({ data: {
          adminId: admin.sub,
          action: body.status === "SUSPENDED" ? "USER_SUSPENDED" : "USER_REACTIVATED",
          targetType: "User",
          targetId: id,
          metadata: { previousStatus: user.status, status: updated.status, revokedSessions },
        } });
        return { id: updated.id, status: updated.status, updatedAt: updated.updatedAt.toISOString(), revokedSessions };
      }, { isolationLevel: "Serializable" }));
    } catch (error) {
      if (isSerializationError(error)) throw new ConflictException({ code: "USER_ACCESS_CHANGED", message: "Another administrator changed this member's access. Refresh the user list." });
      throw error;
    }
  }

  @Get("creators")
  async creators(@CurrentAdmin() admin: AdminClaims, @Query() query: AdminListQueryDto) {
    this.requireReadAccess(admin, "creators");
    const { page, limit, skip } = pagination(query);
    const [items, total] = await this.prisma.$transaction([
      this.prisma.creatorApplication.findMany({
        orderBy: { createdAt: "desc" }, skip, take: limit,
        include: { user: { select: { id: true, nickname: true, isDevelopmentSeed: true } } },
      }),
      this.prisma.creatorApplication.count(),
    ]);
    const ids=[...new Set(items.flatMap(item=>item.plannedRoomInterestIds??[]))];
    const interests=ids.length?await this.prisma.interestMaster.findMany({where:{id:{in:ids}},select:{id:true,displayName:true}}):[];
    const names=new Map(interests.map(item=>[item.id,item.displayName]));
    return data({
      items: items.map((item) => ({
        id: item.id, userId: item.userId, nickname: item.user.nickname, displayName: item.displayName,plannedRoomInterests:(item.plannedRoomInterestIds??[]).map(id=>names.get(id)??id),
        introduction: item.introduction, plannedRoomTitle:item.plannedRoomTitle,plannedRoomLanguage:item.plannedRoomLanguage,plannedRoomPurpose:item.plannedRoomPurpose,plannedRoomInterestIds:item.plannedRoomInterestIds, status: item.status, isDevelopmentSeed: item.user.isDevelopmentSeed,
        createdAt: item.createdAt.toISOString(),
      })),
      page, pageSize: limit, total,
    });
  }

  @Post("creators/:id/review")
  @HttpCode(HttpStatus.OK)
  async reviewCreator(@CurrentAdmin() admin: AdminClaims, @Param("id") id: string, @Body() body: ReviewCreatorDto) {
    if (!canReviewCreator(admin.role)) {
      throw new ForbiddenException({ code: "ADMIN_ROLE_FORBIDDEN", message: "Your administrator role cannot review creator applications." });
    }
    try {
      return data(await this.prisma.$transaction(async (tx) => {
        const application = await tx.creatorApplication.findUnique({ where: { id }, select: { id: true, status: true } });
        if (!application) throw new NotFoundException({ code: "CREATOR_APPLICATION_NOT_FOUND", message: "Creator application was not found." });
        if (application.status !== "PENDING") throw new ConflictException({ code: "CREATOR_APPLICATION_NOT_PENDING", message: "Only a pending creator application can be reviewed." });
        const transition = await tx.creatorApplication.updateMany({ where: { id, status: "PENDING" }, data: { status: body.status,...(body.status==="REJECTED"?{hostNameKey:null}:{}) } });
        if (transition.count !== 1) throw new ConflictException({ code: "CREATOR_APPLICATION_ALREADY_REVIEWED", message: "This application was already reviewed. Refresh the queue." });
        const updated = await tx.creatorApplication.findUniqueOrThrow({ where: { id }, select: { id: true, status: true, updatedAt: true } });
        await tx.adminAuditLog.create({ data: { adminId: admin.sub, action: `CREATOR_APPLICATION_${body.status}`, targetType: "CreatorApplication", targetId: id, metadata: { previousStatus: application.status, status: body.status } } });
        return { id: updated.id, status: updated.status, updatedAt: updated.updatedAt.toISOString() };
      }, { isolationLevel: "Serializable" }));
    } catch (error) {
      if (isSerializationError(error)) throw new ConflictException({ code: "CREATOR_APPLICATION_CHANGED", message: "Another administrator updated this application. Refresh the queue." });
      throw error;
    }
  }

  @Patch("users/:id/celebrity")
  @HttpCode(HttpStatus.OK)
  async designateCelebrity(@CurrentAdmin() admin: AdminClaims, @Param("id", ParseUUIDPipe) id: string, @Body() body: AdminCelebrityDesignationDto) {
    if (!canManageCelebrityDesignation(admin.role)) {
      throw new ForbiddenException({ code: "ADMIN_ROLE_FORBIDDEN", message: "Only administrators can manage celebrity designation." });
    }
    const reason = typeof body.reason === "string" ? body.reason.trim() : "";
    const qaFeatured = body.qaFeatured === true;
    if (typeof body.approved !== "boolean" || (body.qaFeatured !== undefined && typeof body.qaFeatured !== "boolean") || reason.length < 3 || reason.length > 240) {
      throw new ConflictException({ code: "CELEBRITY_REVIEW_REASON_REQUIRED", message: "An explicit review decision and private reason are required." });
    }
    try {
      return data(await this.prisma.$transaction(async (tx) => {
        const user = await tx.user.findUnique({
          where: { id },
          select: { id: true, celebrityApproved: true, featuredCelebrityQa: true, phoneE164: true, status: true, qaTestAccount: true, isDevelopmentSeed: true, dateOfBirth: true, acceptedPrivacyAt: true, acceptedTermsAt: true, updatedAt: true },
        });
        if (!user) throw new NotFoundException({ code: "USER_NOT_FOUND", message: "Member was not found." });
        if (qaFeatured) {
          if (!(await qaFeaturedTarget(user, admin.sub)) || user.celebrityApproved) throw new ForbiddenException({ code:"QA_FEATURED_CELEBRITY_FORBIDDEN", message:"This private designation is limited to the owner-bound QA profile." });
          if (user.featuredCelebrityQa === body.approved) return { id, featuredCelebrity: user.featuredCelebrityQa, changed:false };
          const transition=await tx.user.updateMany({where:{id,featuredCelebrityQa:user.featuredCelebrityQa,updatedAt:user.updatedAt},data:{featuredCelebrityQa:body.approved}});
          if(transition.count!==1) throw new ConflictException({code:"CELEBRITY_DESIGNATION_CHANGED",message:"Member changed during review. Refresh the member record."});
          await tx.adminAuditLog.create({data:{adminId:admin.sub,action:body.approved?"QA_FEATURED_CELEBRITY_APPROVED":"QA_FEATURED_CELEBRITY_REVOKED",targetType:"User",targetId:id,metadata:{previous:user.featuredCelebrityQa,approved:body.approved,reason}}});
          return {id,featuredCelebrity:body.approved,changed:true};
        }
        if (body.approved && (user.status !== "ACTIVE" || user.qaTestAccount || user.featuredCelebrityQa || user.isDevelopmentSeed || !user.dateOfBirth || calculateAge(user.dateOfBirth) < 18 || !user.acceptedTermsAt || !user.acceptedPrivacyAt)) {
          throw new ConflictException({ code: "CELEBRITY_DESIGNATION_UNAVAILABLE", message: "Only eligible, active adult members can receive celebrity designation." });
        }
        if (user.celebrityApproved === body.approved) return { id, celebrityApproved: user.celebrityApproved, changed: false };
        const transition = await tx.user.updateMany({ where: { id, celebrityApproved: user.celebrityApproved, updatedAt: user.updatedAt }, data: { celebrityApproved: body.approved } });
        if (transition.count !== 1) throw new ConflictException({ code: "CELEBRITY_DESIGNATION_CHANGED", message: "Member changed during review. Refresh the member record." });
        await tx.adminAuditLog.create({ data: { adminId: admin.sub, action: body.approved ? "CELEBRITY_APPROVED" : "CELEBRITY_REVOKED", targetType: "User", targetId: id, metadata: { previous: user.celebrityApproved, approved: body.approved, reason } } });
        return { id, celebrityApproved: body.approved, changed: true };
      }, { isolationLevel: "Serializable" }));
    } catch (error) {
      if (isSerializationError(error)) throw new ConflictException({ code: "CELEBRITY_DESIGNATION_CHANGED", message: "Another administrator updated the member. Refresh the member record." });
      throw error;
    }
  }

  @Get("audit-logs")
  async auditLogs(@CurrentAdmin() admin: AdminClaims, @Query() query: AdminListQueryDto) {
    this.requireReadAccess(admin, "audit");
    const { page, limit, skip } = pagination(query);
    const [items, total] = await this.prisma.$transaction([
      this.prisma.adminAuditLog.findMany({ orderBy: [{ createdAt: "desc" }, { id: "desc" }], skip, take: limit, include: { admin: { select: { email: true, displayName: true, role: true } } } }),
      this.prisma.adminAuditLog.count(),
    ]);
    return data({ items: items.map((item) => ({ id: item.id, action: item.action, targetType: item.targetType, targetId: item.targetId, metadata: item.metadata, admin: item.admin, createdAt: item.createdAt.toISOString() })), page, pageSize: limit, total });
  }

  @Get("contact-inquiries")
  async contactInquiries(@CurrentAdmin() admin: AdminClaims, @Query() query: AdminListQueryDto) {
    this.requireReadAccess(admin, "support");
    const { page, limit } = pagination(query);
    return data(await this.support.listContacts(page, limit));
  }

  @Patch("contact-inquiries/:id/status")
  async updateContactInquiry(@CurrentAdmin() admin: AdminClaims, @Param("id", ParseUUIDPipe) id: string, @Body() body: UpdatePublicRequestStatusDto) {
    if (!canManagePublicSupport(admin.role)) throw new ForbiddenException({ code: "ADMIN_ROLE_FORBIDDEN", message: "Your administrator role cannot manage public support requests." });
    return data(await this.updatePublicRequestStatus(admin, "ContactInquiry", id, body.status));
  }

  @Get("account-deletion-requests")
  async accountDeletionRequests(@CurrentAdmin() admin: AdminClaims, @Query() query: AdminListQueryDto) {
    this.requireReadAccess(admin, "support");
    const { page, limit } = pagination(query);
    return data(await this.support.listDeletionRequests(page, limit));
  }

  @Patch("account-deletion-requests/:id/status")
  async updateAccountDeletionRequest(@CurrentAdmin() admin: AdminClaims, @Param("id", ParseUUIDPipe) id: string, @Body() body: UpdatePublicRequestStatusDto) {
    if (!canManagePublicSupport(admin.role)) throw new ForbiddenException({ code: "ADMIN_ROLE_FORBIDDEN", message: "Your administrator role cannot manage public support requests." });
    return data(await this.updatePublicRequestStatus(admin, "AccountDeletionRequest", id, body.status));
  }

  @Get("reports")
  async reports(@CurrentAdmin() admin: AdminClaims, @Query() query: AdminListQueryDto) {
    this.requireReadAccess(admin, "reports");
    const { page, limit, skip } = pagination(query);
    const [items, total] = await this.prisma.$transaction([
      this.prisma.safetyReport.findMany({
        orderBy: { createdAt: "desc" }, skip, take: limit,
        include: {
          reporter: { select: { id: true, nickname: true } },
          subject: { select: { id: true, nickname: true, isDevelopmentSeed: true } },
        },
      }),
      this.prisma.safetyReport.count(),
    ]);
    return data({
      items: items.map((item) => ({
        id: item.id, reporter: item.reporter, subject: item.subject, category: item.category,
        details: item.details, status: item.status, createdAt: item.createdAt.toISOString(),
      })),
      page, pageSize: limit, total,
    });
  }

  @Post("reports/:id/review")
  @HttpCode(HttpStatus.OK)
  async reviewReport(@CurrentAdmin() admin: AdminClaims, @Param("id", ParseUUIDPipe) id: string, @Body() body: ReviewSafetyReportDto) {
    if (!canReviewSafetyReports(admin.role)) {
      throw new ForbiddenException({ code: "ADMIN_ROLE_FORBIDDEN", message: "Your administrator role cannot review safety reports." });
    }
    try {
      return data(await this.prisma.$transaction(async (tx) => {
        const report = await tx.safetyReport.findUnique({ where: { id }, select: { id: true, status: true, updatedAt: true } });
        if (!report) throw new NotFoundException({ code: "SAFETY_REPORT_NOT_FOUND", message: "Safety report was not found." });
        if (report.status === body.status) return { id: report.id, status: report.status, updatedAt: report.updatedAt.toISOString() };
        if (report.status === "RESOLVED" || report.status === "DISMISSED") {
          throw new ConflictException({ code: "SAFETY_REPORT_CLOSED", message: "This safety report is already closed." });
        }
        const transition = await tx.safetyReport.updateMany({ where: { id, status: report.status }, data: { status: body.status } });
        if (transition.count !== 1) throw new ConflictException({ code: "SAFETY_REPORT_CHANGED", message: "Another administrator updated this report. Refresh the queue." });
        const updated = await tx.safetyReport.findUniqueOrThrow({ where: { id }, select: { id: true, status: true, updatedAt: true } });
        await tx.adminAuditLog.create({ data: {
          adminId: admin.sub,
          action: `SAFETY_REPORT_${body.status}`,
          targetType: "SafetyReport",
          targetId: id,
          metadata: { previousStatus: report.status, status: updated.status },
        } });
        return { id: updated.id, status: updated.status, updatedAt: updated.updatedAt.toISOString() };
      }, { isolationLevel: "Serializable" }));
    } catch (error) {
      if (isSerializationError(error)) throw new ConflictException({ code: "SAFETY_REPORT_CHANGED", message: "Another administrator updated this report. Refresh the queue." });
      throw error;
    }
  }

  @Get("calls")
  async calls(@CurrentAdmin() admin: AdminClaims, @Query() query: AdminListQueryDto) {
    this.requireReadAccess(admin, "calls");
    const { page, limit, skip } = pagination(query);
    const [items, total] = await this.prisma.$transaction([
      this.prisma.callSession.findMany({
        orderBy: { createdAt: "desc" }, skip, take: limit,
        include: {
          initiator: { select: { id: true, nickname: true } },
          receiver: { select: { id: true, nickname: true } },
        },
      }),
      this.prisma.callSession.count(),
    ]);
    return data({
      items: items.map((item) => ({
        id: item.id, mode: item.mode, status: item.status,
        provider: item.provider, initiator: item.initiator, receiver: item.receiver,
        createdAt: item.createdAt.toISOString(), startedAt: item.startedAt?.toISOString() ?? null,
        endedAt: item.endedAt?.toISOString() ?? null,
      })),
      page, pageSize: limit, total,
    });
  }

  @Get("rooms")
  async rooms(@CurrentAdmin() admin: AdminClaims, @Query() query: AdminListQueryDto) {
    this.requireReadAccess(admin, "rooms");
    const { page, limit, skip } = pagination(query);
    const [items, total] = await this.prisma.$transaction([
      this.prisma.liveRoom.findMany({
        orderBy: { createdAt: "desc" }, skip, take: limit,
        include: { host: { select: { id: true, nickname: true, isDevelopmentSeed: true } } },
      }),
      this.prisma.liveRoom.count(),
    ]);
    return data({
      items: items.map((item) => ({
        id: item.id, title: item.title, language: item.language, status: item.status, host: item.host,
        createdAt: item.createdAt.toISOString(), endedAt: item.endedAt?.toISOString() ?? null,
      })),
      page, pageSize: limit, total,
    });
  }

  @Get("revenue-readiness")
  @Header("Cache-Control", "private, no-store")
  revenueReadiness(@CurrentAdmin() admin: AdminClaims) {
    return data(revenueReadiness(admin.role));
  }

  @Get("finance")
  async finance(@CurrentAdmin() admin: AdminClaims, @Query() query: AdminFinanceQueryDto) {
    this.requireReadAccess(admin, "finance");
    const { page, limit, skip } = pagination(query);
    const [items, total, credits, debits] = await Promise.all([
      this.prisma.ledgerEntry.findMany({
        orderBy: { createdAt: "desc" }, skip, take: limit,
        include: { user: { select: { id: true, nickname: true } } },
      }),
      this.prisma.ledgerEntry.count(),
      this.prisma.ledgerEntry.aggregate({ where: { direction: "CREDIT" }, _sum: { credits: true }, _count: { id: true } }),
      this.prisma.ledgerEntry.aggregate({ where: { direction: "DEBIT" }, _sum: { credits: true }, _count: { id: true } }),
    ]);
    const creditTotal = credits._sum.credits ?? 0;
    const debitTotal = debits._sum.credits ?? 0;
    return data({
      items: items.map((item) => ({
        id: item.id, direction: item.direction, credits: item.credits, reason: item.reason,
        user: item.user, createdAt: item.createdAt.toISOString(),
      })),
      page, pageSize: limit, total,
      totals: {
        creditEntries: credits._count.id,
        debitEntries: debits._count.id,
        creditsOutstanding: creditTotal - debitTotal,
      },
      unit: "DEMO_UCOINS",
      isSimulation: true,
      hasCashValue: false,
      purchasable: false,
      redeemable: false,
      realMoneyEnabled: false,
    });
  }

  private requireReadAccess(admin: AdminClaims, resource: AdminReadResource): void {
    if (!canReadAdminResource(admin.role, resource)) {
      throw new ForbiddenException({ code: "ADMIN_ROLE_FORBIDDEN", message: "Your administrator role cannot view this section." });
    }
  }

  private async updatePublicRequestStatus(admin: AdminClaims, kind: "ContactInquiry" | "AccountDeletionRequest", id: string, status: PublicRequestStatus) {
    const targetType = kind;
    return this.prisma.$transaction(async (tx) => {
      const current = kind === "ContactInquiry"
        ? await tx.contactInquiry.findUnique({ where: { id }, select: { id: true, status: true } })
        : await tx.accountDeletionRequest.findUnique({ where: { id }, select: { id: true, status: true } });
      if (!current) throw new NotFoundException({ code: "PUBLIC_REQUEST_NOT_FOUND", message: "Public support request was not found." });
      if (current.status === status) return { id, status, updatedAt: new Date().toISOString() };
      const changed = kind === "ContactInquiry"
        ? await tx.contactInquiry.updateMany({ where: { id, status: current.status }, data: { status } })
        : await tx.accountDeletionRequest.updateMany({ where: { id, status: current.status }, data: { status } });
      if (changed.count !== 1) throw new ConflictException({ code: "PUBLIC_REQUEST_CHANGED", message: "Another administrator updated this request. Refresh the list." });
      const updated = kind === "ContactInquiry"
        ? await tx.contactInquiry.findUniqueOrThrow({ where: { id }, select: { id: true, status: true, updatedAt: true } })
        : await tx.accountDeletionRequest.findUniqueOrThrow({ where: { id }, select: { id: true, status: true, updatedAt: true } });
      await tx.adminAuditLog.create({ data: {
        adminId: admin.sub,
        action: `${kind === "ContactInquiry" ? "CONTACT_INQUIRY" : "ACCOUNT_DELETION_REQUEST"}_${status}`,
        targetType,
        targetId: id,
        metadata: { previousStatus: current.status, status },
      } });
      return { id: updated.id, status: updated.status, updatedAt: updated.updatedAt.toISOString() };
    }, { isolationLevel: "Serializable" });
  }
}

function pagination(query: AdminListQueryDto): { page: number; limit: number; skip: number } {
  const page = Math.min(1_000_000, Math.max(1, Number(query.page) || 1));
  const limit = Math.min(100, Math.max(1, Number(query.limit) || 20));
  return { page, limit, skip: (page - 1) * limit };
}

function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

function isSerializationError(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "P2034";
}
