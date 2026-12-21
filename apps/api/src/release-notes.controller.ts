import {
  BadRequestException, Body, ConflictException, Controller, ForbiddenException, Get,
  NotFoundException, Param, ParseUUIDPipe, Patch, Post, Query, UseGuards,
} from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { AdminAuthGuard, type AdminClaims } from "./admin-auth.guard.js";
import { canManageReleaseNotes } from "./admin-authorization.js";
import { CurrentAdmin } from "./admin-current.decorator.js";
import { data } from "./http.js";
import { PrismaService } from "./prisma.service.js";
import {
  AdminReleaseNotesQueryDto, CreateReleaseNoteDto, PublicReleaseNotesQueryDto, ReleaseNotePublicationDto,
} from "./release-notes.dto.js";

const publicFields = {
  platform: true, appVersion: true, buildId: true, releasedAt: true, fixes: true, improvements: true,
} as const;
const adminFields = { ...publicFields, id: true, channel: true, publishedAt: true, createdAt: true } as const;
const newestFirst = [{ releasedAt: "desc" }, { id: "desc" }] satisfies Prisma.ReleaseNoteOrderByWithRelationInput[];

function requireReleaseAdmin(admin: AdminClaims) {
  if (!canManageReleaseNotes(admin.role)) {
    throw new ForbiddenException({ code: "ADMIN_ROLE_FORBIDDEN", message: "Only administrators can manage release notes." });
  }
}

@Controller("release-notes")
export class ReleaseNotesController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  async list(@Query() query: PublicReleaseNotesQueryDto) {
    const now = new Date();
    return data(await this.prisma.releaseNote.findMany({
      where: { platform: query.platform, channel: "PUBLIC", releasedAt: { lte: now }, publishedAt: { lte: now } },
      orderBy: newestFirst,
      take: query.limit ?? 20,
      select: publicFields,
    }));
  }
}

@Controller("admin/release-notes")
@UseGuards(AdminAuthGuard)
export class AdminReleaseNotesController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  async list(@CurrentAdmin() admin: AdminClaims, @Query() query: AdminReleaseNotesQueryDto) {
    requireReleaseAdmin(admin);
    return data(await this.prisma.releaseNote.findMany({
      where: { ...(query.platform ? { platform: query.platform } : {}), ...(query.channel ? { channel: query.channel } : {}) },
      orderBy: newestFirst, take: query.limit ?? 20, select: adminFields,
    }));
  }

  @Post()
  async create(@CurrentAdmin() admin: AdminClaims, @Body() body: CreateReleaseNoteDto) {
    requireReleaseAdmin(admin);
    if (body.fixes.length + body.improvements.length === 0) {
      throw new BadRequestException({ code: "RELEASE_NOTE_EMPTY", message: "Add a fix or improvement." });
    }
    try {
      return data(await this.prisma.$transaction(async tx => {
        const note = await tx.releaseNote.create({
          data: {
            platform: body.platform, appVersion: body.appVersion, buildId: body.buildId,
            channel: body.channel ?? "PRIVATE_QA", releasedAt: new Date(body.releasedAt),
            fixes: body.fixes, improvements: body.improvements,
          },
          select: adminFields,
        });
        await tx.adminAuditLog.create({ data: {
          adminId: admin.sub, action: "RELEASE_NOTE_CREATED", targetType: "ReleaseNote", targetId: note.id,
          metadata: { platform: note.platform, appVersion: note.appVersion, buildId: note.buildId, channel: note.channel },
        } });
        return note;
      }));
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        throw new ConflictException({ code: "RELEASE_NOTE_DUPLICATE", message: "A release note already exists for this platform, version and build." });
      }
      throw error;
    }
  }

  @Patch(":id/publication")
  async publication(
    @CurrentAdmin() admin: AdminClaims, @Param("id", new ParseUUIDPipe()) id: string, @Body() body: ReleaseNotePublicationDto,
  ) {
    requireReleaseAdmin(admin);
    return data(await this.prisma.$transaction(async tx => {
      const current = await tx.releaseNote.findUnique({ where: { id }, select: adminFields });
      if (!current) throw new NotFoundException({ code: "RELEASE_NOTE_NOT_FOUND", message: "Release note not found." });
      const publish = body.published === true;
      if (publish && current.channel !== "PUBLIC") {
        throw new ConflictException({ code: "RELEASE_NOTE_PRIVATE", message: "Private QA notes cannot be published." });
      }
      if (publish === (current.publishedAt !== null)) return current;
      const publishedAt = publish ? new Date() : null;
      const match = await tx.releaseNote.updateMany({
        where: { id, channel: "PUBLIC", publishedAt: current.publishedAt }, data: { publishedAt },
      });
      if (match.count !== 1) {
        throw new ConflictException({ code: "RELEASE_NOTE_CHANGED", message: "Publication changed. Refresh and try again." });
      }
      await tx.adminAuditLog.create({ data: {
        adminId: admin.sub, action: publish ? "RELEASE_NOTE_PUBLISHED" : "RELEASE_NOTE_UNPUBLISHED",
        targetType: "ReleaseNote", targetId: id,
      } });
      return { ...current, publishedAt };
    }));
  }
}
