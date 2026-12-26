import { BadRequestException, Injectable, NotFoundException, Optional } from "@nestjs/common";
import type { AuthenticatedUserProfile, DeviceLocationEstimate } from "@uokay/contracts";
import { PrismaService } from "./prisma.service.js";
import { toAuthenticatedUserProfile } from "./users.js";
import { ensureDefaultAvatarAssignment } from "./avatar-assignment.js";
import { assignNickname, isDefaultNickname } from "./nickname-assignment.js";
import { IpGeolocationService } from "./ip-geolocation.service.js";
import { NotificationsService } from "./notifications.service.js";
import { offlineTransitionKey } from "./presence-transition.js";
import { withUtcLocationTimestamps } from "./location-timestamps.js";
import { automaticLocationSource, canReplaceDetectedLocation, normalizeDeviceLocation } from "./location-detection.js";

@Injectable()
export class ProfileService {
  constructor(private readonly prisma: PrismaService, @Optional() private readonly geolocation?: IpGeolocationService, @Optional() private readonly notifications?: NotificationsService) {}

  async disconnectPresence(userId: string): Promise<{ disconnected: true }> {
    // Keep the actual heartbeat timestamp intact. Explicit disconnect gives an
    // immediate offline transition; the TTL remains the fallback after a kill.
    await this.prisma.user.updateMany({ where: { id: userId, status: "ACTIVE", presencePreference: { not: "OFFLINE" } }, data: { offlineSinceAt: new Date() } });
    return { disconnected: true };
  }

  async get(userId: string, clientIp: string | null = null): Promise<ProfileResponse> {
    const activeAfter = new Date(Date.now() - 30_000);
    const now = new Date();
    await this.prisma.user.updateMany({
      where: { id: userId, status: "ACTIVE", presencePreference: { not: "OFFLINE" }, OR: [{ lastSeenAt: null }, { lastSeenAt: { lt: activeAfter } }, { offlineSinceAt: { not: null } }] },
      data: { lastSeenAt: now, offlineSinceAt: null },
    });
    await this.prisma.user.updateMany({
      where: { id: userId, status: "ACTIVE", presencePreference: "OFFLINE", OR: [{ lastSeenAt: null }, { lastSeenAt: { lt: activeAfter } }] },
      data: { lastSeenAt: now },
    });
    await this.prisma.user.updateMany({ where: { id: userId, status: "ACTIVE", presencePreference: "AWAY", presencePreferenceExpiresAt: { lte: new Date() } }, data: { presencePreference: "ONLINE", presencePreferenceStartsAt: null, presencePreferenceExpiresAt: null } });
    let user = await this.prisma.user.findFirst({ where: { id: userId, status: "ACTIVE" }, include: {
      defaultAvatar: true,
      initiatedCalls: { where: { status: { in: ["QUEUED", "RINGING", "ACTIVE"] } }, select: { id: true } },
      receivedCalls: { where: { status: { in: ["QUEUED", "RINGING", "ACTIVE"] } }, select: { id: true } },
    } });
    if (!user) throw new NotFoundException({ code: "USER_NOT_FOUND", message: "Profile not found." });
    if (clientIp && user.presencePreference !== "OFFLINE") {
      this.geolocation?.detectForOnlineProfile(userId, clientIp, user.autoLocationEnabled);
    }
    if (isDefaultNickname(user.nickname)) {
      const nickname = assignNickname(user.gender);
      const repaired = await this.prisma.user.updateMany({ where: { id: userId, nickname: user.nickname }, data: { nickname } });
      if (repaired.count > 0) user = { ...user, nickname };
      else user = await this.prisma.user.findFirst({ where: { id: userId, status: "ACTIVE" }, include: {
        defaultAvatar: true,
        initiatedCalls: { where: { status: { in: ["QUEUED", "RINGING", "ACTIVE"] } }, select: { id: true } },
        receivedCalls: { where: { status: { in: ["QUEUED", "RINGING", "ACTIVE"] } }, select: { id: true } },
      } }) ?? user;
    }
    return withV2Fields(toAuthenticatedUserProfile(await withUtcLocationTimestamps(this.prisma, user)), user);
  }

  async saveDeviceLocation(userId: string, input: DeviceLocationEstimate): Promise<void> {
    const candidate = normalizeDeviceLocation(input);
    if (!candidate) throw new BadRequestException({ code: "LOCATION_ESTIMATE_INVALID", message: "Choose a valid approximate location." });
    await this.prisma.$transaction(async tx => {
      await tx.$executeRaw`SET LOCAL TIME ZONE 'UTC' `;
      const current = await tx.user.findUnique({ where: { id: userId }, select: {
        status: true, autoLocationEnabled: true, locationSource: true, locationCity: true,
        locationState: true, locationCountry: true, locationCountryCode: true, locationIsApproximate: true,
        locationUpdatedAt: true,
      } });
      // The server enforces consent even if an outdated/malicious client submits a result.
      if (!current || current.status !== "ACTIVE" || !current.autoLocationEnabled ||
          !canReplaceDetectedLocation(current, candidate)) return;
      const detectedAt = new Date();
      await tx.user.updateMany({
        where: { id: userId, status: "ACTIVE", autoLocationEnabled: true,
          locationUpdatedAt: current.locationUpdatedAt,
          OR: [{ locationDetectedAt: null }, { locationDetectedAt: { lte: detectedAt } }],
        },
        data: { ...candidate, locationDetectedAt: detectedAt, locationUpdatedAt: detectedAt },
      });
    });
  }

  async update(userId: string, patch: ProfilePatch): Promise<ProfileResponse> {
    if ((patch.presencePreferenceStartsAt !== undefined) !== (patch.presencePreferenceExpiresAt !== undefined)) {
      throw new BadRequestException({ code: "PRESENCE_SCHEDULE_INVALID", message: "Choose both a start time and an end time for Away." });
    }
    if ((patch.presencePreferenceStartsAt || patch.presencePreferenceExpiresAt) && patch.presencePreference !== "AWAY") {
      throw new BadRequestException({ code: "PRESENCE_SCHEDULE_INVALID", message: "A custom schedule is available only for Away." });
    }
    let transitionKey: string | null = null;
    let transitionAt: Date | null = null;
    const user = await this.prisma.$transaction(async (tx) => {
      if (patch.presencePreference !== undefined || patch.audioCallsEnabled !== undefined || patch.videoCallsEnabled !== undefined || patch.callAvailability !== undefined) {
        await tx.$queryRaw<Array<{ id: string }>>`SELECT "id" FROM "users" WHERE "id" = ${userId}::uuid FOR UPDATE`;
      }
      const current = await tx.user.findUnique({ where: { id: userId }, include: { defaultAvatar: true } });
      if (!current) throw new NotFoundException({ code: "USER_NOT_FOUND", message: "Profile not found." });
      if (patch.presencePreference === "ONLINE") {
        transitionAt = new Date();
        transitionKey = offlineTransitionKey(current, transitionAt);
      }

      const data: Record<string, unknown> = {};
      if (patch.fullName !== undefined) data.fullName = patch.fullName.trim();
      if (patch.nickname !== undefined) {
        const nickname = patch.nickname.trim();
        data.nickname = nickname || assignNickname(patch.gender ?? current.gender);
      }
      if (patch.avatarUrl !== undefined) data.avatarUrl = cleanAvatarUrl(patch.avatarUrl);
      if (patch.bio !== undefined) data.bio = patch.bio?.trim() || null;
      if (patch.languages !== undefined) data.languages = uniqueClean(patch.languages);
      const manualLocationPatch = patch.manualLocationName !== undefined ? patch.manualLocationName : patch.locationName;
      if (manualLocationPatch !== undefined || patch.autoLocationEnabled !== undefined) {
        const manualLocationName = manualLocationPatch !== undefined
          ? cleanLocationName(manualLocationPatch)
          : current.locationName?.trim() || null;
        const automaticEnabled = patch.autoLocationEnabled ?? current.autoLocationEnabled;
        if (manualLocationPatch !== undefined) data.locationName = manualLocationName;
        if (patch.autoLocationEnabled !== undefined) data.autoLocationEnabled = automaticEnabled;
        // Keep detected provenance across preference changes. The public
        // projection checks consent and keeps the separately entered manual label.
        data.locationSource = automaticLocationSource(current) ?? (manualLocationName ? "MANUAL" : null);
        await tx.$executeRaw`SET LOCAL TIME ZONE 'UTC' `;
        data.locationUpdatedAt = new Date();
      }
      if (patch.showLocation !== undefined) data.showLocation = patch.showLocation;
      if (patch.interests !== undefined) data.interests = uniqueClean(patch.interests);
      if (patch.gender !== undefined) {
        data.gender = patch.gender;
        if (current.discoveryPreference === null && patch.discoveryPreference === undefined) {
          if (patch.gender === "MALE") data.discoveryPreference = "WOMEN";
          else if (patch.gender === "FEMALE") data.discoveryPreference = "MEN";
        }
      }
      if (patch.discoveryPreference !== undefined) data.discoveryPreference = patch.discoveryPreference;
      if (patch.audioCallsEnabled !== undefined) data.audioCallsEnabled = patch.audioCallsEnabled;
      if (patch.videoCallsEnabled !== undefined) data.videoCallsEnabled = patch.videoCallsEnabled;
      if (patch.presencePreference !== undefined) {
        data.presencePreference = patch.presencePreference;
        const now = new Date();
        data.offlineSinceAt = patch.presencePreference === "OFFLINE" ? now : null;
        if (patch.presencePreference === "AWAY") {
          const startsAt = patch.presencePreferenceStartsAt ? new Date(patch.presencePreferenceStartsAt) : now;
          const expiresAt = patch.presencePreferenceExpiresAt ? new Date(patch.presencePreferenceExpiresAt) : new Date(now.getTime() + 48 * 60 * 60 * 1000);
          const maxStart = now.getTime() + 30 * 24 * 60 * 60 * 1000;
          const maxEnd = startsAt.getTime() + 30 * 24 * 60 * 60 * 1000;
          if (!Number.isFinite(startsAt.getTime()) || !Number.isFinite(expiresAt.getTime()) || startsAt.getTime() < now.getTime() - 60_000 || startsAt.getTime() > maxStart || expiresAt.getTime() <= startsAt.getTime() || expiresAt.getTime() > maxEnd) {
            throw new BadRequestException({ code: "PRESENCE_SCHEDULE_INVALID", message: "Choose a valid Away period within the next 30 days." });
          }
          data.presencePreferenceStartsAt = startsAt;
          data.presencePreferenceExpiresAt = expiresAt;
        } else {
          data.presencePreferenceStartsAt = null;
          data.presencePreferenceExpiresAt = null;
        }
        if (patch.presencePreference === "ONLINE") data.lastSeenAt = new Date();
      }
      if (patch.defaultAvatarId !== undefined) {
        if (patch.defaultAvatarId !== null) {
          const avatar = await tx.avatarMaster.findFirst({
            where: { id: patch.defaultAvatarId, isActive: true },
            select: { id: true },
          });
          if (!avatar) throw new BadRequestException({ code: "AVATAR_UNAVAILABLE", message: "That avatar is not available." });
        }
        data.defaultAvatarId = patch.defaultAvatarId;
      }
      if (patch.callAvailability !== undefined) {
        data.callAvailability = patch.callAvailability;
        // Legacy callers still work, while new callers can independently set either switch.
        if (patch.audioCallsEnabled === undefined && patch.videoCallsEnabled === undefined) {
          data.audioCallsEnabled = patch.callAvailability === "AUDIO";
          data.videoCallsEnabled = patch.callAvailability === "VIDEO";
        }
      }

      if ((patch.presencePreference !== undefined && patch.presencePreference !== "ONLINE") ||
          (data.audioCallsEnabled === false && current.waitingCallMode === "AUDIO") ||
          (data.videoCallsEnabled === false && current.waitingCallMode === "VIDEO")) {
        data.waitingCallLeaseId = null; data.waitingCallMode = null; data.waitingCallExpiresAt = null; data.waitingCallDirectAudioJoin = false;
      }
      await tx.user.update({ where: { id: userId }, data, select: { id: true } });
      if (patch.presencePreference !== undefined) {
        const now = new Date();
        const awayStartsNow = patch.presencePreference === "AWAY"
          && (!patch.presencePreferenceStartsAt || new Date(patch.presencePreferenceStartsAt).getTime() <= now.getTime());
        if (patch.presencePreference === "OFFLINE" || patch.presencePreference === "DO_NOT_DISTURB" || awayStartsNow) {
          await tx.callSession.updateMany({ where: { initiatorId: userId, receiverId: null, status: "QUEUED" }, data: { status: "CANCELLED", endedAt: now } });
          await tx.callSession.updateMany({ where: { initiatorId: userId, status: "RINGING" }, data: { status: "CANCELLED", endedAt: now } });
          await tx.callSession.updateMany({ where: { receiverId: userId, status: "RINGING" }, data: { status: "CANCELLED", endedAt: now } });
        }
      }
      if (patch.gender !== undefined && patch.defaultAvatarId === undefined) {
        await ensureDefaultAvatarAssignment(tx, userId);
      }
      const updated = await tx.user.findUnique({ where: { id: userId }, include: {
        defaultAvatar: true,
        initiatedCalls: { where: { status: { in: ["QUEUED", "RINGING", "ACTIVE"] } }, select: { id: true } },
        receivedCalls: { where: { status: { in: ["QUEUED", "RINGING", "ACTIVE"] } }, select: { id: true } },
      } });
      if (!updated) throw new NotFoundException({ code: "USER_NOT_FOUND", message: "Profile not found." });
      if (transitionKey && transitionAt) await this.notifications?.recordFavouriteAvailableInTransaction(tx, userId, transitionKey, transitionAt);
      return updated;
    });
    return withV2Fields(toAuthenticatedUserProfile(await withUtcLocationTimestamps(this.prisma, user)), user);
  }

  async updatePreferences(userId: string, patch: Pick<ProfilePatch, "gender" | "discoveryPreference" | "audioCallsEnabled" | "videoCallsEnabled" | "autoLocationEnabled" | "showLocation">): Promise<ProfileResponse> {
    return this.update(userId, patch);
  }

  async updateLanguages(userId: string, ids: string[]): Promise<ProfileResponse> {
    const entries = await this.prisma.languageMaster.findMany({ where: { id: { in: [...new Set(ids)] }, isActive: true }, select: { id: true, englishName: true } });
    if (entries.length !== new Set(ids).size) throw new BadRequestException({ code: "LANGUAGE_SELECTION_INVALID", message: "One or more selected languages are unavailable." });
    // Keep the legacy profile string-array contract human-readable for discovery and older clients.
    return this.update(userId, { languages: entries.map((entry) => entry.englishName) });
  }

  async updateInterests(userId: string, ids: string[]): Promise<ProfileResponse> {
    const entries = await this.prisma.interestMaster.findMany({ where: { id: { in: [...new Set(ids)] }, isActive: true }, select: { id: true, displayName: true } });
    if (entries.length !== new Set(ids).size) throw new BadRequestException({ code: "INTEREST_SELECTION_INVALID", message: "One or more selected interests are unavailable." });
    return this.update(userId, { interests: entries.map((entry) => entry.displayName) });
  }
}

type ProfilePatch = {
  fullName?: string; nickname?: string; avatarUrl?: string | null; bio?: string | null;
  languages?: string[]; locationName?: string | null; manualLocationName?: string | null; autoLocationEnabled?: boolean; showLocation?: boolean; interests?: string[]; callAvailability?: "AUDIO" | "VIDEO" | null;
  gender?: "MALE" | "FEMALE" | "OTHER"; discoveryPreference?: "WOMEN" | "MEN" | "EVERYONE" | null;
  audioCallsEnabled?: boolean; videoCallsEnabled?: boolean; defaultAvatarId?: string | null;
  presencePreference?: "ONLINE" | "OFFLINE" | "DO_NOT_DISTURB" | "AWAY";
  presencePreferenceStartsAt?: string | null; presencePreferenceExpiresAt?: string | null;
};

type ProfileResponse = AuthenticatedUserProfile & {
  gender: "MALE" | "FEMALE" | "OTHER" | null;
  discoveryPreference: "WOMEN" | "MEN" | "EVERYONE" | null;
  audioCallsEnabled: boolean;
  videoCallsEnabled: boolean;
  defaultAvatarId: string | null;
  defaultAvatar: { id: string; avatarCode: string; genderCategory: "MALE" | "FEMALE" | "NEUTRAL"; assetKey: string; displayName: string } | null;
  onboardingStep: number;
  onboardingCompleted: boolean;
  presencePreference: "ONLINE" | "OFFLINE" | "DO_NOT_DISTURB" | "AWAY";
  presencePreferenceStartsAt: string | null;
  presencePreferenceExpiresAt: string | null;
};

function withV2Fields(profile: AuthenticatedUserProfile, user: {
  gender: ProfileResponse["gender"]; discoveryPreference: ProfileResponse["discoveryPreference"];
  audioCallsEnabled: boolean; videoCallsEnabled: boolean; defaultAvatarId: string | null;
  defaultAvatar: ProfileResponse["defaultAvatar"]; onboardingStep: number; onboardingCompleted: boolean;
  presencePreference: "ONLINE" | "OFFLINE" | "DO_NOT_DISTURB" | "AWAY"; presencePreferenceStartsAt: Date | null; presencePreferenceExpiresAt: Date | null;
}): ProfileResponse {
  return {
    ...profile,
    gender: user.gender,
    discoveryPreference: user.discoveryPreference,
    audioCallsEnabled: user.audioCallsEnabled,
    videoCallsEnabled: user.videoCallsEnabled,
    defaultAvatarId: user.defaultAvatarId,
    defaultAvatar: user.defaultAvatar && {
      id: user.defaultAvatar.id,
      avatarCode: user.defaultAvatar.avatarCode,
      genderCategory: user.defaultAvatar.genderCategory,
      assetKey: user.defaultAvatar.assetKey,
      displayName: user.defaultAvatar.displayName,
    },
    onboardingStep: user.onboardingStep,
    onboardingCompleted: user.onboardingCompleted,
    presencePreference: user.presencePreference,
    presencePreferenceStartsAt: user.presencePreferenceStartsAt?.toISOString() ?? null,
    presencePreferenceExpiresAt: user.presencePreferenceExpiresAt?.toISOString() ?? null,
  };
}

function uniqueClean(values: string[]): string[] {
  return [...new Set(values.map((value) => value.trim()).filter(Boolean))].slice(0, 20);
}

function cleanLocationName(value: string | null): string | null {
  const cleaned = value?.replace(/\s+/g, " ").trim();
  return cleaned ? cleaned.slice(0, 120) : null;
}

function cleanAvatarUrl(value: string | null): string | null {
  const clean = value?.trim() ?? "";
  if (!clean) return null;
  if (clean.length > 80_000) throw new BadRequestException({ code: "AVATAR_TOO_LARGE", message: "Choose a smaller profile photo." });
  if (/^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(clean)) return clean;
  try {
    const url = new URL(clean);
    if (url.protocol === "https:") return clean;
  } catch {
    // Reject malformed or non-HTTPS profile image URLs below.
  }
  throw new BadRequestException({ code: "AVATAR_INVALID", message: "Use a JPEG profile photo or a secure HTTPS image URL." });
}
