import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { AccountStatus, AdminRole, MatrimonyInterestStatus, MatrimonyVerificationReviewStatus, Prisma, UserGender } from "@prisma/client";
import { calculateAge, toUserProfile } from "./users.js";
import { PrismaService } from "./prisma.service.js";
import type { SaveMatrimonyProfileDto } from "./matrimony.dto.js";
import { configuration } from "./config.js";

const userInclude = {
  defaultAvatar: { select: { id: true, avatarCode: true, genderCategory: true, assetKey: true, displayName: true } },
  initiatedCalls: { where: { status: { in: ["QUEUED", "RINGING", "ACTIVE"] } }, select: { id: true } },
  receivedCalls: { where: { status: { in: ["QUEUED", "RINGING", "ACTIVE"] } }, select: { id: true } },
  matrimonyProfile: { select: { city: true } },
} satisfies Prisma.UserInclude;

const profileInclude = { user: { include: userInclude } } satisfies Prisma.MatrimonyProfileInclude;

export type MatrimonyCandidate = {
  id: string;
  nickname: string;
  age: number;
  avatarUrl: string | null;
  defaultAvatar: ReturnType<typeof toUserProfile>["defaultAvatar"];
  gender: UserGender | null;
  languages: string[];
  city: string | null;
  countryCode: string;
  presence: import("@uokay/contracts").UserPresence;
  audioCallsEnabled: boolean;
  videoCallsEnabled: boolean;
  intent: string;
  introduction: string;
  education: string | null;
  profession: string | null;
  sharedLanguages: string[];
  sharedCityPreference: boolean;
  isShortlisted: boolean;
};

export type MatchPreferences = {
  minAge: number;
  maxAge: number;
  preferredCities: string[];
  preferredLanguages: string[];
  preferredGenders: UserGender[];
  gender: UserGender | null;
  city: string | null;
  languages: string[];
};

export type MatrimonyInterestView = {
  id: string;
  status: MatrimonyInterestStatus;
  message: string | null;
  createdAt: string;
  matched: boolean;
  user: Pick<MatrimonyCandidate, "id" | "nickname" | "age" | "avatarUrl" | "defaultAvatar" | "gender" | "languages" | "city" | "countryCode">;
};

@Injectable()
export class MatrimonyService {
  constructor(private readonly prisma: PrismaService) {}

  async profile(userId: string) {
    await this.requireEligibleMember(userId);
    return this.prisma.matrimonyProfile.findUnique({ where: { userId } });
  }

  async verificationStatus(userId: string) {
    await this.requireEligibleMember(userId);
    const request = await this.prisma.matrimonyVerificationRequest.findUnique({ where: { userId } });
    return request ? toVerificationView(request) : null;
  }

  async requestVerificationReview(userId: string) {
    await this.requireOptedInMember(userId);
    const current = await this.prisma.matrimonyVerificationRequest.findUnique({ where: { userId } });
    if (current && current.status !== MatrimonyVerificationReviewStatus.DECLINED) return toVerificationView(current);
    const request = await this.prisma.matrimonyVerificationRequest.upsert({
      where: { userId },
      create: { userId },
      update: { status: MatrimonyVerificationReviewStatus.PENDING, requestedAt: new Date(), reviewedAt: null, reviewedByAdminId: null, reviewerNote: null },
    });
    return toVerificationView(request);
  }

  async listVerificationReviews(adminRole: AdminRole) {
    this.requireLocalAdminReview(adminRole);
    const requests = await this.prisma.matrimonyVerificationRequest.findMany({
      where: { status: MatrimonyVerificationReviewStatus.PENDING, user: { status: AccountStatus.ACTIVE, dateOfBirth: { lte: adultBirthdateCutoff() }, matrimonyProfile: { is: { enabled: true, consentAt: { not: null } } } } },
      orderBy: [{ requestedAt: "asc" }, { id: "asc" }], take: 100,
      include: { user: { select: { id: true, nickname: true, countryCode: true, matrimonyProfile: { select: { city: true } } } } },
    });
    return requests.map((request) => ({
      id: request.id, userId: request.user.id, nickname: request.user.nickname,
      city: request.user.matrimonyProfile?.city ?? null, countryCode: request.user.countryCode,
      ...toVerificationView(request),
    }));
  }

  async reviewVerificationRequest(adminId: string, adminRole: AdminRole, requestId: string, status: "REVIEWED" | "DECLINED", note: string) {
    this.requireLocalAdminReview(adminRole);
    const cleanNote = note.trim();
    if ((status === "REVIEWED" && cleanNote !== "REVIEWED_LOCAL_PROFILE") || (status === "DECLINED" && cleanNote !== "NOT_ELIGIBLE")) {
      throw new BadRequestException({ code: "MATRIMONY_REVIEW_REASON_INVALID", message: "Choose a decision reason that matches the local review status." });
    }
    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.matrimonyVerificationRequest.findUnique({ where: { id: requestId }, include: { user: { select: { id: true, nickname: true, countryCode: true, status: true, dateOfBirth: true, matrimonyProfile: { select: { city: true, enabled: true, consentAt: true } } } } } });
      if (!existing) throw new NotFoundException({ code: "MATRIMONY_REVIEW_NOT_FOUND", message: "The review request was not found." });
      if (!existing.user.matrimonyProfile?.enabled || !existing.user.matrimonyProfile.consentAt) throw new ConflictException({ code: "MATRIMONY_PROFILE_NOT_OPTED_IN", message: "The member paused Matrimony. No review action was made." });
      if (existing.user.status !== AccountStatus.ACTIVE || !existing.user.dateOfBirth || calculateAge(existing.user.dateOfBirth) < 18) throw new ConflictException({ code: "MATRIMONY_MEMBER_UNAVAILABLE", message: "This member is no longer eligible for a local review." });
      const updated = await tx.matrimonyVerificationRequest.updateMany({
        where: { id: requestId, status: MatrimonyVerificationReviewStatus.PENDING },
        data: { status, reviewedAt: new Date(), reviewedByAdminId: adminId, reviewerNote: cleanNote },
      });
      if (updated.count !== 1) throw new ConflictException({ code: "MATRIMONY_REVIEW_ALREADY_HANDLED", message: "This review request has already been handled." });
      const saved = await tx.matrimonyVerificationRequest.findUniqueOrThrow({ where: { id: requestId }, include: { user: { select: { id: true, nickname: true, countryCode: true, matrimonyProfile: { select: { city: true } } } } } });
      await tx.adminAuditLog.create({ data: {
        adminId, action: `MATRIMONY_REVIEW_${status}`, targetType: "MatrimonyVerificationRequest", targetId: requestId,
        metadata: { userId: saved.user.id, status, note: cleanNote, verificationProviderConfigured: false },
      } });
      return { id: saved.id, userId: saved.user.id, nickname: saved.user.nickname, city: saved.user.matrimonyProfile?.city ?? null, countryCode: saved.user.countryCode, ...toVerificationView(saved) };
    });
  }

  private requireLocalAdminReview(role: AdminRole) {
    if (configuration.nodeEnv === "production") throw new ForbiddenException({ code: "MATRIMONY_REVIEW_LOCAL_ONLY", message: "This local review simulation is disabled in production." });
    if (role !== AdminRole.ADMIN) throw new ForbiddenException({ code: "ADMIN_ROLE_FORBIDDEN", message: "Only an ADMIN can manage Matrimony review requests." });
  }

  async saveProfile(userId: string, input: SaveMatrimonyProfileDto) {
    await this.requireEligibleMember(userId);
    if (input.maxAge < input.minAge) throw new BadRequestException({ code: "MATRIMONY_AGE_RANGE_INVALID", message: "Maximum age must be at least the minimum age." });
    if (input.enabled && (!input.consentToMatrimony || input.introduction.trim().length < 20 || !input.city?.trim())) {
      throw new BadRequestException({ code: "MATRIMONY_OPT_IN_INCOMPLETE", message: "Confirm Matrimony participation and complete your introduction and city before publishing." });
    }
    const values = {
      enabled: input.enabled,
      consentAt: input.enabled ? new Date() : null,
      introduction: input.introduction.trim(),
      intent: input.intent,
      city: input.city?.trim() || null,
      education: input.education?.trim() || null,
      profession: input.profession?.trim() || null,
      preferredCities: normalize(input.preferredCities),
      preferredLanguages: normalize(input.preferredLanguages),
      preferredGenders: [...new Set(input.preferredGenders)],
      minAge: input.minAge,
      maxAge: input.maxAge,
    };
    return this.prisma.matrimonyProfile.upsert({
      where: { userId },
      create: { userId, ...values },
      update: values,
    });
  }

  async discover(userId: string): Promise<MatrimonyCandidate[]> {
    const viewer = await this.requireEligibleMember(userId);
    const viewerProfile = await this.prisma.matrimonyProfile.findUnique({ where: { userId } });
    if (!viewerProfile?.enabled || !viewerProfile.consentAt) return [];
    const blocked = await this.prisma.userBlock.findMany({
      where: { OR: [{ blockerId: userId }, { blockedId: userId }] },
      select: { blockerId: true, blockedId: true },
    });
    const excluded = new Set([userId]);
    blocked.forEach((row) => { excluded.add(row.blockerId); excluded.add(row.blockedId); });
    const rows = await this.prisma.matrimonyProfile.findMany({
      where: {
        enabled: true,
        consentAt: { not: null },
        userId: { notIn: [...excluded] },
        user: { status: AccountStatus.ACTIVE, isDevelopmentSeed: false, dateOfBirth: { lte: adultBirthdateCutoff() } },
      },
      include: profileInclude,
      orderBy: [{ updatedAt: "desc" }, { id: "asc" }],
      take: 1000,
    });
    const shortlisted = new Set((await this.prisma.matrimonyShortlist.findMany({ where: { userId }, select: { targetUserId: true } })).map((row) => row.targetUserId));
    const viewerAge = calculateAge(viewer.dateOfBirth!);
    const viewerPrefs: MatchPreferences = { ...viewerProfile, gender: viewer.gender, city: viewerProfile.city, languages: viewer.languages };
    return rows.flatMap((row): MatrimonyCandidate[] => {
      const age = calculateAge(row.user.dateOfBirth!);
      const candidatePrefs: MatchPreferences = { ...row, gender: row.user.gender, languages: row.user.languages };
      if (!isCandidateCompatible(viewerPrefs, viewerAge, candidatePrefs, age)) return [];
      const publicProfile = toUserProfile(row.user);
      const sharedLanguages = row.user.languages.filter((language) => viewer.languages.some((item) => sameText(item, language)));
      const cityPreference = !viewerProfile.preferredCities.length || viewerProfile.preferredCities.some((city) => sameText(city, row.city ?? ""));
      return [{
        id: row.user.id,
        nickname: row.user.nickname,
        age,
        avatarUrl: row.user.avatarUrl,
        defaultAvatar: row.user.defaultAvatar ?? null,
        gender: row.user.gender,
        languages: row.user.languages,
        city: row.city,
        countryCode: row.user.countryCode,
        presence: publicProfile.presence,
        audioCallsEnabled: publicProfile.audioCallsEnabled,
        videoCallsEnabled: publicProfile.videoCallsEnabled,
        intent: row.intent,
        introduction: row.introduction,
        education: row.education,
        profession: row.profession,
        sharedLanguages,
        sharedCityPreference: cityPreference && viewerProfile.preferredCities.length > 0,
        isShortlisted: shortlisted.has(row.user.id),
      }];
    });
  }

  async shortlist(userId: string): Promise<MatrimonyCandidate[]> {
    return (await this.discover(userId)).filter((candidate) => candidate.isShortlisted);
  }

  async saveShortlist(userId: string, targetUserId: string, saved: boolean) {
    if (!saved) {
      await this.prisma.matrimonyShortlist.deleteMany({ where: { userId, targetUserId } });
      return { saved: false } as const;
    }
    const candidate = (await this.discover(userId)).some((profile) => profile.id === targetUserId);
    if (!candidate) throw new NotFoundException({ code: "MATRIMONY_PROFILE_UNAVAILABLE", message: "This profile is unavailable for shortlisting." });
    await this.prisma.matrimonyShortlist.upsert({ where: { userId_targetUserId: { userId, targetUserId } }, create: { userId, targetUserId }, update: {} });
    return { saved: true } as const;
  }

  async interests(userId: string) {
    await this.requireEligibleMember(userId);
    const [incoming, outgoing] = await Promise.all([
      this.prisma.matrimonyInterest.findMany({ where: { receiverId: userId, status: { in: [MatrimonyInterestStatus.PENDING, MatrimonyInterestStatus.ACCEPTED] } }, include: { sender: { include: userInclude } }, orderBy: { updatedAt: "desc" }, take: 100 }),
      this.prisma.matrimonyInterest.findMany({ where: { senderId: userId, status: { in: [MatrimonyInterestStatus.PENDING, MatrimonyInterestStatus.ACCEPTED] } }, include: { receiver: { include: userInclude } }, orderBy: { updatedAt: "desc" }, take: 100 }),
    ]);
    return {
      received: incoming.map((interest) => toInterestView(interest, interest.sender)),
      sent: outgoing.map((interest) => toInterestView(interest, interest.receiver)),
    };
  }

  async sendInterest(senderId: string, receiverId: string, message?: string): Promise<MatrimonyInterestView> {
    if (senderId === receiverId) throw new BadRequestException({ code: "MATRIMONY_SELF_INTEREST", message: "You cannot send interest to your own profile." });
    await this.requireOptedInMember(senderId);
    const recipient = await this.prisma.matrimonyProfile.findFirst({ where: { userId: receiverId, enabled: true, consentAt: { not: null }, user: { status: AccountStatus.ACTIVE, isDevelopmentSeed: false, dateOfBirth: { lte: adultBirthdateCutoff() } } }, include: profileInclude });
    if (!recipient) throw new NotFoundException({ code: "MATRIMONY_PROFILE_UNAVAILABLE", message: "This Matrimony profile is unavailable." });
    await this.requireNotBlocked(senderId, receiverId);
    const current = await this.prisma.matrimonyInterest.findUnique({ where: { senderId_receiverId: { senderId, receiverId } }, include: { receiver: { include: userInclude } } });
    if (current?.status === MatrimonyInterestStatus.PENDING || current?.status === MatrimonyInterestStatus.ACCEPTED) return toInterestView(current, current.receiver);
    if (current?.status === MatrimonyInterestStatus.DECLINED) throw new ConflictException({ code: "MATRIMONY_INTEREST_DECLINED", message: "This member has already declined this interest." });
    const saved = current
      ? await this.prisma.matrimonyInterest.update({ where: { id: current.id }, data: { status: MatrimonyInterestStatus.PENDING, message: message?.trim() || null, createdAt: new Date() }, include: { receiver: { include: userInclude } } })
      : await this.prisma.matrimonyInterest.create({ data: { senderId, receiverId, message: message?.trim() || null }, include: { receiver: { include: userInclude } } });
    return toInterestView(saved, saved.receiver);
  }

  async respond(receiverId: string, interestId: string, status: "ACCEPTED" | "DECLINED"): Promise<MatrimonyInterestView> {
    await this.requireOptedInMember(receiverId);
    const existing = await this.prisma.matrimonyInterest.findFirst({ where: { id: interestId, receiverId }, include: { sender: { include: userInclude }, receiver: { include: userInclude } } });
    if (!existing) throw new NotFoundException({ code: "MATRIMONY_INTEREST_NOT_FOUND", message: "This interest is no longer available." });
    if (existing.status !== MatrimonyInterestStatus.PENDING) {
      if (existing.status === status) return toInterestView(existing, existing.sender);
      throw new ConflictException({ code: "MATRIMONY_INTEREST_ALREADY_HANDLED", message: "This interest has already been handled." });
    }
    await this.requireNotBlocked(receiverId, existing.senderId);
    const update = await this.prisma.matrimonyInterest.updateMany({ where: { id: interestId, receiverId, status: MatrimonyInterestStatus.PENDING }, data: { status } });
    if (update.count !== 1) throw new ConflictException({ code: "MATRIMONY_INTEREST_ALREADY_HANDLED", message: "This interest has already been handled." });
    const saved = await this.prisma.matrimonyInterest.findUniqueOrThrow({ where: { id: interestId }, include: { sender: { include: userInclude } } });
    return toInterestView(saved, saved.sender);
  }

  private async requireEligibleMember(userId: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { id: true, status: true, dateOfBirth: true, countryCode: true, languages: true, gender: true } });
    if (!user || user.status !== AccountStatus.ACTIVE) throw new ForbiddenException({ code: "MATRIMONY_ACCOUNT_UNAVAILABLE", message: "Matrimony is unavailable for this account." });
    if (!user.dateOfBirth || calculateAge(user.dateOfBirth) < 18) throw new ForbiddenException({ code: "MATRIMONY_ADULT_ONLY", message: "Matrimony is available to adults aged 18 and over." });
    return user;
  }

  private async requireOptedInMember(userId: string) {
    await this.requireEligibleMember(userId);
    const profile = await this.prisma.matrimonyProfile.findUnique({ where: { userId }, select: { enabled: true, consentAt: true } });
    if (!profile?.enabled || !profile.consentAt) throw new ForbiddenException({ code: "MATRIMONY_OPT_IN_REQUIRED", message: "Enable your Matrimony profile and confirm consent first." });
  }

  private async requireNotBlocked(firstId: string, secondId: string) {
    const block = await this.prisma.userBlock.findFirst({ where: { OR: [{ blockerId: firstId, blockedId: secondId }, { blockerId: secondId, blockedId: firstId }] }, select: { id: true } });
    if (block) throw new ForbiddenException({ code: "MATRIMONY_PAIR_UNAVAILABLE", message: "This Matrimony interaction is unavailable." });
  }
}

function toInterestView(interest: { id: string; status: MatrimonyInterestStatus; message: string | null; createdAt: Date }, user: Parameters<typeof toCandidateUser>[0]): MatrimonyInterestView {
  return { id: interest.id, status: interest.status, message: interest.message, createdAt: interest.createdAt.toISOString(), matched: interest.status === MatrimonyInterestStatus.ACCEPTED, user: toCandidateUser(user) };
}

function toVerificationView(request: { status: MatrimonyVerificationReviewStatus; requestedAt: Date; reviewedAt: Date | null; reviewerNote: string | null }) {
  return {
    status: request.status,
    requestedAt: request.requestedAt.toISOString(),
    reviewedAt: request.reviewedAt?.toISOString() ?? null,
    reviewerNote: request.reviewerNote,
  };
}

function toCandidateUser(user: { id: string; nickname: string; dateOfBirth: Date | null; avatarUrl: string | null; bio: string | null; languages: string[]; interests: string[]; lastSeenAt: Date | null; callAvailability: "AUDIO" | "VIDEO" | null; gender: UserGender | null; audioCallsEnabled: boolean; videoCallsEnabled: boolean; defaultAvatarId: string | null; countryCode: string; defaultAvatar?: MatrimonyCandidate["defaultAvatar"] | null; initiatedCalls?: Array<{ id: string }>; receivedCalls?: Array<{ id: string }>; matrimonyProfile?: { city: string | null } | null }) {
  const publicProfile = toUserProfile(user);
  return { id: user.id, nickname: user.nickname, age: user.dateOfBirth ? calculateAge(user.dateOfBirth) : 18, avatarUrl: user.avatarUrl, defaultAvatar: user.defaultAvatar ?? null, gender: user.gender, languages: user.languages, city: user.matrimonyProfile?.city ?? null, countryCode: user.countryCode, presence: publicProfile.presence, audioCallsEnabled: publicProfile.audioCallsEnabled, videoCallsEnabled: publicProfile.videoCallsEnabled };
}

function adultBirthdateCutoff(now = new Date()): Date {
  const cutoff = new Date(now);
  cutoff.setUTCFullYear(cutoff.getUTCFullYear() - 18);
  return cutoff;
}

function normalize(values: string[]): string[] {
  return [...new Set(values.map((value) => value.trim()).filter(Boolean))];
}

function sameText(a: string, b: string): boolean { return a.trim().toLocaleLowerCase() === b.trim().toLocaleLowerCase(); }

export function isCandidateCompatible(
  viewer: MatchPreferences,
  viewerAge: number,
  candidate: MatchPreferences,
  candidateAge: number,
): boolean {
  if (viewerAge < candidate.minAge || viewerAge > candidate.maxAge || candidateAge < viewer.minAge || candidateAge > viewer.maxAge) return false;
  if (viewer.preferredGenders.length && !viewer.preferredGenders.includes(candidate.gender ?? UserGender.OTHER)) return false;
  if (candidate.preferredGenders.length && !candidate.preferredGenders.includes(viewer.gender ?? UserGender.OTHER)) return false;
  const viewerCityMatch = !viewer.preferredCities.length || viewer.preferredCities.some((city) => sameText(city, candidate.city ?? ""));
  const candidateCityMatch = !candidate.preferredCities.length || candidate.preferredCities.some((city) => sameText(city, viewer.city ?? ""));
  if (!viewerCityMatch || !candidateCityMatch) return false;
  const viewerLanguages = viewer.languages;
  const candidateLanguages = candidate.languages;
  if (viewer.preferredLanguages.length && !viewer.preferredLanguages.some((language) => candidateLanguages.some((value) => sameText(language, value)))) return false;
  if (candidate.preferredLanguages.length && !candidate.preferredLanguages.some((language) => viewerLanguages.some((value) => sameText(language, value)))) return false;
  return true;
}
